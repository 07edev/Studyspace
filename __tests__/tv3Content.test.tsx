/**
 * TV3 app flows: Cộng đồng (USR-18, U28–U30, U54/U55), Tài liệu (USR-23, U37–U39), Thông báo (U45).
 * @format
 */

import React from 'react';
import { Image, Linking, Text, TextInput } from 'react-native';
import Video from 'react-native-video';
import ReactTestRenderer from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import { Button } from '../src/shared/ui/Button';

const user = {
  id: 'u1',
  email: 'an@example.test',
  role: 'USER',
  status: 'ACTIVE',
  emailVerified: true,
  authProviders: ['PASSWORD'],
  profile: { displayName: 'An' },
  createdAt: '2026-01-01T00:00:00.000Z',
};
const author = { id: 'a1', displayName: 'Lan Phạm' };
const post = (overrides: object = {}) => ({
  id: 'p1', author, title: 'Mẹo ôn thi cuối kỳ', content: 'Chia sẻ cách ôn tập.', category: 'Kinh nghiệm',
  subjectIds: [], tags: [], imageFileIds: [], documentIds: [], status: 'PUBLISHED',
  likesCount: 2, commentsCount: 0, isLiked: false, isSaved: false, version: 1, createdAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});
const doc = (overrides: object = {}) => ({
  id: 'd1', title: 'Slide Kinh tế vi mô', category: 'Slide', format: 'PPTX', sizeBytes: 200_000, visibility: 'PUBLIC',
  status: 'APPROVED', author, downloadsCount: 3, createdAt: '2026-11-01T00:00:00.000Z', ...overrides,
});
const pageOf = (items: unknown[]) => ({ items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1, hasNext: false } });

const ok = (data: unknown, status = 200) =>
  ({ status, ok: true, json: async () => ({ success: true, data, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);
const noContent = () => ({ status: 204, ok: true, headers: { get: () => null } } as unknown as Response);
const failure = (status: number, code: string, message: string) =>
  ({ status, ok: false, json: async () => ({ success: false, error: { code, message }, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);

type Call = { method: string; path: string; query: URLSearchParams; body: any };
type Handler = (call: Call) => Response | Promise<Response>;

function makeApp(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const all: Record<string, Handler> = {
    'POST /auth/token/refresh': () => ok({ accessToken: 'a2', tokenType: 'Bearer', expiresInSeconds: 900, refreshToken: 'r2' }),
    'GET /auth/me': () => ok(user),
    'GET /users/me': () => ok(user),
    'GET /notifications/unread-count': () => ok({ count: 0 }),
    'GET /taxonomies/subjects': () => failure(404, 'NOT_FOUND', 'Chưa có'),
    ...routes,
  };
  const fetcher = jest.fn(async (url: string, init: RequestInit) => {
    const parsed = new URL(url);
    const call: Call = {
      method: init.method ?? 'GET',
      path: parsed.pathname,
      query: parsed.searchParams,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    };
    calls.push(call);
    const handler = all[`${call.method} ${call.path}`];
    return handler ? handler(call) : failure(404, 'NOT_FOUND', `unexpected ${call.method} ${call.path}`);
  });
  const session = new SessionManager(
    createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
    createMemoryTokenStorage('refresh-1'),
  );
  return { session, calls };
}

let tree: ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const mount = async (session: SessionManager) => {
  await act(async () => {
    tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
  });
};
const everything = () =>
  tree.root.findAllByType(Text).map(t => [t.props.children].flat().join('')).join(' | ');
const buttons = (title: string) => tree.root.findAllByType(Button).filter(b => b.props.title === title);
const press = async (title: string) => {
  const target = buttons(title).at(-1);
  if (!target) throw new Error(`no button "${title}"`);
  await act(async () => {
    await target.props.onPress();
  });
};
const pressAccessible = async (label: string) => {
  const target = tree.root.findAll(n =>
    n.props.accessibilityLabel === label && typeof n.props.onPress === 'function',
  ).at(-1);
  if (!target) throw new Error(`no accessible control "${label}"`);
  await act(async () => {
    await target.props.onPress();
  });
};
const pressChip = async (label: string) => {
  const chip = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function').at(-1);
  if (!chip) throw new Error(`no chip "${label}"`);
  await act(async () => {
    chip.props.onPress();
  });
};
const type = async (label: string, value: string) => {
  const input = tree.root.findAllByType(TextInput).filter(i => i.props.accessibilityLabel === label).at(-1);
  if (!input) throw new Error(`no field "${label}"`);
  await act(async () => {
    input.props.onChangeText(value);
  });
};
const openTab = async (name: 'Community' | 'Documents') => {
  const tab = tree.root.find(n => n.props.route?.name === name && typeof n.props.onPress === 'function');
  await act(async () => {
    tab.props.onPress();
  });
};
const settle = () => act(async () => {
  await new Promise<void>(resolve => setTimeout(() => resolve(), 0));
});

afterEach(async () => {
  await act(async () => tree.unmount());
});

describe('Cộng đồng (USR-18)', () => {
  test('shows the feed with authors, toggles a like by its current state and filters (U28)', async () => {
    let liked = false;
    const { session, calls } = makeApp({
      'GET /posts': () => ok(pageOf([post({ isLiked: liked, likesCount: liked ? 3 : 2 })])),
      'PUT /posts/p1/likes/me': () => {
        liked = true;
        return ok({ liked: true });
      },
      'DELETE /posts/p1/likes/me': () => {
        liked = false;
        return noContent();
      },
    });
    await mount(session);
    await openTab('Community');
    await settle();
    expect(everything()).toContain('Mẹo ôn thi cuối kỳ');
    expect(everything()).toContain('Lan Phạm');

    await pressAccessible('Thích');
    await settle();
    expect(calls.some(c => c.method === 'PUT' && c.path === '/posts/p1/likes/me')).toBe(true);
    await pressAccessible('Bỏ thích');
    expect(calls.some(c => c.method === 'DELETE' && c.path === '/posts/p1/likes/me')).toBe(true);

    await pressAccessible('Mở bộ lọc');
    await type('Tìm kiếm', 'Kinh nghiệm');
    await type('Chủ đề', 'Kinh nghiệm');
    await pressChip('Nhiều lượt thích');
    await settle();
    const last = calls.filter(c => c.path === '/posts').at(-1)!;
    expect(last.query.get('q')).toBe('Kinh nghiệm');
    expect(last.query.get('category')).toBe('Kinh nghiệm');
    expect(last.query.get('sort')).toBe('POPULAR');
  });

  test('reports a post with a spec reason and shows the report code (U54 → U55)', async () => {
    const { session, calls } = makeApp({
      'GET /posts': () => ok(pageOf([post()])),
      'POST /reports': ({ body }) => ok({ id: 'rep123', ...body, evidenceFileIds: [], status: 'OPEN', createdAt: '2026-11-02T00:00:00.000Z' }, 201),
    });
    await mount(session);
    await openTab('Community');
    await settle();
    await pressAccessible('Tùy chọn bài viết');
    await pressAccessible('Báo cáo');
    await pressChip('Lý do khác');
    await type('Mô tả (bắt buộc)', 'ngắn');
    expect(buttons('Gửi báo cáo').at(-1)!.props.disabled).toBe(true);
    await pressChip('Thông tin sai lệch');
    await press('Gửi báo cáo');
    const sent = calls.find(c => c.method === 'POST' && c.path === '/reports')!;
    expect(sent.body).toEqual({ targetType: 'POST', targetId: 'p1', reason: 'INACCURATE_INFO', description: 'ngắn' });
    expect(everything()).toContain('Đã gửi báo cáo');
    expect(everything()).toContain('rep123');
  });

  test('opens the post detail with comments (U30)', async () => {
    const { session } = makeApp({
      'GET /posts': () => ok(pageOf([post({ commentsCount: 1 })])),
      'GET /posts/p1': () => ok(post({ commentsCount: 1 })),
      'GET /posts/p1/comments': () => ok(pageOf([{ id: 'c1', postId: 'p1', author: { id: 'u9', displayName: 'Minh' }, content: 'Cảm ơn bạn!', status: 'PUBLISHED', replyCount: 0, likesCount: 0, isLiked: false, createdAt: '2026-11-02T00:00:00.000Z' }])),
    });

    await mount(session);
    await openTab('Community');
    await settle();
    await pressAccessible('Bình luận');
    await settle();
    await settle();
    expect(everything()).toContain('Chi tiết bài viết');
    expect(everything()).toContain('Cảm ơn bạn!');
  });

  test('orders video before multiple images and exposes file access', async () => {
    const { session, calls } = makeApp({
      'GET /posts': () => ok(pageOf([post({
        imageFileIds: ['i1', 'i2'],
        videoFileIds: ['v1'],
      })])),
      'GET /files/v1/access': () => ok({ url: 'https://files.test/v1.mp4', expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: true }),
      'GET /files/i1/access': () => ok({ url: 'https://files.test/i1.jpg', expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: true }),
      'GET /files/i2/access': () => ok({ url: 'https://files.test/i2.jpg', expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: true }),
    });
    await mount(session);
    await openTab('Community');
    await settle();
    await settle();
    expect(calls.some(c => c.path === '/files/v1/access')).toBe(true);
    expect(calls.some(c => c.path === '/files/i1/access')).toBe(true);
    expect(calls.some(c => c.path === '/files/i2/access')).toBe(true);
    expect(tree.root.findAllByType(Video)).toHaveLength(1);
    expect(tree.root.findAllByType(Image).filter(node =>
      node.props.source?.uri?.startsWith('https://files.test/i'),
    )).toHaveLength(2);
  });
});

describe('Tài liệu (USR-23)', () => {
  test('filters by format (U37) and falls back when preview is unsupported (U39)', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { session, calls } = makeApp({
      'GET /documents': () => ok(pageOf([doc()])),
      'GET /documents/d1': () => ok(doc()),
      'GET /documents/d1/preview-access': () => failure(415, 'PREVIEW_UNSUPPORTED', 'Chỉ hỗ trợ PDF.'),
      'POST /documents/d1/download-access': () => ok({ url: 'https://files.test/d1', expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: false }),
    });
    await mount(session);
    await openTab('Documents');
    await settle();
    expect(everything()).toContain('Slide Kinh tế vi mô');
    await pressAccessible('Mở bộ lọc');
    await pressChip('PowerPoint');
    await settle();
    expect(calls.filter(c => c.path === '/documents').at(-1)!.query.get('format')).toBe('PPTX');

    await press('Chi tiết');
    await settle();
    await press('Xem trước');
    expect(everything()).toContain('chưa hỗ trợ xem trước');
    await press('Tải xuống');
    expect(openURL).toHaveBeenCalledWith('https://files.test/d1');
    openURL.mockRestore();
  });
});

describe('Thông báo (U45)', () => {
  test('shows the unread count and marks everything read', async () => {
    let unread = 2;
    const { session, calls } = makeApp({
      'GET /posts': () => ok(pageOf([])),
      'GET /notifications/unread-count': () => ok({ count: unread }),
      'GET /notifications': () => ok(pageOf([
        { id: 'n1', type: 'REPORT_RESULT', title: 'Cập nhật báo cáo', body: 'Đã xử lý', targetType: 'REPORT', targetId: 'r1', createdAt: '2026-11-02T00:00:00.000Z' },
      ])),
      'POST /notifications/read-all': () => {
        unread = 0;
        return ok({ message: 'Đã đánh dấu.' });
      },
    });
    await mount(session);
    await openTab('Community');
    await settle();
    await pressAccessible('Thông báo');
    await settle();
    expect(everything()).toContain('2 chưa đọc');
    await press('Đánh dấu tất cả đã đọc');
    await settle();
    expect(calls.some(c => c.method === 'POST' && c.path === '/notifications/read-all')).toBe(true);
    expect(tree.root.findAllByType(Text).some(t => [t.props.children].flat().join('') === '0 chưa đọc')).toBe(true);
  });
});
