/**
 * U32 / U43: the "Bị ẩn" chip in "Bài viết của tôi" and "Tài liệu của tôi".
 * @format
 */

import React from 'react';
import { Text } from 'react-native';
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
const me = { id: 'u1', displayName: 'An' };
const post = (id: string, status: string, title: string) => ({
  id, author: me, title, content: 'Nội dung', category: 'Hỏi đáp', subjectIds: [], tags: [], imageFileIds: [],
  documentIds: [], status, likesCount: 0, commentsCount: 0, version: 1, createdAt: '2026-11-01T00:00:00.000Z',
});
const doc = (id: string, status: string, title: string, rejectionReason?: string) => ({
  id, title, category: 'Đề cương', format: 'PDF', sizeBytes: 1000, visibility: 'PUBLIC', status, author: me,
  rejectionReason, createdAt: '2026-11-01T00:00:00.000Z',
});
const pageOf = (items: unknown[]) => ({ items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1, hasNext: false } });
const ok = (data: unknown) =>
  ({ status: 200, ok: true, json: async () => ({ success: true, data, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);
const notFound = () =>
  ({ status: 404, ok: false, json: async () => ({ success: false, error: { code: 'NOT_FOUND', message: 'x' }, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);

type Call = { method: string; path: string; query: URLSearchParams };

function makeApp() {
  const calls: Call[] = [];
  const posts = [post('p1', 'PUBLISHED', 'Bài đang đăng'), post('p2', 'HIDDEN', 'Bài vi phạm')];
  const docs = [doc('d1', 'APPROVED', 'Tài liệu ổn'), doc('d2', 'HIDDEN', 'Tài liệu vi phạm', 'Vi phạm bản quyền theo báo cáo.')];
  const fetcher = jest.fn(async (url: string, init: RequestInit) => {
    const parsed = new URL(url);
    const call = { method: init.method ?? 'GET', path: parsed.pathname, query: parsed.searchParams };
    calls.push(call);
    const status = parsed.searchParams.get('status');
    const byStatus = <T extends { status: string }>(rows: T[]) => (status ? rows.filter(row => row.status === status) : rows);
    switch (`${call.method} ${call.path}`) {
      case 'POST /auth/token/refresh':
        return ok({ accessToken: 'a2', tokenType: 'Bearer', expiresInSeconds: 900, refreshToken: 'r2' });
      case 'GET /auth/me':
      case 'GET /users/me':
        return ok(user);
      case 'GET /users/me/posts':
        return ok(pageOf(byStatus(posts)));
      case 'GET /users/me/documents':
        return ok(pageOf(byStatus(docs)));
      default:
        return notFound();
    }
  });
  const session = new SessionManager(
    createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
    createMemoryTokenStorage('refresh-1'),
  );
  return { session, calls };
}

let tree: ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const texts = () => tree.root.findAllByType(Text).map(t => [t.props.children].flat().join('')).join(' | ');
const settle = () => act(async () => {
  await new Promise<void>(resolve => setTimeout(() => resolve(), 0));
});
const pressLabel = async (label: string) => {
  const target = tree.root
    .findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')
    .at(-1);
  if (!target) throw new Error(`nothing labelled "${label}"`);
  await act(async () => {
    target.props.onPress();
  });
  await settle();
};
const openFromProfile = async (session: SessionManager, rowLabel: string) => {
  await act(async () => {
    tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
  });
  const tab = tree.root.find(n => n.props.route?.name === 'Profile' && typeof n.props.onPress === 'function');
  await act(async () => {
    tab.props.onPress();
  });
  await pressLabel(rowLabel);
  await settle();
};

afterEach(async () => {
  await act(async () => tree.unmount());
});

test('Bài viết của tôi: hidden posts only under "Bị ẩn", with no edit/delete', async () => {
  const { session, calls } = makeApp();
  await openFromProfile(session, 'Bài viết của tôi');
  expect(texts()).toContain('Bài đang đăng');
  expect(texts()).not.toContain('Bài vi phạm');

  await pressLabel('Bị ẩn');
  expect(calls.filter(c => c.path === '/users/me/posts').at(-1)!.query.get('status')).toBe('HIDDEN');
  expect(texts()).toContain('Bài vi phạm');
  expect(texts()).toContain('đã bị quản trị viên ẩn');
  const titles = tree.root.findAllByType(Button).map(b => b.props.title);
  expect(titles).not.toContain('Chỉnh sửa');
  expect(titles).not.toContain('Xóa');
});

test('Tài liệu của tôi: hidden documents only under "Bị ẩn", with the reason', async () => {
  const { session, calls } = makeApp();
  await openFromProfile(session, 'Tài liệu của tôi');
  expect(texts()).toContain('Tài liệu ổn');
  expect(texts()).not.toContain('Tài liệu vi phạm');

  await pressLabel('Bị ẩn');
  expect(calls.filter(c => c.path === '/users/me/documents').at(-1)!.query.get('status')).toBe('HIDDEN');
  expect(texts()).toContain('Tài liệu vi phạm');
  expect(texts()).toContain('Lý do: Vi phạm bản quyền theo báo cáo.');
  expect(tree.root.findAllByType(Button).map(b => b.props.title)).toContain('Xem lý do');
});
