/**
 * U39 / tải xuống: the development file storage answers a path ("/api/v1/files/local/..."),
 * which Android cannot open on its own. The app must open it on the API host.
 * @format
 */

import React from 'react';
import { Linking } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import { API_BASE_URL } from '../src/shared/config';
import { Button } from '../src/shared/ui/Button';

const user = {
  id: 'u1', email: 'an@example.test', role: 'USER', status: 'ACTIVE', emailVerified: true,
  authProviders: ['PASSWORD'], profile: { displayName: 'An' }, createdAt: '2026-01-01T00:00:00.000Z',
};
const doc = {
  id: 'd1', title: 'Đề cương Giải tích', category: 'Đề cương', format: 'PDF', sizeBytes: 1000, visibility: 'PUBLIC',
  status: 'APPROVED', author: { id: 'a1', displayName: 'Lan' }, downloadsCount: 0, createdAt: '2026-11-01T00:00:00.000Z',
};
const access = (token: string) => ({ url: `/api/v1/files/local/${token}`, expiresAt: '2026-11-02T00:05:00.000Z', previewSupported: true });
const pageOf = (items: unknown[]) => ({ items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1, hasNext: false } });
const ok = (data: unknown) =>
  ({ status: 200, ok: true, json: async () => ({ success: true, data, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);
const notFound = () =>
  ({ status: 404, ok: false, json: async () => ({ success: false, error: { code: 'NOT_FOUND', message: 'x' }, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);

const routes: Record<string, () => Response> = {
  'POST /auth/token/refresh': () => ok({ accessToken: 'a2', tokenType: 'Bearer', expiresInSeconds: 900, refreshToken: 'r2' }),
  'GET /auth/me': () => ok(user),
  'GET /users/me': () => ok(user),
  'GET /documents': () => ok(pageOf([doc])),
  'GET /documents/d1': () => ok(doc),
  'GET /documents/d1/preview-access': () => ok(access('preview-token')),
  'POST /documents/d1/download-access': () => ok(access('download-token')),
};

let tree: ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const settle = () => act(async () => {
  await new Promise<void>(resolve => setTimeout(() => resolve(), 0));
});
const press = async (title: string) => {
  const target = tree.root.findAllByType(Button).filter(b => b.props.title === title).at(-1);
  if (!target) throw new Error(`no button "${title}"`);
  await act(async () => {
    await target.props.onPress();
  });
  await settle();
};

afterEach(async () => {
  await act(async () => tree.unmount());
});

test('download opens the file on the API host, not a bare path', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const fetcher = jest.fn(async (url: string, init: RequestInit) => {
    const parsed = new URL(url);
    return (routes[`${init.method ?? 'GET'} ${parsed.pathname}`] ?? notFound)();
  });
  const session = new SessionManager(
    createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
    createMemoryTokenStorage('refresh-1'),
  );
  await act(async () => {
    tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
  });
  const tab = tree.root.find(n => n.props.route?.name === 'Documents' && typeof n.props.onPress === 'function');
  await act(async () => {
    tab.props.onPress();
  });
  await settle();
  const card = tree.root.findAll(n => n.props.testID === 'document-card-d1' && typeof n.props.onPress === 'function')[0];
  await act(async () => {
    card.props.onPress();
  });
  await settle();
  await press('Tải xuống');

  const host = /^https?:\/\/[^/]+/.exec(API_BASE_URL)![0];
  expect(openURL.mock.calls.map(([url]) => url)).toEqual([
    `${host}/api/v1/files/local/download-token`,
  ]);
  openURL.mockRestore();
});
