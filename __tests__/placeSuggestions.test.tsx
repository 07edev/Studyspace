/**
 * @format
 */

import React from 'react';
import { NativeModules, PermissionsAndroid, Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import type { Place, Suggestion } from '../src/shared/contracts/places';
import { Button } from '../src/shared/ui/Button';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { UpdateSuggestionModal } from '../src/features/place-suggestions/SuggestionModals';
import { ModalCoordinator } from '../src/navigation/ModalCoordinator';
import { AuthProvider } from '../src/shared/auth/AuthProvider';
import { QueryProvider } from '../src/shared/query';
import { ConfirmProvider, ToastProvider } from '../src/shared/ui';
import { SelectField } from '../src/shared/ui/SelectField';

const ok = (data: unknown, status = 200) =>
  ({
    status,
    ok: true,
    json: async () => ({ success: true, data, requestId: 'req-1' }),
    headers: { get: () => null },
  } as unknown as Response);

const page = <T,>(items: T[]) => ({
  items,
  pagination: { page: 1, limit: 20, total: items.length, totalPages: 1, hasNext: false },
});

const user = {
  id: 'u1',
  email: 'an@example.test',
  role: 'USER' as const,
  status: 'ACTIVE' as const,
  emailVerified: true,
  authProviders: ['PASSWORD'],
  profile: { displayName: 'An' },
  createdAt: '2026-01-01T00:00:00.000Z',
};

const samplePlace: Place = {
  id: '65f000000000000000000011',
  name: 'The Study Loft',
  category: 'CAFE',
  address: { line1: '88 Đồng Khởi', provinceCode: '79', countryCode: 'VN' },
  location: { lat: 10.7769, lng: 106.7009 },
  images: [],
  hours: [],
  amenities: [],
  quietLevel: 'QUIET',
  studySuitability: 'BOTH',
  origin: 'MANUAL',
  status: 'PUBLISHED',
  ratingAverage: 4.6,
  ratingCount: 5,
  fieldStates: [{ path: 'name', verified: 'VERIFIED', locked: true }],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  version: 1,
};

const rejectedSuggestion: Suggestion = {
  id: '65f000000000000000000081',
  type: 'CREATE',
  proposedPlace: {
    name: 'Quán Học Mới',
    category: 'CAFE',
    address: { line1: '10 Pasteur', provinceCode: '79', countryCode: 'VN' },
    location: { lat: 10.78, lng: 106.7 },
    origin: 'USER_SUGGESTION',
  },
  status: 'REJECTED',
  rejectionReason: 'Địa điểm đã trùng với cơ sở hiện có trên bản đồ.',
  submittedBy: { id: user.id, displayName: 'An' },
  createdAt: '2026-02-01T00:00:00.000Z',
  reviewedAt: '2026-02-02T00:00:00.000Z',
  version: 2,
};

type Call = { method: string; path: string; body?: unknown; headers?: Record<string, string> };

function makeSession(matcher: (call: Call) => Response | undefined) {
  const calls: Call[] = [];
  const fetcher = jest.fn(async (url: string, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? 'GET',
      path: url.replace('https://api.test', ''),
      body:
        typeof FormData !== 'undefined' && init.body instanceof FormData
          ? init.body
          : init.body
            ? JSON.parse(String(init.body))
            : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    if (call.path === '/auth/token/refresh') {
      return ok({ accessToken: 'a1', tokenType: 'Bearer', expiresInSeconds: 900, refreshToken: 'r2' });
    }
    if (call.path === '/auth/me' || call.path === '/users/me') {
      return ok(user);
    }
    const res = matcher(call);
    if (!res) {
      throw new Error(`unexpected request ${call.method} ${call.path}`);
    }
    return res;
  });
  const session = new SessionManager(
    createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
    createMemoryTokenStorage('refresh-1'),
  );
  return { session, calls };
}

let tree: ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const flush = async (times = 6) => {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};
const textOf = (node: ReactTestRenderer.ReactTestInstance) =>
  node
    .findAllByType(Text)
    .map(t => [t.props.children].flat().join(''))
    .join(' ');
const everything = () => textOf(tree.root);
const pressButton = async (title: string) => {
  const matches = tree.root.findAllByType(Button).filter(b => b.props.title === title);
  const target = matches[matches.length - 1];
  if (!target) {
    throw new Error(`no button "${title}"`);
  }
  await act(async () => {
    await target.props.onPress();
  });
};
const type = async (label: string, value: string) => {
  const input = tree.root.findAllByType(TextInput).find(i => i.props.accessibilityLabel === label);
  if (!input) {
    throw new Error(`no input "${label}"`);
  }
  await act(async () => {
    input.props.onChangeText(value);
  });
};

const pressLabel = async (label: string) => {
  const matches = tree.root.findAll(
    n => n.props?.accessibilityLabel === label && typeof n.props?.onPress === 'function',
  );
  const target = matches[matches.length - 1];
  if (!target) {
    throw new Error(`no pressable with label "${label}"`);
  }
  await act(async () => {
    await target.props.onPress();
  });
};

afterEach(async () => {
  delete (NativeModules as Record<string, unknown>).DeviceMediaLocation;
  await act(async () => tree.unmount());
});

describe('Mobile Place Suggestions (M10: U20-U27)', () => {
  test('requires province -> ward -> detail address, silently geocodes without showing coords, uploads space photo, and submits with Idempotency-Key', async () => {
    const uploadedFileId = '65f000000000000000000701';
    (NativeModules as Record<string, unknown>).DeviceMediaLocation = {
      pickPlaceImages: jest.fn(async () => [
        {
          uri: 'file:///cache/space.jpg',
          name: 'space.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 12345,
        },
      ]),
    };

    const { session, calls } = makeSession(call => {
      if (call.path.startsWith('/home')) {
        return ok({ categories: [], nearby: [], topRated: [], recentlyUpdated: [] });
      }
      if (call.path.startsWith('/taxonomies/place-categories')) {
        return ok(page([]));
      }
      if (call.path.startsWith('/locations/provinces')) {
        return ok(page([{ id: 'p1', code: '01', name: 'Thành phố Hà Nội', active: true }]));
      }
      if (call.path.startsWith('/locations/wards')) {
        return ok(page([{ id: 'w1', code: '00643', name: 'Phường Thanh Liệt', active: true }]));
      }
      if (call.path.startsWith('/locations/geocode')) {
        return ok({
          location: { lat: 20.971234, lng: 105.798765 },
          line1: '48A1 ngõ 123 Yên Xá',
          provinceCode: '01',
          provinceName: 'Thành phố Hà Nội',
          wardCode: '00643',
          wardName: 'Phường Thanh Liệt',
          displayText: '48A1 ngõ 123 Yên Xá, Phường Thanh Liệt, Thành phố Hà Nội',
        });
      }
      if (call.method === 'POST' && call.path === '/places/images') {
        return ok(
          {
            fileId: uploadedFileId,
            url: `/api/v1/places/media/${uploadedFileId}`,
            mimeType: 'image/jpeg',
            sizeBytes: 12345,
          },
          201,
        );
      }
      if (call.method === 'POST' && call.path === '/place-suggestions/duplicate-check') {
        return ok({
          requiresReview: true,
          possibleDuplicates: [
            {
              placeId: samplePlace.id,
              name: samplePlace.name,
              category: 'CAFE',
              status: 'PUBLISHED',
              distanceMeters: 45,
              similarityScore: 0.72,
            },
          ],
        });
      }
      if (call.method === 'POST' && call.path === '/place-suggestions') {
        return ok(rejectedSuggestion, 201);
      }
      if (call.method === 'GET' && call.path.startsWith('/users/me/place-suggestions')) {
        return ok(page([rejectedSuggestion]));
      }
      return undefined;
    });

    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
    });
    await flush();

    // Open U20 from Home
    await pressButton('Đề xuất địa điểm mới');
    await flush();

    // Raw coordinates must NEVER be shown to user
    expect(everything()).not.toContain('Vị trí tọa độ');
    expect(everything()).not.toContain('10.77690');

    await type('Tên địa điểm *', 'Góc Học Yên Xá');

    // Enforces required Province -> Ward -> Detail Address
    await pressButton('Tiếp tục');
    expect(everything()).toContain('Vui lòng chọn Tỉnh / Thành phố.');

    await pressLabel('Tỉnh / Thành phố *');
    await pressLabel('Thành phố Hà Nội');
    await flush();

    await pressButton('Tiếp tục');
    expect(everything()).toContain('Vui lòng chọn Phường / Xã.');

    await pressLabel('Phường / Xã *');
    await pressLabel('Phường Thanh Liệt');
    await type('Địa chỉ chi tiết *', '48A1 ngõ 123 Yên Xá');

    // Upload space photo from device
    await pressLabel('Tải ảnh không gian lên');
    await flush();
    expect(everything()).toContain('Ảnh bìa');

    // Trigger silent geocode + duplicate check -> U22 warning
    await pressButton('Tiếp tục');
    await flush();
    expect(everything()).toContain('Phát hiện địa điểm gần giống');
    expect(everything()).toContain('The Study Loft');

    // Continue -> U25 confirm (still hides raw coords) -> POST with Idempotency-Key
    await pressButton('Không trùng, tiếp tục xác nhận');
    expect(everything()).not.toContain('20.971234');
    await pressButton('Xác nhận gửi đề xuất');
    await flush();

    const post = calls.find(c => c.method === 'POST' && c.path === '/place-suggestions');
    expect(post).toBeDefined();
    expect(post?.headers?.['Idempotency-Key']).toMatch(/^suggest-create-/);
    expect(post?.body).toMatchObject({
      type: 'CREATE',
      proposedPlace: {
        name: 'Góc Học Yên Xá',
        address: {
          line1: '48A1 ngõ 123 Yên Xá',
          provinceCode: '01',
          wardCode: '00643',
          displayText: '48A1 ngõ 123 Yên Xá, Phường Thanh Liệt, Thành phố Hà Nội',
        },
        location: { lat: 20.971234, lng: 105.798765 },
        imageFileIds: [uploadedFileId],
        coverFileId: uploadedFileId,
      },
    });
  });

  test('fills province, ward and exact street silently from current GPS location', async () => {
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.GRANTED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]: PermissionsAndroid.RESULTS.GRANTED,
    } as never);
    (NativeModules as Record<string, unknown>).DeviceMediaLocation = {
      getCurrentPosition: jest.fn(async () => ({ lat: 21.028511, lng: 105.854199, accuracy: 12 })),
    };

    const { session } = makeSession(call => {
      if (call.path.startsWith('/home')) {
        return ok({ categories: [], nearby: [], topRated: [], recentlyUpdated: [] });
      }
      if (call.path.startsWith('/taxonomies/place-categories')) {
        return ok(page([]));
      }
      if (call.path.startsWith('/locations/provinces')) {
        return ok(page([{ id: 'p1', code: '01', name: 'Thành phố Hà Nội', active: true }]));
      }
      if (call.path.startsWith('/locations/wards')) {
        return ok(page([{ id: 'w1', code: '00004', name: 'Phường Hoàn Kiếm', active: true }]));
      }
      if (call.path.startsWith('/locations/reverse')) {
        return ok({
          location: { lat: 21.028511, lng: 105.854199 },
          line1: '15 Đinh Tiên Hoàng',
          provinceCode: '01',
          provinceName: 'Thành phố Hà Nội',
          wardCode: '00004',
          wardName: 'Phường Hoàn Kiếm',
          displayText: '15 Đinh Tiên Hoàng, Phường Hoàn Kiếm, Thành phố Hà Nội',
        });
      }
      return undefined;
    });

    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
    });
    await flush();

    await pressButton('Đề xuất địa điểm mới');
    await flush();
    await pressLabel('Lấy vị trí hiện tại');
    await flush();

    expect(everything()).toContain('Thành phố Hà Nội');
    expect(everything()).toContain('Phường Hoàn Kiếm');
    expect(everything()).toContain('Đã tự động điền địa chỉ chính xác từ vị trí hiện tại.');
    expect(everything()).not.toContain('21.028511');
  });

  test('lists my suggestions (U26) and opens detail (U27) displaying rejectionReason', async () => {
    const { session } = makeSession(call => {
      if (call.path.startsWith('/home')) {
        return ok({ categories: [], nearby: [], topRated: [], recentlyUpdated: [] });
      }
      if (call.path.startsWith('/taxonomies/place-categories')) {
        return ok(page([]));
      }
      if (call.path.startsWith('/users/me/place-suggestions?')) {
        return ok(page([rejectedSuggestion]));
      }
      if (call.path === `/users/me/place-suggestions/${rejectedSuggestion.id}`) {
        return ok(rejectedSuggestion);
      }
      return undefined;
    });

    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
    });
    const profileTab = tree.root.find(
      n => n.props.route?.name === 'Profile' && typeof n.props.onPress === 'function',
    );
    await act(async () => {
      profileTab.props.onPress();
    });
    const sugRow = tree.root
      .findAll(n => typeof n.props.onPress === 'function' && n.props.accessibilityRole === 'button' && textOf(n).includes('Đề xuất của tôi'))
      .pop()!;
    await act(async () => {
      sugRow.props.onPress();
    });
    await flush();

    expect(everything()).toContain('Quán Học Mới');
    const cardBtn = tree.root
      .findAll(n => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === 'Xem đề xuất Quán Học Mới')
      .pop()!;
    await act(async () => {
      cardBtn.props.onPress();
    });
    await flush();

    expect(everything()).toContain('Lý do từ chối từ quản trị viên');
    expect(everything()).toContain('Địa điểm đã trùng với cơ sở hiện có trên bản đồ.');
  });

  test('edit suggestion speaks plain Vietnamese and sends only what the backend accepts', async () => {
    const { session, calls } = makeSession(call => {
      if (call.method === 'POST' && call.path === '/place-suggestions') {
        return ok({ ...rejectedSuggestion, type: 'UPDATE', status: 'PENDING' }, 201);
      }
      if (call.path.startsWith('/users/me/place-suggestions')) {
        return ok(page([]));
      }
      return undefined;
    });
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SafeAreaProvider>
          <ToastProvider>
            <AuthProvider manager={session}>
              <QueryProvider>
                <ConfirmProvider>
                  <ModalCoordinator>
                    <UpdateSuggestionModal place={samplePlace} />
                  </ModalCoordinator>
                </ConfirmProvider>
              </QueryProvider>
            </AuthProvider>
          </ToastProvider>
        </SafeAreaProvider>,
      );
    });
    await flush();
    const noCodes = () => {
      expect(everything()).not.toMatch(/\b(QUIET|BOTH|SOLO|GROUP|VERY_QUIET|NOISY)\b/);
      expect(everything()).not.toMatch(/quietLevel|studySuitability|Giá trị mới|trường/);
    };

    // Bước chọn mục: giá trị hiện tại bằng chữ.
    expect(everything()).toContain('Hiện tại: Yên tĩnh');
    expect(everything()).toContain('Hiện tại: Cả một mình & nhóm');
    noCodes();
    const row = tree.root
      .findAll(n => typeof n.props.onPress === 'function' && textOf(n).includes('Độ yên tĩnh'))
      .pop()!;
    await act(async () => row.props.onPress());
    await pressButton('Tiếp tục');
    await flush();

    // Bước nhập: chọn từ danh sách, chưa đổi thì báo giống hiện tại.
    noCodes();
    await pressButton('Xem lại trước khi gửi');
    expect(everything()).toContain('Thông tin mới của mục "Độ yên tĩnh" đang giống thông tin hiện tại.');
    await act(async () => tree.root.findByType(SelectField).props.onChange('NOISY'));
    const reason = tree.root.findAllByType(TextInput).find(i => i.props.accessibilityLabel === 'Vì sao cần sửa?')!;
    await act(async () => reason.props.onChangeText('Buổi tối quán rất đông và ồn ào'));
    await pressButton('Xem lại trước khi gửi');
    await flush();

    // Bước xem lại rồi gửi: chữ trên màn hình, mã gốc trong yêu cầu.
    expect(everything()).toContain('Hiện tại: Yên tĩnh');
    expect(everything()).toContain('Đề xuất: Ồn ào');
    noCodes();
    await pressButton('Gửi gợi ý');
    await flush();
    const sent = calls.find(c => c.method === 'POST' && c.path === '/place-suggestions');
    // Backend từ chối trường lạ: chỉ gửi đúng fieldPath, newValue, reason (giá trị cũ do backend tự lấy).
    expect(sent?.body).toEqual({
      type: 'UPDATE',
      placeId: samplePlace.id,
      changes: [{ fieldPath: 'quietLevel', newValue: 'NOISY', reason: 'Buổi tối quán rất đông và ồn ào' }],
    });
  });

  test('a rejected edit suggestion explains why instead of doing nothing', async () => {
    const { session } = makeSession(call => {
      if (call.method === 'POST' && call.path === '/place-suggestions') {
        return {
          status: 422,
          ok: false,
          json: async () => ({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Nội dung đề xuất chỉnh sửa chưa hợp lệ.',
              details: [{ field: 'changes.0.newValue', rule: 'x', message: 'Không hợp lệ.' }],
            },
            requestId: 'r',
          }),
          headers: { get: () => null },
        } as unknown as Response;
      }
      return undefined;
    });
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SafeAreaProvider>
          <ToastProvider>
            <AuthProvider manager={session}>
              <QueryProvider>
                <ConfirmProvider>
                  <ModalCoordinator>
                    <UpdateSuggestionModal place={samplePlace} />
                  </ModalCoordinator>
                </ConfirmProvider>
              </QueryProvider>
            </AuthProvider>
          </ToastProvider>
        </SafeAreaProvider>,
      );
    });
    await flush();
    const row = tree.root
      .findAll(n => typeof n.props.onPress === 'function' && textOf(n).includes('Số điện thoại'))
      .pop()!;
    await act(async () => row.props.onPress());
    await pressButton('Tiếp tục');
    const inputs = tree.root.findAllByType(TextInput);
    await act(async () => inputs.find(i => i.props.accessibilityLabel === 'Thông tin đúng')!.props.onChangeText('0335473760'));
    await act(async () => inputs.find(i => i.props.accessibilityLabel === 'Vì sao cần sửa?')!.props.onChangeText('Cửa hàng cập nhật số mới'));
    await pressButton('Xem lại trước khi gửi');
    await pressButton('Gửi gợi ý');
    await flush();
    expect(everything()).toContain('Nội dung đề xuất chỉnh sửa chưa hợp lệ.');
  });

  test('an address edit is sent as the whole address the backend accepts', async () => {
    const { session, calls } = makeSession(call => {
      if (call.method === 'POST' && call.path === '/place-suggestions') {
        return ok({ ...rejectedSuggestion, type: 'UPDATE', status: 'PENDING' }, 201);
      }
      if (call.path.startsWith('/users/me/place-suggestions')) {
        return ok(page([]));
      }
      return undefined;
    });
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SafeAreaProvider>
          <ToastProvider>
            <AuthProvider manager={session}>
              <QueryProvider>
                <ConfirmProvider>
                  <ModalCoordinator>
                    <UpdateSuggestionModal place={{ ...samplePlace, address: { ...samplePlace.address, displayText: 'cũ' } }} />
                  </ModalCoordinator>
                </ConfirmProvider>
              </QueryProvider>
            </AuthProvider>
          </ToastProvider>
        </SafeAreaProvider>,
      );
    });
    await flush();
    const row = tree.root
      .findAll(n => typeof n.props.onPress === 'function' && textOf(n).includes('Địa chỉ'))
      .pop()!;
    await act(async () => row.props.onPress());
    await pressButton('Tiếp tục');
    const inputs = tree.root.findAllByType(TextInput);
    await act(async () => inputs.find(i => i.props.accessibilityLabel === 'Thông tin đúng')!.props.onChangeText('90 Đồng Khởi'));
    await act(async () => inputs.find(i => i.props.accessibilityLabel === 'Vì sao cần sửa?')!.props.onChangeText('Quán chuyển sang số nhà mới'));
    await pressButton('Xem lại trước khi gửi');
    await pressButton('Gửi gợi ý');
    await flush();
    const sent = calls.find(c => c.method === 'POST' && c.path === '/place-suggestions');
    expect(sent?.body).toEqual({
      type: 'UPDATE',
      placeId: samplePlace.id,
      changes: [
        {
          fieldPath: 'address',
          newValue: { line1: '90 Đồng Khởi', provinceCode: '79', countryCode: 'VN' },
          reason: 'Quán chuyển sang số nhà mới',
        },
      ],
    });
  });
});
