import React from 'react';
import { Image } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import { createRealtimeClient, type RealtimeSocket } from '../src/shared/realtime/realtimeClient';

jest.setTimeout(30_000);

class FakeSocket implements RealtimeSocket {
  readyState = 0;
  onopen: RealtimeSocket['onopen'] = null;
  onmessage: RealtimeSocket['onmessage'] = null;
  onclose: RealtimeSocket['onclose'] = null;
  onerror: RealtimeSocket['onerror'] = null;
  sent: string[] = [];
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

describe('createRealtimeClient', () => {
  let sockets: FakeSocket[];
  let onChange: jest.Mock;
  let getToken: jest.Mock;
  let client: ReturnType<typeof createRealtimeClient>;
  const last = () => sockets[sockets.length - 1];

  beforeEach(() => {
    jest.useFakeTimers();
    sockets = [];
    onChange = jest.fn();
    getToken = jest.fn(async (renew: boolean) => (renew ? 'new' : 'old'));
    client = createRealtimeClient({
      createSocket: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      getToken,
      onChange,
    });
    client.start();
    last().open();
  });
  afterEach(() => {
    client.stop();
    jest.useRealTimers();
  });

  test('reports at once, then groups changes that keep coming', () => {
    last().receive({ type: 'changed', topics: ['places'] });
    jest.advanceTimersByTime(0);
    expect(onChange.mock.calls).toEqual([[['places']]]);
    last().receive({ type: 'changed', topics: ['posts'] });
    last().receive({ type: 'changed', topics: ['posts', 'reviews'] });
    jest.advanceTimersByTime(2000);
    expect(onChange).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    expect(onChange).toHaveBeenLastCalledWith(['posts', 'reviews']);
  });

  test('sends the token, and renews it once when refused', async () => {
    await jest.advanceTimersByTimeAsync(0);
    last().receive({ type: 'auth_failed' });
    await jest.advanceTimersByTimeAsync(0);
    last().receive({ type: 'auth_failed' });
    await jest.advanceTimersByTimeAsync(0);
    expect(last().sent.map(m => JSON.parse(m).token)).toEqual(['old', 'new']);
  });

  test('reconnects after a drop and says anything may have changed', () => {
    last().onclose?.({});
    jest.advanceTimersByTime(1500);
    expect(sockets).toHaveLength(2);
    last().open();
    jest.advanceTimersByTime(3000);
    expect(onChange).toHaveBeenLastCalledWith('all');
  });

  test('replaces a silent connection, and never reconnects after stop', () => {
    jest.advanceTimersByTime(62_000);
    expect(sockets).toHaveLength(2);
    client.stop();
    jest.advanceTimersByTime(120_000);
    expect(sockets).toHaveLength(2);
  });
});

describe('the app', () => {
  const reply = (data: unknown) =>
    ({ status: 200, ok: true, json: async () => ({ success: true, data, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);
  const refuse = (status: number, code: string) =>
    ({ status, ok: false, json: async () => ({ success: false, error: { code, message: 'x', details: [] }, requestId: 'r' }), headers: { get: () => null } } as unknown as Response);
  const page = { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0, hasNext: false } };
  const user = { id: 'u1', email: 'an@example.test', role: 'USER', status: 'ACTIVE', emailVerified: true, authProviders: ['PASSWORD'], profile: { displayName: 'An' }, createdAt: '2026-01-01T00:00:00.000Z' };

  test('shows a photo an admin adds, and ends the session of a suspended account', async () => {
    let images: unknown[] = [];
    let suspended = false;
    const fetcher = async (url: string) => {
      if (url.includes('/auth/token/refresh')) {
        return reply({ accessToken: 'a1', tokenType: 'Bearer', expiresInSeconds: 900, refreshToken: 'r2' });
      }
      if (url.includes('/auth/me') || url.includes('/users/me')) {
        return suspended ? refuse(403, 'ACCOUNT_SUSPENDED') : reply(user);
      }
      if (url.includes('/home')) {
        const place = { id: 'p1', name: 'Quán A', category: 'CAFE', address: { line1: 'Số 1' }, amenities: [], ratingAverage: 0, ratingCount: 0, images };
        return reply({ categories: [], nearby: [place], topRated: [], recentlyUpdated: [] });
      }
      return reply(page);
    };
    const session = new SessionManager(
      createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
      createMemoryTokenStorage('r1'),
    );
    const sockets: FakeSocket[] = [];
    const createSocket = () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    };
    const flush = (ms = 50) => act(async () => void (await new Promise<void>(r => setTimeout(r, ms))));
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} createSocket={createSocket} />);
    });
    await flush();
    const showsPhoto = () =>
      tree.root.findAllByType(Image).some(i => String(i.props.source?.uri ?? '').endsWith('/media/f1'));

    expect(sockets).toHaveLength(1); // one connection, opened once the session is known
    await act(async () => sockets[0].open());
    expect(JSON.parse(sockets[0].sent[0])).toEqual({ type: 'auth', token: 'a1' });
    expect(showsPhoto()).toBe(false);

    images = [{ fileId: 'f1', url: '/api/v1/places/media/f1', sortOrder: 0, isCover: true }];
    await act(async () => sockets[0].receive({ type: 'changed', topics: ['places'] }));
    await flush();
    expect(showsPhoto()).toBe(true);

    suspended = true;
    await act(async () => sockets[0].receive({ type: 'changed', topics: ['users'] }));
    await flush(3200);
    expect(session.getState()).toMatchObject({ status: 'guest', endedReason: 'suspended' });
    await act(async () => tree.unmount());
    expect(sockets.every(s => s.readyState === 3)).toBe(true);
  });
});
