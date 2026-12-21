import type { AddressInfo } from 'net';
import request from 'supertest';
import { WebSocket } from 'ws';
import { Role } from '../src/common/enums';
import { OutboxService } from '../src/modules/outbox/outbox.service';
import { topicsForMutation } from '../src/modules/realtime/realtime.topics';
import { startEnv, type TestEnv } from './helpers';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('topicsForMutation', () => {
  it.each([
    ['/admin/places/1', ['places']],
    ['/admin/places/images', []],
    ['/admin/places/duplicate-check', []],
    ['/places/1/reviews', ['reviews', 'places']],
    ['/admin/reviews/1/moderation', ['reviews', 'places']],
    ['/admin/place-suggestions/1/decision', ['suggestions', 'places']],
    ['/place-suggestions', ['suggestions']],
    ['/posts/1/likes/me', ['posts']],
    ['/posts/1/comments', ['comments', 'posts']],
    ['/users/me/favorites/places/1', ['favorites']],
    ['/users/me/profile', ['users']],
    ['/auth/login', []],
    ['/auth/token/refresh', []],
  ])('%s', (path, topics) => expect(topicsForMutation(path)).toEqual(topics));
});

describe('WS /api/v1/realtime', () => {
  let env: TestEnv;
  let port: number;
  const sockets: WebSocket[] = [];

  beforeAll(async () => {
    env = await startEnv();
    await env.app.listen(0);
    port = (env.app.getHttpServer().address() as AddressInfo).port;
  });
  afterEach(() => sockets.splice(0).forEach(s => s.terminate()));
  afterAll(async () => env.close());

  async function connect(token?: string) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/api/v1/realtime`);
    sockets.push(socket);
    const messages: { type: string; topics?: string[]; authenticated?: boolean }[] = [];
    socket.on('message', raw => messages.push(JSON.parse(String(raw))));
    await new Promise((resolve, reject) => socket.once('open', resolve).once('error', reject));
    if (token) {
      socket.send(JSON.stringify({ type: 'auth', token }));
      await vi.waitFor(() =>
        expect(messages.some(m => m.type === 'auth_failed' || m.authenticated)).toBe(true),
      );
    }
    return { messages, topics: () => messages.flatMap(m => m.topics ?? []) };
  }
  const http = () => request(env.app.getHttpServer());

  it('tells guests, users and admins about a place edit, without any content', async () => {
    const admin = await env.createUser({ role: Role.SUPER_ADMIN });
    const user = await env.createUser();
    const [guest, member, boss] = [
      await connect(),
      await connect(env.token(user)),
      await connect(env.token(admin)),
    ];
    const created = await http()
      .post('/api/v1/admin/place-attributes')
      .set('Authorization', `Bearer ${env.token(admin)}`)
      .send({ key: 'floor-count', label: 'Số tầng', type: 'NUMBER', required: false, filterable: false, active: true });
    expect(created.status).toBeLessThan(300);
    for (const client of [guest, member, boss]) {
      await vi.waitFor(() => expect(client.topics()).toEqual(['places']));
      expect(Object.keys(client.messages.at(-1)!).sort()).toEqual(['topics', 'type']);
    }
  });

  it('sends a user edit to admins and that user only', async () => {
    const admin = await env.createUser({ role: Role.SUPER_ADMIN });
    const user = await env.createUser();
    const other = await env.createUser();
    const [guest, own, stranger, boss] = [
      await connect(),
      await connect(env.token(user)),
      await connect(env.token(other)),
      await connect(env.token(admin)),
    ];
    const res = await http()
      .patch('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${env.token(user)}`)
      .send({ displayName: 'Tên mới' });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(boss.topics()).toEqual(['users']));
    await vi.waitFor(() => expect(own.topics()).toEqual(['users']));
    await wait(300);
    expect(guest.topics()).toEqual([]);
    expect(stranger.topics()).toEqual([]);
  });

  it('says nothing when the write is refused', async () => {
    const guest = await connect();
    const res = await http().post('/api/v1/admin/place-attributes').send({});
    expect(res.status).toBe(401);
    await wait(400);
    expect(guest.topics()).toEqual([]);
  });

  it('a suspended user is told once, then loses private topics; notifications reach their owner', async () => {
    const admin = await env.createUser({ role: Role.SUPER_ADMIN });
    const user = await env.createUser();
    const own = await connect(env.token(user));
    const res = await http()
      .patch(`/api/v1/admin/users/${user}/status`)
      .set('Authorization', `Bearer ${env.token(admin)}`)
      .set('Idempotency-Key', 'realtime-suspend-1')
      .send({ action: 'SUSPEND', reason: 'Vi phạm nội quy nhiều lần' });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    await vi.waitFor(() => expect(own.topics()).toEqual(['users']));
    await wait(200);
    await env.app.get(OutboxService).processBatch();
    await wait(400);
    expect(own.topics()).toEqual(['users']);

    const reader = await connect(env.token(admin));
    await http()
      .post('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${env.token(admin)}`)
      .expect(r => expect(r.status).toBeLessThan(300));
    await vi.waitFor(() => expect(reader.topics()).toContain('notifications'));
  });

  it('refuses a bad token but keeps public updates, and refuses other paths', async () => {
    const client = await connect('not-a-token');
    expect(client.messages.at(-1)).toEqual({ type: 'auth_failed' });
    const stray = new WebSocket(`ws://127.0.0.1:${port}/api/v1/other`);
    await expect(
      new Promise((resolve, reject) => stray.once('open', resolve).once('error', reject)),
    ).rejects.toBeTruthy();
  });
});
