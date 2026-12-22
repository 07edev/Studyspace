/**
 * TV3 — Chi tiết bài viết (bottom comment box with one picture, flat comments, replies under their
 * comment), Tài liệu (bell, tap the card), Thông báo (tap to open, comment focus, swipe to delete).
 * @format
 */

import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import { SwipeToDelete, routeFor } from '../src/features/notifications/NotificationsModal';

const user = {
  id: 'u1', email: 'an@example.test', role: 'USER', status: 'ACTIVE', emailVerified: true,
  authProviders: ['PASSWORD'], profile: { displayName: 'An' }, createdAt: '2026-01-01T00:00:00.000Z',
};
const author = { id: 'a1', displayName: 'Lan Phạm' };
const post = {
  id: 'p1', author, title: 'Mẹo ôn thi cuối kỳ', content: 'Chia sẻ cách ôn tập.', category: 'Kinh nghiệm',
  subjectIds: [], tags: [], imageFileIds: [], videoFileIds: [], documentIds: [], status: 'PUBLISHED',
  likesCount: 2, commentsCount: 3, isLiked: false, isSaved: false, version: 1, createdAt: '2026-11-01T02:05:00.000Z',
};
const comment = (id: string, overrides: object = {}) => ({
  id, postId: 'p1', author: { id: 'u9', displayName: 'Minh' }, content: `Nội dung ${id}`, status: 'PUBLISHED',
  replyCount: 0, likesCount: 0, isLiked: false, createdAt: '2026-11-02T08:30:00.000Z', ...overrides,
});
const doc = {
  id: 'd1', title: 'Slide Kinh tế vi mô', category: 'Slide', format: 'PPTX', sizeBytes: 200_000, visibility: 'PUBLIC',
  status: 'APPROVED', author, downloadsCount: 3, createdAt: '2026-11-01T00:00:00.000Z',
};
const pageOf = (items: unknown[]) => ({ items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1, hasNext: false } });
const ok = (data: unknown, status = 200) =>
  ({ status, ok: true, json: async () => ({ success: true, data, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);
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
    'GET /notifications/unread-count': () => ok({ count: 1 }),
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
const texts = () => tree.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));
const everything = () => texts().join(' | ');
const settle = async (times = 3) => {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(() => resolve(), 0));
    });
  }
};
const byLabel = (label: string) =>
  tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
const tap = async (label: string) => {
  const target = byLabel(label).at(-1);
  if (!target) throw new Error(`nothing labelled "${label}"`);
  await act(async () => {
    await target.props.onPress();
  });
  await settle();
};
const tapId = async (testID: string) => {
  const target = tree.root.findAll(n => n.props.testID === testID && typeof n.props.onPress === 'function').at(0);
  if (!target) throw new Error(`no "${testID}"`);
  await act(async () => {
    await target.props.onPress();
  });
  await settle();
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
  await settle();
};

afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
});

describe('Chi tiết bài viết', () => {
  test('flat comments with time, replies right under their comment, hidden as one grey line', async () => {
    const { session } = makeApp({
      'GET /posts': () => ok(pageOf([post])),
      'GET /posts/p1': () => ok(post),
      'GET /posts/p1/comments': ({ query }) => ok(pageOf(query.get('parentId') === 'c1'
        ? [comment('r1', { parentId: 'c1', author: { id: 'u8', displayName: 'Hoa' } })]
        : [comment('c1', { replyCount: 1 }), comment('c2', { status: 'HIDDEN', content: '' })])),
    });
    await mount(session);
    await openTab('Community');
    await tap('Bình luận');
    const all = everything();
    expect(all).toContain('Chi tiết bài viết');
    expect(all).toMatch(/\d{2}:\d{2} · 01\/11\/2026/); // post time
    expect(all).toMatch(/\d{2}:\d{2} · 02\/11\/2026/); // comment time
    // Reply sits between its comment and the next one.
    const order = texts();
    const at = (text: string) => order.findIndex(t => t.includes(text));
    expect(at('Nội dung c1')).toBeLessThan(at('Nội dung r1'));
    expect(at('Nội dung r1')).toBeLessThan(at('Bình luận đã bị ẩn.'));
    // The hidden comment has no "…" or heart of its own: 2 visible comments → 2 of each.
    expect(byLabel('Tùy chọn bình luận')).toHaveLength(2);
    expect(byLabel('Thích bình luận')).toHaveLength(2);
    // No old big "Gửi bình luận" form button: one icon send button in the bottom box.
    expect(byLabel('Gửi bình luận')).toHaveLength(1);
    expect(byLabel('Thêm ảnh')).toHaveLength(1);
  });

  test('sends text from the bottom box and replies to the comment being answered', async () => {
    const { session, calls } = makeApp({
      'GET /posts': () => ok(pageOf([post])),
      'GET /posts/p1': () => ok(post),
      'GET /posts/p1/comments': () => ok(pageOf([comment('c1')])),
      'POST /posts/p1/comments': ({ body }) => ok(comment('new', body), 201),
    });
    await mount(session);
    await openTab('Community');
    await tap('Bình luận');
    const send = () => byLabel('Gửi bình luận').at(-1)!;
    expect(send().props.disabled).toBe(true);

    await type('Viết bình luận', '  Hay quá  ');
    expect(send().props.disabled).toBe(false);
    await tap('Gửi bình luận');
    expect(calls.find(c => c.method === 'POST' && c.path === '/posts/p1/comments')!.body).toEqual({ content: 'Hay quá' });

    await tap('Trả lời');
    expect(everything()).toContain('Đang trả lời');
    await type('Viết bình luận', 'Đồng ý');
    await tap('Gửi bình luận');
    expect(calls.filter(c => c.method === 'POST' && c.path === '/posts/p1/comments').at(-1)!.body)
      .toEqual({ content: 'Đồng ý', parentId: 'c1' });
    expect(everything()).not.toContain('Đang trả lời');
  });
});

describe('Tài liệu', () => {
  test('has the bell; tapping the card opens Chi tiết tài liệu and there is no "Chi tiết" button', async () => {
    const { session } = makeApp({
      'GET /documents': () => ok(pageOf([doc])),
      'GET /documents/d1': () => ok(doc),
      'GET /notifications': () => ok(pageOf([])),
    });
    await mount(session);
    await openTab('Documents');
    expect(texts()).not.toContain('Chi tiết');
    expect(byLabel('Thông báo').length).toBeGreaterThan(0);
    await tapId('document-card-d1');
    expect(everything()).toContain('Chi tiết tài liệu');
    expect(everything()).toContain('Tải xuống');
  });
});

describe('Thông báo', () => {
  const notification = {
    id: 'n1', type: 'POST_INTERACTION', title: 'Bình luận mới', body: 'Minh đã trả lời bình luận của bạn.',
    targetType: 'COMMENT', targetId: 'r1', postId: 'p1', parentId: 'c1', createdAt: '2026-11-02T08:30:00.000Z',
  };

  test('a comment notification opens the post on that comment; the mark link shares the time row', async () => {
    const { session, calls } = makeApp({
      'GET /posts': () => ok(pageOf([])),
      'GET /notifications': () => ok(pageOf([notification])),
      'PATCH /notifications/n1': () => ok({ ...notification, readAt: '2026-11-02T09:00:00.000Z' }),
      'GET /posts/p1': () => ok(post),
      'GET /posts/p1/comments': ({ query }) => ok(pageOf(query.get('parentId') === 'c1'
        ? [comment('r1', { parentId: 'c1' })]
        : [comment('c1', { replyCount: 1 })])),
    });
    await mount(session);
    await openTab('Community');
    await tap('Thông báo');
    expect(texts()).not.toContain('Xem');
    expect(everything()).toContain('Đánh dấu đã đọc');
    await tapId('notification-n1');
    expect(calls.some(c => c.method === 'PATCH' && c.path === '/notifications/n1' && c.body.read === true)).toBe(true);
    expect(everything()).toContain('Chi tiết bài viết');
    expect(tree.root.findAll(n => n.props.testID === 'comment-r1').length).toBeGreaterThan(0);
  });

  test('routes: COMMENT → post with focus; older notifications without postId stay put', () => {
    expect(routeFor(notification as never)).toEqual({ name: 'post-comments', postId: 'p1', focusCommentId: 'r1', focusParentId: 'c1' });
    expect(routeFor({ ...notification, postId: undefined } as never)).toBeUndefined();
    expect(routeFor({ ...notification, targetType: 'DOCUMENT', targetId: 'd1' } as never)).toEqual({ name: 'document-detail', documentId: 'd1' });
  });

  test('swipe left past 75% deletes; a short swipe springs back', async () => {
    const onDelete = jest.fn(async () => true);
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SwipeToDelete onDelete={onDelete}><Text>Thông báo A</Text></SwipeToDelete>,
      );
    });
    const root = tree.root.findAll(n => typeof n.props.onResponderRelease === 'function')[0];
    await act(async () => {
      root.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 80 } } });
    });
    const gesture = (dx: number) => {
      const touch = { pageX: 300 + dx, pageY: 10, locationX: 0, locationY: 0, timestamp: Date.now(), identifier: 0, target: 1, changedTouches: [], touches: [] };
      return { nativeEvent: { ...touch, changedTouches: [touch], touches: [touch] }, touchHistory: undefined };
    };
    const swipe = async (dx: number) => {
      const handlers = tree.root.findAll(n => typeof n.props.onResponderRelease === 'function')[0].props;
      // Drive the PanResponder through its responder handlers.
      const history = { numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: 1, touchBank: [] as any[] };
      const record = (x: number, active: boolean, t: number) => {
        const before = history.touchBank[0];
        history.touchBank[0] = {
          touchActive: active, startPageX: 300, startPageY: 10, startTimeStamp: 0,
          currentPageX: x, currentPageY: 10, currentTimeStamp: t,
          previousPageX: before ? before.currentPageX : x, previousPageY: 10, previousTimeStamp: before ? before.currentTimeStamp : t,
        };
        history.mostRecentTimeStamp = t;
        history.numberActiveTouches = active ? 1 : 0;
      };
      history.touchBank = [];
      record(300, true, 1);
      const event = (x: number) => ({ ...gesture(x - 300), touchHistory: history });
      await act(async () => {
        handlers.onResponderGrant(event(300));
        record(300 + dx, true, 2);
        handlers.onResponderMove(event(300 + dx));
        record(300 + dx, false, 3);
        handlers.onResponderRelease(event(300 + dx));
      });
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(() => resolve(), 700));
      });
    };
    await swipe(-120);
    expect(onDelete).not.toHaveBeenCalled();
    expect(texts()).toContain('Thông báo A');
    await swipe(-240);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(texts()).not.toContain('Thông báo A');
  });
});
