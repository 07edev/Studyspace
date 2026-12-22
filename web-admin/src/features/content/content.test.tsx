import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { body, fail, makeAdmin, mockApi, ok, page, renderApp, resetApi, signedIn, userRow } from '../../test/helpers';

beforeEach(resetApi);
afterEach(resetApi);

const author = { id: 'aaaaaaaaaaaaaaaaaaaaaaa1', displayName: 'Lan Pham' };
const moderator = makeAdmin({
  admin: {
    status: 'ACTIVE',
    permissions: [
      { module: 'POSTS', actions: ['READ', 'MODERATE'] },
      { module: 'COMMENTS', actions: ['READ', 'MODERATE'] },
      { module: 'DOCUMENTS', actions: ['READ', 'MODERATE'] },
      { module: 'REPORTS', actions: ['READ', 'ASSIGN', 'MODERATE'] },
    ],
  },
});
const readOnly = makeAdmin({
  admin: { status: 'ACTIVE', permissions: [{ module: 'POSTS', actions: ['READ'] }, { module: 'REPORTS', actions: ['READ'] }] },
});

const post = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1', author, title: 'Mẹo ôn thi cuối kỳ', content: 'Nội dung', category: 'Kinh nghiệm',
  subjectIds: [], tags: [], imageFileIds: [], documentIds: [], status: 'PUBLISHED',
  likesCount: 2, commentsCount: 1, version: 3, createdAt: '2026-11-01T00:00:00.000Z', ...overrides,
});
const comment = (overrides: Record<string, unknown> = {}) => ({
  id: 'c1', postId: 'p1', author, content: 'Nội dung bình luận', status: 'PUBLISHED',
  replyCount: 0, version: 2, createdAt: '2026-11-01T00:00:00.000Z', ...overrides,
});
const documentRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'd1', title: 'Đề cương Giải tích', category: 'Đề cương', fileId: 'f1', fileName: 'gt.pdf', format: 'PDF',
  sizeBytes: 120_000, visibility: 'PUBLIC', status: 'PENDING', shareRightsConfirmed: true, author, version: 1,
  createdAt: '2026-11-01T00:00:00.000Z', ...overrides,
});
const report = (overrides: Record<string, unknown> = {}) => ({
  id: 'r1', targetType: 'POST', targetId: 'p1', reason: 'SPAM', evidenceFileIds: ['e1'], reporter: author,
  status: 'OPEN', version: 1, createdAt: '2026-11-01T00:00:00.000Z', ...overrides,
});

describe('ADM-16 posts', () => {
  it('filters by q/status and hides a post with a reason and the current version (A36)', async () => {
    const urls: URL[] = [];
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/posts': url => (urls.push(url), ok(page([post()]))),
      'PATCH /admin/posts/p1/moderation': () => ok(post({ status: 'HIDDEN', version: 4 })),
    });

    renderApp('/posts');
    expect(await screen.findByText('Mẹo ôn thi cuối kỳ')).toBeInTheDocument();
    expect(screen.getByText('Lan Pham')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Tìm kiếm'), 'ôn thi');
    await waitFor(() => expect(urls.at(-1)!.searchParams.get('q')).toBe('ôn thi'));
    await userEvent.selectOptions(screen.getByLabelText('Trạng thái'), 'PUBLISHED');
    await waitFor(() => expect(urls.at(-1)!.searchParams.get('status')).toBe('PUBLISHED'));

    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Ẩn' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Ẩn bài viết' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Lý do (lưu vào nhật ký)'), 'Quảng cáo trái phép');
    await userEvent.click(confirm);
    await waitFor(() => expect(api.count('PATCH /admin/posts/p1/moderation')).toBe(1));
    const sent = body(api.calls.find(c => c.key === 'PATCH /admin/posts/p1/moderation')!.init);
    expect(sent).toEqual({ action: 'HIDE', reason: 'Quảng cáo trái phép', expectedVersion: 3 });
  });

  it('shows the post with attachments (A35) and hides moderation buttons from readers', async () => {
    mockApi({
      ...signedIn(readOnly),
      'GET /admin/posts': () => ok(page([post({ imageFileIds: ['img1'] })])),
      'GET /admin/posts/p1': () => ok(post({ imageFileIds: ['img1'] })),
    });
    renderApp('/posts');
    await screen.findByText('Mẹo ôn thi cuối kỳ');
    expect(within(screen.getByRole('table')).queryByRole('button', { name: 'Ẩn' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Xem Mẹo ôn thi cuối kỳ' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('button', { name: 'Ảnh 1' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Ẩn bài viết' })).not.toBeInTheDocument();
  });
});

describe('ADM-17 comments', () => {
  it('shows comment thread context and hides with the current version (A38/A39)', async () => {
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/comments': url => {
        if (url.searchParams.get('postId') === 'p1') {
          return ok(page([comment({ parentId: 'c1', id: 'c2', content: 'Phản hồi' })]));
        }
        return ok(page([comment()]));
      },
      'GET /admin/comments/c1': () => ok({
        ...comment(),
        post: { id: 'p1', title: 'Mẹo ôn thi', status: 'PUBLISHED' },
      }),
      'PATCH /admin/comments/c1/moderation': () => ok(comment({ status: 'HIDDEN', version: 3 })),
    });
    renderApp('/comments');
    await screen.findByText('Nội dung bình luận');
    await userEvent.click(screen.getByRole('button', { name: 'Xem' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Mẹo ôn thi')).toBeInTheDocument();
    expect(await within(dialog).findByText('Phản hồi')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ẩn bình luận' }));
    const confirm = await screen.findByRole('dialog');
    await userEvent.type(within(confirm).getByLabelText('Lý do (lưu vào nhật ký)'), 'Vi phạm quy tắc cộng đồng');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Ẩn bình luận' }));
    await waitFor(() => expect(api.count('PATCH /admin/comments/c1/moderation')).toBe(1));
    expect(body(api.calls.find(c => c.key === 'PATCH /admin/comments/c1/moderation')!.init))
      .toEqual({ action: 'HIDE', reason: 'Vi phạm quy tắc cộng đồng', expectedVersion: 2 });
  });

  it('shows the picture of a comment, its parent and replies in the detail (A38)', async () => {
    mockApi({
      ...signedIn(moderator),
      'GET /admin/comments': url => {
        if (url.searchParams.get('postId') === 'p1') {
          return ok(page([comment({ parentId: 'c1', id: 'c2', content: 'Phản hồi', imageFileId: 'img2' })]));
        }
        return ok(page([comment({ content: '', imageFileId: 'img1', status: 'HIDDEN' })]));
      },
      'GET /admin/comments/c1': () => ok({
        ...comment({ content: '', imageFileId: 'img1', status: 'HIDDEN' }),
        post: { id: 'p1', title: 'Mẹo ôn thi', status: 'PUBLISHED' },
      }),
      'GET /files/img1/access': () => ok({ url: '/api/v1/files/local/tok-1', expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: true }),
      'GET /files/img2/access': () => ok({ url: '/api/v1/files/local/tok-2', expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: true }),
    });
    renderApp('/comments');
    expect(await screen.findByText('(chỉ có ảnh)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Xem' }));
    const dialog = await screen.findByRole('dialog');
    const images = await within(dialog).findAllByRole('img', { name: 'Ảnh trong bình luận' });
    await waitFor(() => expect(within(dialog).getAllByRole('img', { name: 'Ảnh trong bình luận' })).toHaveLength(2));
    expect(images[0]).toHaveAttribute('src', '/api/v1/files/local/tok-1');
    expect(within(dialog).getAllByRole('img', { name: 'Ảnh trong bình luận' })[1]).toHaveAttribute('src', '/api/v1/files/local/tok-2');
  });

  it('restores a hidden comment (A40)', async () => {
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/comments': () => ok(page([comment({ status: 'HIDDEN' })])),
      'PATCH /admin/comments/c1/moderation': () => ok(comment({ status: 'PUBLISHED', version: 3 })),
    });
    renderApp('/comments');
    await screen.findByText('Nội dung bình luận');
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Lý do (lưu vào nhật ký)'), 'Đã xác minh nội dung hợp lệ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Khôi phục bình luận' }));
    await waitFor(() => expect(api.count('PATCH /admin/comments/c1/moderation')).toBe(1));
    expect(body(api.calls.find(c => c.key === 'PATCH /admin/comments/c1/moderation')!.init))
      .toEqual({ action: 'RESTORE', reason: 'Đã xác minh nội dung hợp lệ', expectedVersion: 2 });
  });
});

describe('ADM-18/19 documents', () => {
  it('opens the review page from the queue and approves with expectedVersion (A42)', async () => {
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/documents': () => ok(page([documentRow()])),
      'GET /taxonomies/subjects': () => fail(404, 'NOT_FOUND', 'Chưa có'),
      'GET /taxonomies/majors': () => fail(404, 'NOT_FOUND', 'Chưa có'),
      'GET /admin/documents/d1': () => ok(documentRow()),
      'PATCH /admin/documents/d1/moderation': () => ok(documentRow({ status: 'APPROVED', version: 2 })),
    });
    renderApp('/documents');
    await screen.findByText('Đề cương Giải tích');
    await userEvent.click(screen.getByRole('button', { name: 'Kiểm duyệt' }));
    expect(await screen.findByRole('heading', { name: 'Đề cương Giải tích' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Duyệt' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Duyệt tài liệu' }));
    await waitFor(() => expect(api.count('PATCH /admin/documents/d1/moderation')).toBe(1));
    expect(body(api.calls.find(c => c.key === 'PATCH /admin/documents/d1/moderation')!.init))
      .toEqual({ action: 'APPROVE', expectedVersion: 1 });
  });

  it('requires a reason to reject (A43) and explains an unsupported preview (A41)', async () => {
    mockApi({
      ...signedIn(moderator),
      'GET /admin/documents/d1': () => ok(documentRow({ format: 'DOCX' })),
      'GET /admin/documents/d1/preview-access': () => fail(415, 'PREVIEW_UNSUPPORTED', 'Chỉ hỗ trợ xem trước PDF.'),
    });
    renderApp('/documents/d1');
    await userEvent.click(await screen.findByRole('button', { name: 'Xem trước tệp' }));
    expect(await screen.findByText('Định dạng này chưa hỗ trợ xem trước')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Từ chối tài liệu' })).toBeDisabled();
  });
});

describe('TV3 admin additions', () => {
  it('previews a document straight from the ADM-18 list (A41)', async () => {
    mockApi({
      ...signedIn(moderator),
      'GET /admin/documents': () => ok(page([documentRow()])),
      'GET /taxonomies/subjects': () => fail(404, 'NOT_FOUND', 'Chưa có'),
      'GET /taxonomies/majors': () => fail(404, 'NOT_FOUND', 'Chưa có'),
      'GET /admin/documents/d1/preview-access': () => fail(409, 'FILE_SCAN_PENDING', 'Tệp chưa được quét xong.'),
    });
    renderApp('/documents');
    await userEvent.click(await screen.findByRole('button', { name: 'Xem trước Đề cương Giải tích' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Tệp chưa sẵn sàng')).toBeInTheDocument();
  });

  it('reloads the report after a version conflict and names the assignee', async () => {
    let version = 1;
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/reports/eligible-assignees': () => ok(page([{ id: 'u9', displayName: 'Minh', status: 'ACTIVE' }])),
      'GET /admin/reports/r1': () => ok({
        ...report({ version, status: version > 1 ? 'ASSIGNED' : 'OPEN', assignedTo: version > 1 ? 'u9' : undefined }),
        target: { available: false },
        availableResolutions: ['NO_ACTION'],
      }),
      'POST /admin/reports/r1/decision': () => {
        version = 2;
        return fail(409, 'VERSION_CONFLICT', 'Báo cáo vừa được người khác cập nhật.');
      },
    });
    renderApp('/reports/r1');
    await screen.findByText(/Không thể tải thông tin đối tượng/);
    await userEvent.click(screen.getByRole('button', { name: 'Bác bỏ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Lý do quyết định'), 'Không có bằng chứng vi phạm.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
    expect(await within(dialog).findByText('Báo cáo vừa được người khác cập nhật.')).toBeInTheDocument();
    await waitFor(() => expect(api.count('GET /admin/reports/r1')).toBeGreaterThan(1));
    expect(await screen.findByText('Minh')).toBeInTheDocument();
  });
});

describe('ADM-22/23 reports', () => {
  it('assigns a report to an eligible admin with a note (A45)', async () => {
    const urls: URL[] = [];
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/reports': url => (urls.push(url), ok(page([report()]))),
      'GET /admin/reports/eligible-assignees': () => ok(page([{ id: 'u1', displayName: 'Ada Admin', status: 'ACTIVE' }, { id: 'u9', displayName: 'Minh', status: 'ACTIVE' }])),
      'PUT /admin/reports/r1/assignment': () => ok(report({ status: 'ASSIGNED', assignedTo: 'u9', version: 2 })),
    });
    renderApp('/reports');
    await screen.findByText('Spam');
    // An incomplete id is not sent (the server would answer 400); a full ObjectId is.
    await userEvent.type(screen.getByLabelText('Mã đối tượng'), 'p1');
    expect(await screen.findByText('Mã gồm 24 ký tự 0-9, a-f.')).toBeInTheDocument();
    expect(urls.at(-1)!.searchParams.has('targetId')).toBe(false);
    await userEvent.clear(screen.getByLabelText('Mã đối tượng'));
    await userEvent.type(screen.getByLabelText('Mã đối tượng'), 'bbbbbbbbbbbbbbbbbbbbbbb1');
    await waitFor(() => expect(urls.at(-1)!.searchParams.get('targetId')).toBe('bbbbbbbbbbbbbbbbbbbbbbb1'));
    await userEvent.type(screen.getByLabelText('Từ ngày'), '2026-11-01');
    // Whole days in Vietnam time, inclusive.
    await waitFor(() => expect(urls.at(-1)!.searchParams.get('from')).toBe('2026-11-01T00:00:00.000+07:00'));
    await userEvent.type(screen.getByLabelText('Đến ngày'), '2026-11-30');
    await waitFor(() => expect(urls.at(-1)!.searchParams.get('to')).toBe('2026-11-30T23:59:59.999+07:00'));
    await userEvent.click(screen.getByRole('button', { name: 'Phân công' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(await within(dialog).findByLabelText('Người xử lý'), 'u9');
    await userEvent.type(within(dialog).getByLabelText('Ghi chú (không bắt buộc)'), 'Ưu tiên');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Phân công' }));
    await waitFor(() => expect(api.count('PUT /admin/reports/r1/assignment')).toBe(1));
    expect(body(api.calls.find(c => c.key === 'PUT /admin/reports/r1/assignment')!.init))
      .toEqual({ adminId: 'u9', note: 'Ưu tiên', expectedVersion: 1 });
  });

  it('resolves with a resolution and shows evidence only through file access (A46, A49)', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/reports/r1': () => ok({
        ...report(),
        targetOwnerId: author.id,
        target: { available: true, version: 2, summary: { title: 'Bài quảng cáo', status: 'PUBLISHED' } },
        availableResolutions: ['HIDE_CONTENT', 'REMOVE_CONTENT', 'WARN_USER', 'SUSPEND_USER', 'NO_ACTION'],
      }),
      'POST /admin/reports/r1/decision': () => ok({ report: report({ status: 'RESOLVED', version: 2 }), notificationQueued: true }),
      'GET /files/e1/access': () => ok({ url: 'https://files.test/e1', expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: true }),
    });
    renderApp('/reports/r1');
    expect(await screen.findByText('Bài quảng cáo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở tệp 1' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mở tệp 1' }));
    await waitFor(() => expect(api.count('GET /files/e1/access')).toBe(1));
    expect(open).toHaveBeenCalledWith('https://files.test/e1', '_blank', 'noopener,noreferrer');
    await userEvent.click(screen.getByRole('button', { name: 'Chấp nhận & xử lý' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Xác nhận' });
    await userEvent.type(within(dialog).getByLabelText('Lý do quyết định'), 'Nội dung quảng cáo lặp lại.');
    expect(confirm).toBeDisabled(); // a resolution is still required
    await userEvent.selectOptions(within(dialog).getByLabelText('Hình thức xử lý'), 'HIDE_CONTENT');
    await userEvent.click(confirm);
    await waitFor(() => expect(api.count('POST /admin/reports/r1/decision')).toBe(1));
    expect(body(api.calls.find(c => c.key === 'POST /admin/reports/r1/decision')!.init)).toEqual({
      action: 'RESOLVE', resolution: 'HIDE_CONTENT', reason: 'Nội dung quảng cáo lặp lại.', expectedVersion: 1,
    });
    open.mockRestore();
  });

  it('gives READ-only admins no decision buttons', async () => {
    mockApi({
      ...signedIn(readOnly),
      'GET /admin/reports/r1': () => ok({ ...report(), target: { available: false }, availableResolutions: ['NO_ACTION'] }),
    });
    renderApp('/reports/r1');
    await screen.findByText(/Không thể tải thông tin đối tượng/);
    expect(screen.queryByRole('button', { name: 'Bác bỏ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chấp nhận & xử lý' })).not.toBeInTheDocument();
  });

  it('rejects a report with a reason and expectedVersion (A47)', async () => {
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/reports/r1': () => ok({
        ...report(),
        target: { available: false },
        availableResolutions: ['NO_ACTION'],
      }),
      'POST /admin/reports/r1/decision': () => ok({ report: report({ status: 'REJECTED', version: 2 }), notificationQueued: true }),
    });
    renderApp('/reports/r1');
    await screen.findByText(/Không thể tải thông tin đối tượng/);
    await userEvent.click(screen.getByRole('button', { name: 'Bác bỏ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Lý do quyết định'), 'Không có bằng chứng vi phạm.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(api.count('POST /admin/reports/r1/decision')).toBe(1));
    expect(body(api.calls.find(c => c.key === 'POST /admin/reports/r1/decision')!.init)).toEqual({
      action: 'REJECT',
      reason: 'Không có bằng chứng vi phạm.',
      expectedVersion: 1,
    });
  });

  it('reuses the user status dialog for a related account (A48)', async () => {
      const relatedAdmin = makeAdmin({
        admin: {
          status: 'ACTIVE',
          permissions: [
            { module: 'REPORTS', actions: ['READ', 'MODERATE'] },
            { module: 'USERS', actions: ['UPDATE'] },
          ],
        },
      });
      const api = mockApi({
          ...signedIn(relatedAdmin),
        'GET /admin/reports/r1': () => ok({
          ...report(),
          targetOwnerId: author.id,
          target: { available: true, summary: { title: 'Bài viết' } },
          availableResolutions: ['NO_ACTION'],
        }),
        'GET /admin/users/aaaaaaaaaaaaaaaaaaaaaaa1': () => ok({
          user: userRow({ id: author.id, profile: { displayName: 'Lan Pham' } }),
          postCount: 1,
          documentCount: 0,
          reviewCount: 0,
          suggestionCount: 0,
        }),
        'PATCH /admin/users/aaaaaaaaaaaaaaaaaaaaaaa1/status': () => ok(userRow({
          id: author.id,
          status: 'SUSPENDED',
          profile: { displayName: 'Lan Pham' },
        })),
      });
      renderApp('/reports/r1');
      await screen.findByText('Bài viết');
      await userEvent.click(screen.getByRole('button', { name: 'Khóa / mở khóa tài khoản liên quan' }));
      const dialog = await screen.findByRole('dialog');
      await userEvent.type(within(dialog).getByLabelText('Lý do'), 'Tài khoản liên quan có hành vi vi phạm.');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Khóa tài khoản' }));
      await waitFor(() => expect(api.count('PATCH /admin/users/aaaaaaaaaaaaaaaaaaaaaaa1/status')).toBe(1));
      expect(body(api.calls.find(c => c.key === 'PATCH /admin/users/aaaaaaaaaaaaaaaaaaaaaaa1/status')!.init))
        .toEqual({ action: 'SUSPEND', reason: 'Tài khoản liên quan có hành vi vi phạm.' });
  });
});
