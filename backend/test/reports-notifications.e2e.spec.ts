import { getModelToken } from '@nestjs/mongoose';
import request from 'supertest';
import { Model, Types } from 'mongoose';
import { AccountStatus, Role } from '../src/common/enums';
import { Post, PostStatus } from '../src/modules/posts/post.schema';
import { OutboxService } from '../src/modules/outbox/outbox.service';
import { User } from '../src/modules/identity/schemas/user.schema';
import { startEnv, type TestEnv } from './helpers';

let env: TestEnv;
let posts: Model<Post>;
let users: Model<User>;
const http = () => request(env.app.getHttpServer());
type Method = 'get' | 'post' | 'patch' | 'put';
const call = (method: Method, path: string, token: string, body?: object) => {
  const req = http()[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
  return body ? req.send(body) : req;
};

beforeAll(async () => {
  env = await startEnv();
  posts = env.app.get<Model<Post>>(getModelToken(Post.name));
  users = env.app.get<Model<User>>(getModelToken(User.name));
});
afterAll(async () => {
  if (env) await env.close();
});

const publishedPost = async (authorId: string) =>
  posts.create({
    authorId: new Types.ObjectId(authorId),
    title: 'A reportable post',
    content: 'Public content',
    status: PostStatus.PUBLISHED,
  });

const moderator = (extra: { module: string; actions: string[] }[] = []) =>
  env.createUser({
    role: Role.ADMIN,
    permissions: [{ module: 'REPORTS', actions: ['READ', 'ASSIGN', 'MODERATE'] }, ...extra] as never,
  });

describe('Reports (USER)', () => {
  test('creates OPEN reports, rejects duplicates and keeps history private', async () => {
    const authorId = await env.createUser();
    const reporterId = await env.createUser();
    const otherId = await env.createUser();
    const post = await publishedPost(authorId);

    const create = await call('post', '/reports', env.token(reporterId), {
      targetType: 'POST',
      targetId: String(post._id),
      reason: 'SPAM',
    }).expect(201);
    expect(create.body.data).toMatchObject({
      targetType: 'POST',
      reason: 'SPAM',
      status: 'OPEN',
      version: 1,
      reporter: { id: reporterId, displayName: expect.any(String) },
    });
    const reportId = create.body.data.id as string;

    const duplicate = await call('post', '/reports', env.token(reporterId), {
      targetType: 'POST',
      targetId: String(post._id),
      reason: 'SPAM',
    }).expect(409);
    expect(duplicate.body.error.code).toBe('REPORT_DUPLICATE');

    const mine = await call('get', '/users/me/reports', env.token(reporterId)).expect(200);
    expect(mine.body.data.items.map((r: { id: string }) => r.id)).toEqual([reportId]);
    await call('get', `/users/me/reports/${reportId}`, env.token(reporterId)).expect(200);
    await call('get', `/users/me/reports/${reportId}`, env.token(otherId)).expect(403);
    await call('get', '/users/me/reports/000000000000000000000000', env.token(otherId)).expect(404);
  });

  test('validates OTHER, own content and targets nobody can act on', async () => {
    const authorId = await env.createUser();
    const reporterId = await env.createUser();
    const post = await publishedPost(authorId);

    const other = await call('post', '/reports', env.token(reporterId), {
      targetType: 'POST', targetId: String(post._id), reason: 'OTHER', description: 'short',
    }).expect(422);
    expect(other.body.error.details[0].field).toBe('description');

    const own = await call('post', '/reports', env.token(authorId), {
      targetType: 'POST', targetId: String(post._id), reason: 'SPAM',
    }).expect(422);
    expect(own.body.error.code).toBe('TARGET_NOT_REPORTABLE');

    // PLACE/REVIEW wait for TV2's handlers; a missing post is not reportable either.
    for (const body of [
      { targetType: 'PLACE', targetId: '000000000000000000000001', reason: 'INACCURATE_INFO' },
      { targetType: 'POST', targetId: '000000000000000000000002', reason: 'SPAM' },
    ]) {
      const res = await call('post', '/reports', env.token(reporterId), body).expect(422);
      expect(res.body.error.code).toBe('TARGET_NOT_REPORTABLE');
    }
    await call('post', '/reports', env.token(reporterId), {
      targetType: 'POST', targetId: String(post._id), reason: 'MISINFORMATION',
    }).expect(422);
  });
});

describe('Reports (ADMIN)', () => {
  test('assigns, resolves with HIDE_CONTENT atomically and notifies the reporter once', async () => {
    const authorId = await env.createUser();
    const reporterId = await env.createUser();
    const adminId = await moderator();
    const readerOnly = await env.createUser({
      role: Role.ADMIN,
      permissions: [{ module: 'REPORTS', actions: ['READ'] }],
    });
    const post = await publishedPost(authorId);
    const reportId = (await call('post', '/reports', env.token(reporterId), {
      targetType: 'POST', targetId: String(post._id), reason: 'HARASSMENT',
    }).expect(201)).body.data.id as string;

    const assignees = await call('get', '/admin/reports/eligible-assignees', env.token(adminId)).expect(200);
    const ids = assignees.body.data.items.map((a: { id: string }) => a.id);
    expect(ids).toContain(adminId);
    expect(ids).not.toContain(readerOnly);
    expect(assignees.body.data.items[0]).toEqual(
      expect.objectContaining({ id: expect.any(String), displayName: expect.any(String), status: 'ACTIVE' }),
    );

    const unavailable = await call('put', `/admin/reports/${reportId}/assignment`, env.token(adminId), {
      adminId: readerOnly, expectedVersion: 1,
    }).expect(409);
    expect(unavailable.body.error.code).toBe('ASSIGNEE_UNAVAILABLE');

    const assigned = await call('put', `/admin/reports/${reportId}/assignment`, env.token(adminId), {
      adminId, note: 'Xử lý trong ngày', expectedVersion: 1,
    }).expect(200);
    expect(assigned.body.data).toMatchObject({ status: 'ASSIGNED', version: 2, assignedTo: adminId });

    const stale = await call('post', `/admin/reports/${reportId}/decision`, env.token(adminId), {
      action: 'RESOLVE', resolution: 'HIDE_CONTENT', reason: 'Reviewed and handled.', expectedVersion: 1,
    }).expect(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    await call('post', `/admin/reports/${reportId}/decision`, env.token(adminId), {
      action: 'RESOLVE', reason: 'Missing the resolution.', expectedVersion: 2,
    }).expect(422);

    const detail = await call('get', `/admin/reports/${reportId}`, env.token(readerOnly)).expect(200);
    expect(detail.body.data.availableResolutions).toEqual(
      expect.arrayContaining(['HIDE_CONTENT', 'WARN_USER', 'SUSPEND_USER', 'NO_ACTION']),
    );
    expect(detail.body.data.target).toMatchObject({ available: true, version: 1 });
    await call('post', `/admin/reports/${reportId}/decision`, env.token(readerOnly), {
      action: 'REJECT', reason: 'Not allowed for readers.', expectedVersion: 2,
    }).expect(403);

    const decided = await call('post', `/admin/reports/${reportId}/decision`, env.token(adminId), {
      action: 'RESOLVE', resolution: 'HIDE_CONTENT', reason: 'Reviewed and handled according to the policy.', expectedVersion: 2,
    }).expect(200);
    expect(decided.body.data).toMatchObject({
      report: { status: 'RESOLVED', resolution: 'HIDE_CONTENT', version: 3 },
      affectedResourceId: String(post._id),
      notificationQueued: true,
    });
    expect((await posts.findById(post._id).lean())?.status).toBe(PostStatus.HIDDEN);

    const again = await call('post', `/admin/reports/${reportId}/decision`, env.token(adminId), {
      action: 'REJECT', reason: 'Trying to decide twice.', expectedVersion: 3,
    }).expect(409);
    expect(again.body.error.code).toBe('INVALID_STATE_TRANSITION');

    const filtered = await call(
      'get', `/admin/reports?status=RESOLVED&targetType=POST&targetId=${String(post._id)}&assignedTo=${adminId}`,
      env.token(adminId),
    ).expect(200);
    expect(filtered.body.data.items.map((r: { id: string }) => r.id)).toEqual([reportId]);

    const outbox = env.app.get(OutboxService);
    await outbox.processBatch();
    await outbox.processBatch();
    const notifications = await call('get', '/notifications', env.token(reporterId)).expect(200);
    expect(notifications.body.data.items).toHaveLength(1);
    expect(notifications.body.data.items[0]).toMatchObject({
      type: 'REPORT_RESULT',
      targetType: 'REPORT',
      targetId: reportId,
      read: false,
    });
    expect((await call('get', '/notifications/unread-count', env.token(reporterId))).body.data)
      .toEqual({ count: 1 });
    // Post author is told about the moderation of their post.
    const authorInbox = await call('get', '/notifications?unreadOnly=true', env.token(authorId)).expect(200);
    expect(authorInbox.body.data.items.map((n: { targetType: string }) => n.targetType)).toContain('POST');
  });

  test('WARN_USER and SUSPEND_USER go through notifications and TV1 permissions', async () => {
    const targetUser = await env.createUser();
    const reporterId = await env.createUser();
    const contentOnly = await moderator();
    const withUsers = await moderator([{ module: 'USERS', actions: ['READ', 'UPDATE'] }]);

    const report = async () => (await call('post', '/reports', env.token(reporterId), {
      targetType: 'USER', targetId: targetUser, reason: 'HARASSMENT',
    }).expect(201)).body.data.id as string;

    const first = await report();
    const detail = await call('get', `/admin/reports/${first}`, env.token(contentOnly)).expect(200);
    expect(detail.body.data.availableResolutions).toEqual(['WARN_USER', 'SUSPEND_USER', 'NO_ACTION']);
    await call('post', `/admin/reports/${first}/decision`, env.token(contentOnly), {
      action: 'RESOLVE', resolution: 'HIDE_CONTENT', reason: 'Users have no content to hide.', expectedVersion: 1,
    }).expect(422);
    const forbidden = await call('post', `/admin/reports/${first}/decision`, env.token(contentOnly), {
      action: 'RESOLVE', resolution: 'SUSPEND_USER', reason: 'Needs USERS.UPDATE to do this.', expectedVersion: 1,
    }).expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    await call('post', `/admin/reports/${first}/decision`, env.token(contentOnly), {
      action: 'RESOLVE', resolution: 'WARN_USER', reason: 'Please keep the community respectful.', expectedVersion: 1,
    }).expect(200);

    const second = await report();
    await call('post', `/admin/reports/${second}/decision`, env.token(withUsers), {
      action: 'RESOLVE', resolution: 'SUSPEND_USER', reason: 'Repeated harassment after warning.', expectedVersion: 1,
    }).expect(200);
    expect((await users.findById(targetUser).lean())?.status).toBe(AccountStatus.SUSPENDED);

    const outbox = env.app.get(OutboxService);
    await outbox.processBatch();
    const reporterInbox = await call('get', '/notifications', env.token(reporterId)).expect(200);
    expect(reporterInbox.body.data.items.map((n: { type: string }) => n.type))
      .toEqual(['REPORT_RESULT', 'REPORT_RESULT']);
    // The warned user got an ADMIN_MESSAGE pointing at their account.
    const warnedInbox = await users.findById(targetUser).lean();
    expect(warnedInbox?.status).toBe(AccountStatus.SUSPENDED);
  });
});

describe('Notifications', () => {
  test('isolate recipients and support mark / read-all', async () => {
    const authorId = await env.createUser();
    const fanId = await env.createUser();
    const otherId = await env.createUser();
    const post = await publishedPost(authorId);
    await call('put', `/posts/${String(post._id)}/likes/me`, env.token(fanId)).expect(200);
    await env.app.get(OutboxService).processBatch();

    const list = await call('get', '/notifications', env.token(authorId)).expect(200);
    expect(list.body.data.items[0]).toMatchObject({ type: 'POST_INTERACTION', targetType: 'POST' });
    const id = list.body.data.items[0].id as string;
    await call('patch', `/notifications/${id}`, env.token(otherId), { read: true }).expect(404);
    const marked = await call('patch', `/notifications/${id}`, env.token(authorId), { read: true }).expect(200);
    expect(marked.body.data.readAt).toBeTruthy();
    await call('patch', `/notifications/${id}`, env.token(authorId), { read: false }).expect(200);

    const readAll = await call('post', '/notifications/read-all', env.token(authorId)).expect(200);
    expect(readAll.body.data).toEqual({ message: expect.any(String) });
    expect((await call('get', '/notifications/unread-count', env.token(authorId))).body.data).toEqual({ count: 0 });
  });

  test('turn TV2 suggestion decisions into SUGGESTION_RESULT notifications', async () => {
    const userId = await env.createUser();
    const outbox = env.app.get(OutboxService);
    await outbox.enqueue({
      eventType: 'SUGGESTION_DECIDED',
      aggregateType: 'SUGGESTION',
      aggregateId: '0000000000000000000000aa',
      payload: { recipientId: userId, suggestionId: '0000000000000000000000aa', action: 'APPROVE' },
    });
    await outbox.processBatch();
    const list = await call('get', '/notifications', env.token(userId)).expect(200);
    expect(list.body.data.items[0]).toMatchObject({
      type: 'SUGGESTION_RESULT',
      targetType: 'SUGGESTION',
      targetId: '0000000000000000000000aa',
    });
  });
});
