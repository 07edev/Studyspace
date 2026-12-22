import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { Role } from '../src/common/enums';
import { OutboxService } from '../src/modules/outbox/outbox.service';
import { startEnv, type TestEnv } from './helpers';

// TV3: a comment can carry one picture; comment notifications open the exact comment;
// the recipient can delete a notification (swipe-to-delete in the app).
let env: TestEnv;
let dir: string;
const http = () => request(env.app.getHttpServer());
type Method = 'get' | 'post' | 'patch' | 'delete';
const call = (method: Method, path: string, userId?: string, body?: object) => {
  const req = http()[method](`/api/v1${path}`);
  if (userId) req.set('Authorization', `Bearer ${env.token(userId)}`);
  return body ? req.send(body) : req;
};
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]);

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'studyspace-comment-media-'));
  env = await startEnv({ config: { files: { s3Region: 'us-east-1', s3ForcePathStyle: false, uploadUrlTtlSeconds: 600, accessUrlTtlSeconds: 300, dailyQuotaBytes: 100_000_000, clamAvPort: 3310, clamAvTimeoutMs: 1000, localDir: dir } } });
});
afterAll(async () => {
  await env.close();
  rmSync(dir, { recursive: true, force: true });
});

const uploadImage = async (userId: string) => {
  const init = await call('post', '/files/uploads', userId, {
    purpose: 'POST_IMAGE', fileName: 'c.jpg', contentType: 'image/jpeg', sizeBytes: JPEG.length,
  }).expect(201);
  await http().put(init.body.data.uploadUrl).set('Content-Type', 'image/jpeg').send(JPEG).expect(200);
  await call('post', `/files/uploads/${init.body.data.id}/complete`, userId).expect(200);
  return init.body.data.id as string;
};

describe('comment pictures', () => {
  it('accepts text, a picture, or both; refuses neither; the picture is public with the comment', async () => {
    const authorId = await env.createUser();
    const fanId = await env.createUser();
    const strangerId = await env.createUser();
    const post = await call('post', '/posts', authorId, {
      title: 'Bài có bình luận ảnh', content: 'Nội dung', category: 'Hỏi đáp', status: 'PUBLISHED',
    }).expect(201);
    const postId = post.body.data.id as string;

    await call('post', `/posts/${postId}/comments`, fanId, { content: '   ' }).expect(422);
    const imageId = await uploadImage(fanId);
    // Someone else's file cannot be attached.
    await call('post', `/posts/${postId}/comments`, strangerId, { imageFileId: imageId }).expect(409);

    const pictureOnly = await call('post', `/posts/${postId}/comments`, fanId, { imageFileId: imageId }).expect(201);
    expect(pictureOnly.body.data).toMatchObject({ content: '', imageFileId: imageId });
    const both = await call('post', `/posts/${postId}/comments`, fanId, {
      content: 'Kèm ảnh', imageFileId: await uploadImage(fanId),
    }).expect(201);
    expect(both.body.data.content).toBe('Kèm ảnh');

    // Anyone (even signed out) may load the picture of a public comment.
    await call('get', `/files/${imageId}/access`).expect(200);
    await call('get', `/files/${imageId}/access`, strangerId).expect(200);

    // A picture comment can have its (empty) text edited; a text-only comment cannot be emptied.
    await call('patch', `/comments/${pictureOnly.body.data.id}`, fanId, { content: 'Thêm chữ' }).expect(200);
    const textOnly = await call('post', `/posts/${postId}/comments`, fanId, { content: 'Chỉ chữ' }).expect(201);
    await call('patch', `/comments/${textOnly.body.data.id}`, fanId, { content: '' }).expect(422);

    // Once the comment is deleted the picture is no longer public.
    await call('delete', `/comments/${pictureOnly.body.data.id}`, fanId).expect(204);
    await call('get', `/files/${imageId}/access`).expect(403);
    await call('get', `/files/${imageId}/access`, fanId).expect(200); // the uploader still can
  });
});

describe('admin comment detail', () => {
  it('returns the picture id and lets COMMENTS.READ admins open it, even after hiding', async () => {
    const authorId = await env.createUser();
    const fanId = await env.createUser();
    const moderatorId = await env.createUser({
      role: Role.ADMIN,
      permissions: [{ module: 'COMMENTS', actions: ['READ', 'MODERATE'] }],
    });
    const otherAdminId = await env.createUser({
      role: Role.ADMIN,
      permissions: [{ module: 'POSTS', actions: ['READ'] }],
    });
    const post = await call('post', '/posts', authorId, {
      title: 'Bài kiểm duyệt ảnh', content: 'Nội dung', category: 'Hỏi đáp', status: 'PUBLISHED',
    }).expect(201);
    const imageId = await uploadImage(fanId);
    const created = await call('post', `/posts/${post.body.data.id}/comments`, fanId, { imageFileId: imageId }).expect(201);
    const commentId = created.body.data.id as string;

    const list = await call('get', `/admin/comments?postId=${post.body.data.id}`, moderatorId).expect(200);
    expect(list.body.data.items[0]).toMatchObject({ id: commentId, imageFileId: imageId });

    await call('patch', `/admin/comments/${commentId}/moderation`, moderatorId, {
      action: 'HIDE', reason: 'Ảnh không phù hợp với cộng đồng.', expectedVersion: 1,
    }).expect(200);
    const detail = await call('get', `/admin/comments/${commentId}`, moderatorId).expect(200);
    expect(detail.body.data).toMatchObject({ status: 'HIDDEN', imageFileId: imageId });

    await call('get', `/files/${imageId}/access`, moderatorId).expect(200);
    await call('get', `/files/${imageId}/access`).expect(403);
    await call('get', `/files/${imageId}/access`, otherAdminId).expect(403);
  });
});

describe('comment notifications and deletion', () => {
  it('points at the new comment with its post and thread, and can be deleted by its recipient only', async () => {
    const authorId = await env.createUser();
    const firstId = await env.createUser();
    const replierId = await env.createUser();
    const post = await call('post', '/posts', authorId, {
      title: 'Bài nhận thông báo', content: 'Nội dung', category: 'Hỏi đáp', status: 'PUBLISHED',
    }).expect(201);
    const postId = post.body.data.id as string;
    const root = await call('post', `/posts/${postId}/comments`, firstId, { content: 'Bình luận gốc' }).expect(201);
    const reply = await call('post', `/posts/${postId}/comments`, replierId, {
      content: 'Trả lời', parentId: root.body.data.id,
    }).expect(201);
    const outbox = env.app.get(OutboxService);
    await outbox.processBatch();
    await outbox.processBatch();

    const authorInbox = await call('get', '/notifications', authorId).expect(200);
    expect(authorInbox.body.data.items.map((n: { targetId: string }) => n.targetId))
      .toEqual(expect.arrayContaining([root.body.data.id, reply.body.data.id]));
    const firstInbox = await call('get', '/notifications', firstId).expect(200);
    expect(firstInbox.body.data.items[0]).toMatchObject({
      type: 'POST_INTERACTION',
      targetType: 'COMMENT',
      targetId: reply.body.data.id,
      postId,
      parentId: root.body.data.id,
    });

    const id = firstInbox.body.data.items[0].id as string;
    await call('delete', `/notifications/${id}`, authorId).expect(404);
    await call('delete', `/notifications/${id}`, firstId).expect(204);
    await call('delete', `/notifications/${id}`, firstId).expect(404);
    expect((await call('get', '/notifications', firstId).expect(200)).body.data.items).toHaveLength(0);
  });
});
