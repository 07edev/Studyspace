import request from 'supertest';
import { Role } from '../src/common/enums';
import { FileScanner, FileStorage } from '../src/modules/files/file-storage';
import type { FileHead } from '../src/modules/files/file.types';
import { OutboxService } from '../src/modules/outbox/outbox.service';
import { startEnv, type TestEnv } from './helpers';

// Stores bytes that match the declared type, so /complete reaches READY like a real upload.
class MemoryStorage extends FileStorage {
  readonly objects = new Map<string, { bytes: Buffer; contentType: string }>();
  isConfigured() {
    return true;
  }
  async createUploadUrl(input: { key: string; contentType: string }) {
    const bytes = input.contentType === 'application/pdf'
      ? Buffer.from('%PDF-1.7 test')
      : Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
    this.objects.set(input.key, { bytes, contentType: input.contentType });
    return `https://files.test/${encodeURIComponent(input.key)}`;
  }
  async head(key: string): Promise<FileHead> {
    const object = this.objects.get(key)!;
    return { sizeBytes: object.bytes.length, contentType: object.contentType };
  }
  async read(key: string) {
    return this.objects.get(key)!.bytes;
  }
  async createAccessUrl(key: string) {
    return `https://files.test/access/${encodeURIComponent(key)}`;
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}
class CleanScanner extends FileScanner {
  async scan() {
    return 'CLEAN' as const;
  }
}

let env: TestEnv;
const http = () => request(env.app.getHttpServer());
type Method = 'get' | 'post' | 'patch' | 'delete';
const call = (method: Method, path: string, userId?: string, body?: object) => {
  const req = http()[method](`/api/v1${path}`);
  if (userId) req.set('Authorization', `Bearer ${env.token(userId)}`);
  return body ? req.send(body) : req;
};

beforeAll(async () => {
  env = await startEnv({
    overrides: [
      { provide: FileStorage, useValue: new MemoryStorage() },
      { provide: FileScanner, useValue: new CleanScanner() },
    ],
  });
});
afterAll(async () => {
  await env.close();
});

const readyFile = async (userId: string, contentType = 'application/pdf') => {
  const size = contentType === 'application/pdf' ? 13 : 6;
  const init = await call('post', '/files/uploads', userId, {
    purpose: 'DOCUMENT',
    fileName: contentType === 'application/pdf' ? 'notes.pdf' : 'slides.pptx',
    contentType,
    sizeBytes: size,
  }).expect(201);
  await call('post', `/files/uploads/${init.body.data.id}/complete`, userId).expect(200);
  return init.body.data.id as string;
};

const documentBody = (fileId: string) => ({
  title: 'Đề cương Giải tích 1',
  description: 'Tóm tắt chương 1–3.',
  category: 'Đề cương',
  fileId,
  visibility: 'PUBLIC',
  shareRightsConfirmed: true,
});

describe('Documents (S3: upload → PENDING → review → access)', () => {
  it('keeps PENDING documents private, approves with version, then grants access', async () => {
    const authorId = await env.createUser();
    const otherId = await env.createUser();
    const adminId = await env.createUser({
      role: Role.ADMIN,
      permissions: [{ module: 'DOCUMENTS', actions: ['READ', 'MODERATE'] }],
    });

    const fileId = await readyFile(authorId);
    await call('post', '/documents', authorId, { ...documentBody(fileId), shareRightsConfirmed: false })
      .expect(422)
      .expect(res => expect(res.body.error.code).toBe('COPYRIGHT_CONFIRMATION_REQUIRED'));
    await call('post', '/documents', otherId, documentBody(fileId))
      .expect(409)
      .expect(res => expect(res.body.error.code).toBe('FILE_NOT_READY'));

    const created = await call('post', '/documents', authorId, documentBody(fileId)).expect(201);
    const documentId = created.body.data.id as string;
    expect(created.body.data).toMatchObject({
      status: 'PENDING',
      format: 'PDF',
      shareRightsConfirmed: true,
      author: { id: authorId },
      version: 1,
    });

    expect((await call('get', '/documents').expect(200)).body.data.items).toHaveLength(0);
    await call('get', `/documents/${documentId}`, otherId).expect(403);
    await call('get', `/documents/${documentId}/preview-access`, otherId).expect(403);
    await call('get', `/documents/${documentId}`, authorId).expect(200);
    const mine = await call('get', '/users/me/documents', authorId).expect(200);
    expect(mine.body.data.items[0]).toMatchObject({ id: documentId, status: 'PENDING' });

    // A41: admin preview while PENDING.
    await call('get', `/admin/documents/${documentId}/preview-access`, adminId).expect(200);
    // A44 is only valid for APPROVED documents.
    await call('patch', `/admin/documents/${documentId}/moderation`, adminId, {
      action: 'HIDE', reason: 'Not public yet, cannot hide.', expectedVersion: 1,
    }).expect(409).expect(res => expect(res.body.error.code).toBe('INVALID_STATE_TRANSITION'));
    // A43 requires a reason.
    await call('patch', `/admin/documents/${documentId}/moderation`, adminId, {
      action: 'REJECT', expectedVersion: 1,
    }).expect(422);
    // A42 with a stale version.
    await call('patch', `/admin/documents/${documentId}/moderation`, adminId, {
      action: 'APPROVE', expectedVersion: 7,
    }).expect(409).expect(res => expect(res.body.error.code).toBe('VERSION_CONFLICT'));
    const approved = await call('patch', `/admin/documents/${documentId}/moderation`, adminId, {
      action: 'APPROVE', expectedVersion: 1,
    }).expect(200);
    expect(approved.body.data).toMatchObject({ status: 'APPROVED', version: 2 });

    const list = await call('get', '/documents?format=PDF&q=Giải tích').expect(200);
    expect(list.body.data.items.map((d: { id: string }) => d.id)).toEqual([documentId]);
    const preview = await call('get', `/documents/${documentId}/preview-access`).expect(200);
    expect(preview.body.data).toMatchObject({ url: expect.any(String), previewSupported: true });
    const download = await call('post', `/documents/${documentId}/download-access`, otherId).expect(200);
    expect(download.body.data.expiresAt).toBeTruthy();
    expect((await call('get', `/documents/${documentId}`).expect(200)).body.data.downloadsCount).toBe(1);

    await env.app.get(OutboxService).processBatch();
    const inbox = await call('get', '/notifications', authorId).expect(200);
    expect(inbox.body.data.items[0]).toMatchObject({ type: 'DOCUMENT_RESULT', targetType: 'DOCUMENT', targetId: documentId });

    const hidden = await call('patch', `/admin/documents/${documentId}/moderation`, adminId, {
      action: 'HIDE', reason: 'Vi phạm bản quyền theo báo cáo.', expectedVersion: 2,
    }).expect(200);
    expect(hidden.body.data.status).toBe('HIDDEN');
    await call('post', `/documents/${documentId}/download-access`, otherId).expect(403);
  });

  it('answers PREVIEW_UNSUPPORTED for non-PDF files and filters the admin queue', async () => {
    const authorId = await env.createUser();
    const adminId = await env.createUser({
      role: Role.ADMIN,
      permissions: [{ module: 'DOCUMENTS', actions: ['READ'] }],
    });
    const fileId = await readyFile(authorId, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    const created = await call('post', '/documents', authorId, { ...documentBody(fileId), title: 'Slide ôn tập' }).expect(201);
    expect(created.body.data.format).toBe('PPTX');
    await call('get', `/documents/${created.body.data.id}/preview-access`, authorId)
      .expect(415)
      .expect(res => expect(res.body.error.code).toBe('PREVIEW_UNSUPPORTED'));
    const queue = await call('get', '/admin/documents?status=PENDING&format=PPTX&q=Slide', adminId).expect(200);
    expect(queue.body.data.items.map((d: { id: string }) => d.id)).toContain(created.body.data.id);
    // READ-only admins cannot moderate.
    await call('patch', `/admin/documents/${created.body.data.id}/moderation`, adminId, {
      action: 'APPROVE', expectedVersion: 1,
    }).expect(403);
  });

  it('allows owner to update and soft-delete a document, but rejects another user', async () => {
    const owner = await env.createUser();
    const other = await env.createUser();
    const fileId = await readyFile(owner);
    const created = await call('post', '/documents', owner, documentBody(fileId)).expect(201);
    const documentId = created.body.data.id as string;

    await call('patch', `/documents/${documentId}`, other, { title: 'Không phải của tôi' }).expect(403);
    const updated = await call('patch', `/documents/${documentId}`, owner, {
      title: 'Đề cương đã cập nhật',
      description: 'Đã chỉnh sửa.',
      visibility: 'PRIVATE',
    }).expect(200);
    expect(updated.body.data).toMatchObject({
      title: 'Đề cương đã cập nhật',
      description: 'Đã chỉnh sửa.',
      visibility: 'PRIVATE',
      status: 'PENDING',
      version: 2,
    });

    await call('delete', `/documents/${documentId}`, other).expect(403);
    await call('delete', `/documents/${documentId}`, owner).expect(204);
    await call('get', `/documents/${documentId}`, owner).expect(404);
  });
});
