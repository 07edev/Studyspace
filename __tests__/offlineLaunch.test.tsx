import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { PlaceCard } from '../src/features/places/components/PlaceCard';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import { Button } from '../src/shared/ui/Button';

jest.setTimeout(40_000);

const reply = (data: unknown) =>
  ({ status: 200, ok: true, json: async () => ({ success: true, data, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);
const page = { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0, hasNext: false } };
const user = { id: 'u1', email: 'an@example.test', role: 'USER', status: 'ACTIVE', emailVerified: true, authProviders: ['PASSWORD'], profile: { displayName: 'An' }, createdAt: '2026-01-01T00:00:00.000Z' };

test('opened while sign-in is unreachable: signs back in by itself and favourites return', async () => {
  let up = false;
  const refreshes: string[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    if (url.includes('/auth/token/refresh')) {
      if (!up) {
        throw new TypeError('Network request failed');
      }
      refreshes.push(JSON.parse(init.body as string).refreshToken);
      return reply({ accessToken: 'a1', tokenType: 'Bearer', expiresInSeconds: 900, refreshToken: 'r2' });
    }
    if (url.includes('/auth/me') || url.includes('/users/me')) {
      return reply(user);
    }
    if (url.includes('/home')) {
      const signedIn = !!(init.headers as Record<string, string>).Authorization;
      const place = { id: 'p1', name: 'Quán A', category: 'CAFE', address: { line1: 'Số 1' }, amenities: [], ratingAverage: 0, ratingCount: 0, images: [], ...(signedIn ? { isFavorite: true } : {}) };
      return reply({ categories: [], nearby: [place], topRated: [], recentlyUpdated: [] });
    }
    return reply(page);
  };
  const session = new SessionManager(
    createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
    createMemoryTokenStorage('r1'),
  );
  const flush = (ms = 50) => act(async () => void (await new Promise<void>(r => setTimeout(r, ms))));
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
  });
  await flush();
  await act(async () => {
    await tree.root.findAllByType(Button).find(b => b.props.title === 'Bắt đầu khám phá')!.props.onPress();
  });
  await flush();
  const favourite = () => !!tree.root.findAllByType(PlaceCard)[0]?.props.place.isFavorite;
  expect(session.getState()).toEqual({ status: 'guest', restorePending: true });
  expect(favourite()).toBe(false);

  up = true;
  await flush(5300);
  await flush();
  expect(session.getState().status).toBe('authenticated');
  expect(refreshes).toEqual(['r1']); // one use of the token: a second would look like theft
  expect(favourite()).toBe(true);
  await act(async () => tree.unmount());
});
