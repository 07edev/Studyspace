import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { Place, PlaceCandidate } from '@contracts/places';
import { body, fail, makeAdmin, mockApi, ok, page, renderApp, resetApi } from '../../test/helpers';
import { signedIn, superAdmin } from '../../test/helpers';

afterEach(resetApi);

const makePlace = (overrides: Partial<Place> = {}): Place => ({
  id: '65f000000000000000000011',
  name: 'The Study Hub Q1',
  category: 'CAFE',
  description: 'Quán học bài yên tĩnh có ổ cắm.',
  address: { line1: '123 Lê Lợi', provinceCode: '79', wardCode: '26734', countryCode: 'VN', displayText: '123 Lê Lợi, Q1' },
  location: { lat: 10.7769, lng: 106.7009 },
  images: [],
  hours: [{ day: 'MON', closed: false, intervals: [{ open: '08:00', close: '22:00' }] }],
  amenities: ['WIFI', 'POWER_OUTLET'],
  quietLevel: 'QUIET',
  studySuitability: 'BOTH',
  origin: 'MANUAL',
  status: 'PUBLISHED',
  ratingAverage: 4.5,
  ratingCount: 12,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  version: 2,
  fieldStates: [
    { path: 'name', verified: 'VERIFIED', locked: false, note: 'Đã gọi xác nhận' },
  ],
  sources: [
    { provider: 'OSM', providerPlaceId: 'node/123', licenseNote: '© OpenStreetMap contributors' },
  ],
  ...overrides,
});

const baseTaxonomyMocks = () => ({
  'GET /locations/provinces': () =>
    ok(
      page([
        { id: 'p01', code: '01', name: 'Thành phố Hà Nội', active: true },
        { id: 'p79', code: '79', name: 'Thành phố Hồ Chí Minh', active: true },
      ]),
    ),
  'GET /locations/wards': (url: URL) => {
    const code = url.searchParams.get('provinceCode');
    if (code === '01') {
      return ok(page([{ id: 'w00004', code: '00004', name: 'Phường Ba Đình', parentId: 'p01', active: true }]));
    }
    return ok(page([{ id: 'w1', code: '26734', name: 'Phường Bến Nghé', parentId: 'p79', active: true }]));
  },
  'GET /taxonomies/amenities': () => ok(page([{ id: 'a1', code: 'WIFI', name: 'Wi-Fi mạnh', active: true }])),
  'GET /admin/locations/reverse': () =>
    ok({
      location: { lat: 21.115109, lng: 105.485104 },
      line1: 'Phố Thanh Vị',
      provinceCode: '01',
      provinceName: 'Thành phố Hà Nội',
      wardCode: '00004',
      wardName: 'Phường Ba Đình',
    }),
  'GET /admin/locations/geocode': () =>
    ok({
      location: { lat: 21.0338, lng: 105.8142 },
      line1: '12 Kim Mã',
      provinceCode: '01',
      provinceName: 'Thành phố Hà Nội',
      wardCode: '00004',
      wardName: 'Phường Ba Đình',
    }),
  'GET /admin/place-providers/health': () =>
    ok([
      {
        provider: 'OVERPASS',
        label: 'OpenStreetMap Overpass',
        configured: true,
        cacheable: true,
        bulkImportAllowed: true,
        status: 'HEALTHY',
        successCount: 5,
        failureCount: 0,
        consecutiveFailures: 0,
        lastLatencyMs: 620,
        licenseNotice: '© OpenStreetMap contributors (ODbL 1.0)',
      },
      {
        provider: 'PHOTON',
        label: 'Photon (Komoot OSM)',
        configured: true,
        cacheable: true,
        bulkImportAllowed: true,
        status: 'HEALTHY',
        successCount: 3,
        failureCount: 0,
        consecutiveFailures: 0,
        lastLatencyMs: 410,
        licenseNotice: '© OpenStreetMap contributors via Photon (ODbL 1.0)',
      },
      {
        provider: 'GOOGLE_PLACES',
        label: 'Google Places (New)',
        configured: true,
        cacheable: false,
        bulkImportAllowed: false,
        status: 'PERMISSION_DENIED',
        successCount: 0,
        failureCount: 1,
        consecutiveFailures: 1,
        lastStatus: 403,
        lastError: 'Google Places API (New) từ chối (403 PERMISSION_DENIED).',
        diagnosticHint: 'Bật Places API (New) và Billing.',
        licenseNotice: 'Google Places API',
      },
    ]),
  'GET /admin/places/analytics/sources': () =>
    ok({
      total: 42,
      byOrigin: [
        { origin: 'OSM', count: 30 },
        { origin: 'OVERTURE', count: 12 },
      ],
      byProvince: [
        { provinceCode: '01', provinceName: 'Thành phố Hà Nội', count: 25 },
        { provinceCode: '79', provinceName: 'Thành phố Hồ Chí Minh', count: 17 },
      ],
      byCategory: [{ category: 'CAFE', count: 42 }],
      byStatus: [{ status: 'PUBLISHED', count: 42 }],
    }),
  'GET /admin/place-imports/jobs': () => ok(page([])),
});

describe('Places management (ADM-06, ADM-08, ADM-09, ADM-10)', () => {
  it('lists places, hides create/update controls for read-only admin, and opens the place modal (A16)', async () => {
    const readOnlyAdmin = makeAdmin({
      admin: { status: 'ACTIVE', permissions: [{ module: 'PLACES', actions: ['READ'] }] },
    });
    const place = makePlace();
    mockApi({
      ...signedIn(readOnlyAdmin),
      'GET /admin/places': () => ok(page([place])),
      [`GET /admin/places/${place.id}`]: () => ok(place),
    });

    renderApp('/places');
    expect(await screen.findByText('The Study Hub Q1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Thêm địa điểm/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ẩn The Study Hub Q1/i })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Xem The Study Hub Q1' }));
    const dialog = await screen.findByRole('dialog', { name: 'The Study Hub Q1' });
    expect(within(dialog).getByText(/4\.5 ★/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Chỉnh sửa' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('tab', { name: 'Đánh giá' })).not.toBeInTheDocument(); // no REVIEWS.READ
  });

  it('changes place status via A13 modal and invalidates stats', async () => {
    const place = makePlace({ status: 'PUBLISHED' });
    const patchedBodies: unknown[] = [];
    mockApi({
      ...signedIn(superAdmin()),
      'GET /admin/places': () => ok(page([place])),
      [`PATCH /admin/places/${place.id}/status`]: (_url, init) => {
        patchedBodies.push(body(init));
        return ok({ ...place, status: 'HIDDEN', version: 3 });
      },
    });

    renderApp('/places');
    await screen.findByText('The Study Hub Q1');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Ẩn The Study Hub Q1' }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Lý do thực hiện'), 'Quán tạm đóng cửa bảo trì');
    await user.click(within(dialog).getByRole('button', { name: 'Ẩn địa điểm' }));

    await waitFor(() => expect(patchedBodies).toHaveLength(1));
    expect(patchedBodies[0]).toEqual({ status: 'HIDDEN', reason: 'Quán tạm đóng cửa bảo trì' });
  });

  it('imports an external candidate (ADM-08) into ADM-09 create form and submits PlaceUpsert', async () => {
    const candidate: PlaceCandidate = {
      candidateToken: 'tok-abc-123',
      provider: 'OSM',
      providerPlaceId: 'node/999',
      name: 'Thư viện Trung Tâm',
      addressText: '69 Lý Tự Trọng',
      location: { lat: 10.775, lng: 106.699 },
      category: 'LIBRARY',
      expiresAt: '2026-12-01T00:00:00.000Z',
      licenseNotice: '© OpenStreetMap contributors',
    };
    const createdPlace = makePlace({ id: '65f000000000000000000099', name: 'Thư viện Trung Tâm', origin: 'OSM' });
    const postPayloads: unknown[] = [];
    const searchUrls: string[] = [];
    mockApi({
      ...signedIn(superAdmin()),
      ...baseTaxonomyMocks(),
      'GET /admin/places': () => ok(page([])),
      'GET /admin/place-candidates/search': url => {
        searchUrls.push(url.toString());
        return ok(page([candidate]));
      },
      'POST /admin/places': (_url, init) => {
        postPayloads.push(body(init));
        return ok(createdPlace, 201);
      },
      [`GET /admin/places/${createdPlace.id}`]: () => ok(createdPlace),
      'GET /admin/reviews': () => ok(page([])),
    });

    renderApp('/places/import');
    const user = userEvent.setup();

    // Auto-loads candidates from all sources immediately and shows provider health strip
    expect(await screen.findByText('Thư viện Trung Tâm')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tìm ứng viên' })).not.toBeInTheDocument();
    expect(await screen.findByText(/Nguồn dữ liệu & trạng thái hoạt động/i)).toBeInTheDocument();
    expect(searchUrls[0]).not.toContain('providers=');

    // Filter live by category + province + ward WITHOUT any submit button
    const importDialog = screen.getByRole('dialog', { name: 'Nhập địa điểm từ nguồn ngoài' }); // the list behind has the same filter
    await user.selectOptions(within(importDialog).getByLabelText(/^Danh mục$/i), 'LIBRARY');
    const provinceSelect = await screen.findByLabelText(/^Tỉnh \/ Thành phố$/i);
    await waitFor(() => expect(within(provinceSelect).getByText('Thành phố Hà Nội')).toBeInTheDocument());
    await user.selectOptions(provinceSelect, '01');
    const wardSelect = await screen.findByLabelText(/^Phường \/ Xã$/i);
    await waitFor(() => expect(within(wardSelect).getByText('Phường Ba Đình')).toBeInTheDocument());
    await user.selectOptions(wardSelect, '00004');

    await waitFor(() => {
      const latest = searchUrls[searchUrls.length - 1];
      expect(latest).toContain('category=LIBRARY');
      expect(latest).toContain('province=Th%C3%A0nh+ph%E1%BB%91+H%C3%A0+N%E1%BB%99i');
      expect(latest).toContain('ward=Ph%C6%B0%E1%BB%9Dng+Ba+%C4%90%C3%ACnh');
      expect(latest).toContain('lat=21.0285');
      expect(latest).not.toContain('q=');
    });
    await user.click(screen.getByRole('button', { name: 'Dùng dữ liệu này' }));

    // The form opens on top of the results, prefilled with candidate data
    expect(await screen.findByDisplayValue('Thư viện Trung Tâm')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xem trước & lưu' }));

    const dialog = await screen.findByRole('dialog', { name: 'Xem trước & tạo địa điểm' });
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận tạo địa điểm' }));

    await waitFor(() => expect(postPayloads).toHaveLength(1));
    expect(postPayloads[0]).toMatchObject({
      name: 'Thư viện Trung Tâm',
      origin: 'OSM',
      importCandidateToken: 'tok-abc-123',
      category: 'LIBRARY',
    });
    // Import and form are gone; only the new place is open, still over the list.
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(await screen.findByRole('dialog', { name: 'Thư viện Trung Tâm' })).toBeInTheDocument();
  });

  it('supports ADM-10 field lock (A25) and history diff modal (A26)', async () => {
    const place = makePlace();
    const fieldDecisions: unknown[] = [];
    mockApi({
      ...signedIn(superAdmin()),
      'GET /admin/places': () => ok(page([])),
      [`GET /admin/places/${place.id}`]: () => ok(place),
      'GET /admin/reviews': () => ok(page([])),
      [`PATCH /admin/places/${place.id}/fields/state`]: (_url, init) => {
        fieldDecisions.push(body(init));
        return ok({
          ...place,
          fieldStates: [{ path: 'name', verified: 'VERIFIED', locked: true, note: 'Chốt tên chính thức' }],
        });
      },
      [`GET /admin/places/${place.id}/history`]: () =>
        ok(
          page([
            {
              id: 'h1',
              placeId: place.id,
              actorId: 'root1',
              changedAt: '2026-01-02T10:00:00.000Z',
              diff: [{ field: 'name', before: 'Old Name', after: 'The Study Hub Q1' }],
            },
          ]),
        ),
    });

    renderApp(`/places/${place.id}`);
    expect(await screen.findByRole('heading', { name: 'The Study Hub Q1' })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Xác minh & khóa trường' }));
    await user.click(screen.getByRole('button', { name: 'Khóa name' }));
    const lockDialog = await screen.findByRole('dialog', { name: /^Khóa trường/ });
    await user.type(within(lockDialog).getByLabelText('Lý do'), 'Chốt tên chính thức');
    await user.click(within(lockDialog).getByRole('button', { name: 'Khóa trường' }));

    await waitFor(() => expect(fieldDecisions).toHaveLength(1));
    expect(fieldDecisions[0]).toEqual({ path: 'name', action: 'LOCK', reason: 'Chốt tên chính thức' });

    await user.click(screen.getByRole('button', { name: 'Lịch sử thay đổi' }));
    const histDialog = await screen.findByRole('dialog', { name: 'Lịch sử thay đổi địa điểm' });
    expect(await within(histDialog).findByText('Old Name')).toBeInTheDocument();
  });

  it('blocks /places/new when admin lacks PLACES:CREATE', async () => {
    const readOnlyAdmin = makeAdmin({
      admin: { status: 'ACTIVE', permissions: [{ module: 'PLACES', actions: ['READ'] }] },
    });
    mockApi({ ...signedIn(readOnlyAdmin), 'GET /admin/places': () => ok(page([])) });

    renderApp('/places/new');
    expect(await screen.findByText('Bạn không có quyền truy cập mục này')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Tên địa điểm/i)).not.toBeInTheDocument();
  });

  it('maps 422 errors onto the form', async () => {
    mockApi({
      ...signedIn(superAdmin()),
      'GET /admin/places': () => ok(page([])),
      ...baseTaxonomyMocks(),
      'POST /admin/places': () =>
        fail(422, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', {
          details: [{ field: 'name', rule: 'minLength', message: 'Tên địa điểm không hợp lệ từ server.' }],
        }),
    });

    renderApp('/places/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Tên địa điểm/i), 'Quán A');
    await user.type(screen.getByLabelText(/Số nhà, tên đường/i), '12 Nguyễn Huệ');
    await user.click(screen.getByRole('button', { name: 'Xem trước & lưu' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xem trước & tạo địa điểm' });
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận tạo địa điểm' }));

    // Close preview or read field error mapped onto form
    await user.click(within(dialog).getByRole('button', { name: 'Quay lại sửa' }));
    expect(await screen.findByText('Tên địa điểm không hợp lệ từ server.')).toBeInTheDocument();
  });

  it('resolves address from coordinates (reverse) and coordinates from address (forward) on ADM-09', async () => {
    mockApi({
      ...signedIn(superAdmin()),
      ...baseTaxonomyMocks(),
      'GET /admin/places': () => ok(page([])),
    });

    renderApp('/places/new');
    const user = userEvent.setup();

    // Reverse: coords -> street / province / ward
    await user.click(await screen.findByRole('button', { name: 'Suy địa chỉ từ tọa độ' }));
    expect(await screen.findByDisplayValue('Phố Thanh Vị')).toBeInTheDocument();
    expect(screen.getByLabelText(/Tỉnh \/ Thành phố/i)).toHaveValue('01');

    // Forward: address -> coords
    const streetInput = screen.getByLabelText(/Số nhà, tên đường/i);
    await user.clear(streetInput);
    await user.type(streetInput, '12 Kim Mã');
    await user.click(await screen.findByRole('button', { name: 'Tìm tọa độ từ địa chỉ' }));
    expect(await screen.findByDisplayValue('21.0338')).toBeInTheDocument();
    expect(screen.getByDisplayValue('105.8142')).toBeInTheDocument();
  });

  it('supports select-all batch import modal, provider health, and source analytics tab on ADM-08', async () => {
    const candidate: PlaceCandidate = {
      candidateToken: 'tok-batch-1',
      provider: 'OSM',
      sourceEngine: 'OVERPASS',
      providerPlaceId: 'node/555',
      name: 'Tranquil Books & Coffee',
      addressText: '5 Nguyễn Quang Bích, Hoàn Kiếm, Hà Nội',
      location: { lat: 21.0305, lng: 105.8453 },
      category: 'CAFE',
      subcategory: 'Cà phê sách',
      bulkImportAllowed: true,
      expiresAt: '2026-12-01T00:00:00.000Z',
      licenseNotice: '© OpenStreetMap contributors (ODbL 1.0)',
    };
    const batchPayloads: unknown[] = [];
    mockApi({
      ...signedIn(superAdmin()),
      ...baseTaxonomyMocks(),
      'GET /admin/places': () => ok(page([])),
      'GET /admin/places/p-new-1': () => ok(makePlace({ id: 'p-new-1' })),
      'GET /admin/place-candidates/search': () => ok(page([candidate])),
      'POST /admin/place-candidates/batch-import': (_url, init) => {
        batchPayloads.push(body(init));
        return ok({
          jobId: 'job-1',
          total: 1,
          created: 1,
          updated: 0,
          duplicates: 0,
          failed: 0,
          results: [{ name: candidate.name, provider: 'OSM', status: 'CREATED', placeId: 'p-new-1' }],
        });
      },
    });

    renderApp('/places/import');
    const user = userEvent.setup();
    expect(await screen.findByText('Tranquil Books & Coffee')).toBeInTheDocument();
    expect(screen.getByText('Cà phê sách')).toBeInTheDocument();

    // Select all on page -> open batch preview -> confirm batch import
    await user.click(screen.getByLabelText('Chọn tất cả ứng viên trên trang'));
    await user.click(screen.getByRole('button', { name: /Xem trước & nhập hàng loạt \(1\)/i }));
    const dialog = await screen.findByRole('dialog', { name: /Xem trước & nhập hàng loạt/ });
    await user.click(within(dialog).getByRole('button', { name: /Xác nhận nhập \(1\)/i }));

    await waitFor(() => expect(batchPayloads).toHaveLength(1));
    expect(await within(dialog).findByText(/Tạo mới: 1/)).toBeInTheDocument();
    // The result links to the new place, opened on top of the report instead of leaving it
    await user.click(within(dialog).getByRole('button', { name: candidate.name }));
    expect(await screen.findByRole('dialog', { name: 'The Study Hub Q1' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'The Study Hub Q1' })).not.toBeInTheDocument());
    await user.click(within(dialog).getAllByRole('button', { name: 'Đóng' })[0]);
    expect(screen.queryByRole('tab', { name: 'Nhập hàng loạt dữ liệu mở' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Thống kê nguồn & khu vực' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Đang dùng tất cả nguồn khả dụng/i)).not.toBeInTheDocument();
  });

  it('uploads space photos directly on ADM-09 create form and attaches imageFileIds + coverFileId', async () => {
    const uploadedFileId = '65f000000000000000000888';
    const uploadedUrl = `/api/v1/places/media/${uploadedFileId}`;
    const createdPlace = makePlace({
      id: '65f000000000000000000777',
      name: 'Quán Học Có Ảnh',
      images: [{ fileId: uploadedFileId, url: uploadedUrl, sortOrder: 0, isCover: true }],
    });
    const postBodies: unknown[] = [];
    let uploadReceivedFormData = false;

    mockApi({
      ...signedIn(superAdmin()),
      ...baseTaxonomyMocks(),
      'GET /admin/places': () => ok(page([])),
      'POST /admin/places/images': (_url, init) => {
        uploadReceivedFormData = init?.body instanceof FormData;
        return ok(
          {
            fileId: uploadedFileId,
            url: uploadedUrl,
            mimeType: 'image/png',
            sizeBytes: 64,
            originalName: 'space.png',
          },
          201,
        );
      },
      'POST /admin/places': (_url, init) => {
        postBodies.push(body(init));
        return ok(createdPlace, 201);
      },
      [`GET /admin/places/${createdPlace.id}`]: () => ok(createdPlace),
      'GET /admin/reviews': () => ok(page([])),
    });

    renderApp('/places/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Tên địa điểm/i), 'Quán Học Có Ảnh');
    await user.type(screen.getByLabelText(/Số nhà, tên đường/i), '25 Cầu Giấy');

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'space.png', { type: 'image/png' });
    const fileInput = screen.getByLabelText('Tải ảnh không gian lên');
    await user.upload(fileInput, file);

    await waitFor(() => expect(uploadReceivedFormData).toBe(true));
    expect(await screen.findByText('Ảnh bìa')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'space.png' })).toHaveAttribute('src', uploadedUrl);

    await user.click(screen.getByRole('button', { name: 'Xem trước & lưu' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xem trước & tạo địa điểm' });
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận tạo địa điểm' }));

    await waitFor(() => expect(postBodies).toHaveLength(1));
    expect(postBodies[0]).toMatchObject({
      name: 'Quán Học Có Ảnh',
      imageFileIds: [uploadedFileId],
      coverFileId: uploadedFileId,
    });

    // The new place opens; its photo enlarges in a modal rather than a new browser tab
    const detail = await screen.findByRole('dialog', { name: 'Quán Học Có Ảnh' });
    await user.click(within(detail).getByRole('tab', { name: 'Hình ảnh (1)' }));
    await user.click(within(detail).getByRole('button', { name: /ảnh 1/ }));
    expect(within(await screen.findByRole('dialog', { name: 'Ảnh 1/1' })).getByRole('img')).toHaveAttribute('src', uploadedUrl);
  });
});
