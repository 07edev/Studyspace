import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { body, fail, makeAdmin, mockApi, ok, page, renderApp, resetApi, signedIn } from '../../test/helpers';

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

describe('ADM-22/23 reports', () => {
  it('assigns a report to an eligible admin with a note (A45)', async () => {
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/reports': () => ok(page([report()])),
      'GET /admin/reports/eligible-assignees': () => ok(page([{ id: 'u1', displayName: 'Ada Admin', status: 'ACTIVE' }, { id: 'u9', displayName: 'Minh', status: 'ACTIVE' }])),
      'PUT /admin/reports/r1/assignment': () => ok(report({ status: 'ASSIGNED', assignedTo: 'u9', version: 2 })),
    });
    renderApp('/reports');
    await screen.findByText('Spam');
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
    const api = mockApi({
      ...signedIn(moderator),
      'GET /admin/reports/r1': () => ok({
        ...report(),
        targetOwnerId: author.id,
        target: { available: true, version: 2, summary: { title: 'Bài quảng cáo', status: 'PUBLISHED' } },
        availableResolutions: ['HIDE_CONTENT', 'REMOVE_CONTENT', 'WARN_USER', 'SUSPEND_USER', 'NO_ACTION'],
      }),
      'POST /admin/reports/r1/decision': () => ok({ report: report({ status: 'RESOLVED', version: 2 }), notificationQueued: true }),
    });
    renderApp('/reports/r1');
    expect(await screen.findByText('Bài quảng cáo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở tệp 1' })).toBeInTheDocument();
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
});
