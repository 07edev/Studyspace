import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { startEnv, type TestEnv } from './helpers';

// The real development storage and scanner (no test doubles): upload to the signed URL, confirm,
// use as an avatar, read back through the access URL.
let env: TestEnv;
let dir: string;
const http = () => request(env.app.getHttpServer());
const as = (userId: string, req: request.Test) => req.set('Authorization', `Bearer ${env.token(userId)}`);

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(40, 1)]);

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'studyspace-uploads-'));
  process.env.FILE_LOCAL_DIR = dir;
  env = await startEnv({ config: { files: { s3Region: 'us-east-1', s3ForcePathStyle: false, uploadUrlTtlSeconds: 600, accessUrlTtlSeconds: 300, dailyQuotaBytes: 100_000_000, clamAvPort: 3310, clamAvTimeoutMs: 1000, localDir: dir } } });
});
afterAll(async () => {
  await env.close();
  delete process.env.FILE_LOCAL_DIR;
  rmSync(dir, { recursive: true, force: true });
});

const init = (userId: string, body: object) => as(userId, http().post('/api/v1/files/uploads')).send(body);
const avatarInit = (userId: string, bytes: Buffer) =>
  init(userId, { purpose: 'AVATAR', fileName: 'me.jpg', contentType: 'image/jpeg', sizeBytes: bytes.length });
const put = (url: string, bytes: Buffer, contentType: string) => http().put(url).set('Content-Type', contentType).send(bytes);

describe('local development storage', () => {
  it('uploads to the signed URL, becomes READY, works as an avatar and can be read back', async () => {
    const owner = await env.createUser();
    const started = await avatarInit(owner, JPEG).expect(201);
    const { id, uploadUrl } = started.body.data;
    expect(uploadUrl).toMatch(/^\/api\/v1\/files\/local\//); // relative: the app resolves it against its API address
    expect(JSON.stringify(started.body)).not.toContain(dir);

    await as(owner, http().post(`/api/v1/files/uploads/${id}/complete`)).expect(409); // nothing uploaded yet
    await put(uploadUrl, JPEG, 'image/jpeg').expect(200); // no login needed: the signed URL is the permission
    const done = await as(owner, http().post(`/api/v1/files/uploads/${id}/complete`)).expect(200);
    expect(done.body.data.status).toBe('READY');
    await as(owner, http().patch('/api/v1/users/me/profile')).send({ avatarFileId: id }).expect(200);

    const access = await as(owner, http().get(`/api/v1/files/${id}/access`)).expect(200);
    const back = await http().get(access.body.data.url).buffer(true).parse((res, cb) => {
      const parts: Buffer[] = [];
      res.on('data', c => parts.push(c));
      res.on('end', () => cb(null, Buffer.concat(parts)));
    });
    expect(back.status).toBe(200);
    expect(back.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(back.body as Buffer, JPEG)).toBe(0);
  });

  it('refuses a different content type, a tampered or wrong-purpose token, and an expired one', async () => {
    const owner = await env.createUser();
    const { uploadUrl } = (await avatarInit(owner, JPEG).expect(201)).body.data;
    await put(uploadUrl, JPEG, 'image/png').expect(422);
    const [body, mac] = uploadUrl.split('/').pop()!.split('.');
    await put(`/api/v1/files/local/${body}.${mac.slice(0, -2)}xx`, JPEG, 'image/jpeg').expect(403);
    await put(`/api/v1/files/local/${Buffer.from('{"key":"x","op":"PUT","exp":9999999999999,"contentType":"image/jpeg"}').toString('base64url')}.${mac}`, JPEG, 'image/jpeg').expect(403);
    // an upload link cannot be used to read
    await http().get(uploadUrl).expect(403);
    const expired = Buffer.from(JSON.stringify({ key: 'a/b', op: 'PUT', exp: Date.now() - 1000, contentType: 'image/jpeg' })).toString('base64url');
    await put(`/api/v1/files/local/${expired}.whatever`, JPEG, 'image/jpeg').expect(403);
  });

  it('rejects bytes that are not the declared type, and the EICAR test virus', async () => {
    const owner = await env.createUser();
    const wrong = (await avatarInit(owner, PDF).expect(201)).body.data; // says JPEG, sends a PDF
    await put(wrong.uploadUrl, PDF, 'image/jpeg').expect(200);
    const refused = await as(owner, http().post(`/api/v1/files/uploads/${wrong.id}/complete`)).expect(409);
    expect(refused.body.error.code).toBe('FILE_REJECTED');

    const eicar = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*')]);
    const virus = (await avatarInit(owner, eicar).expect(201)).body.data;
    await put(virus.uploadUrl, eicar, 'image/jpeg').expect(200);
    const infected = await as(owner, http().post(`/api/v1/files/uploads/${virus.id}/complete`)).expect(409);
    expect(infected.body.error.code).toBe('FILE_REJECTED');
    await as(owner, http().patch('/api/v1/users/me/profile')).send({ avatarFileId: virus.id }).expect(409); // never usable
  });

  it('keeps one person from reading or using another person\'s file', async () => {
    const owner = await env.createUser();
    const other = await env.createUser();
    const { id, uploadUrl } = (await avatarInit(owner, JPEG).expect(201)).body.data;
    await put(uploadUrl, JPEG, 'image/jpeg').expect(200);
    await as(owner, http().post(`/api/v1/files/uploads/${id}/complete`)).expect(200);
    await as(other, http().post(`/api/v1/files/uploads/${id}/complete`)).expect(404);
    await as(other, http().patch('/api/v1/users/me/profile')).send({ avatarFileId: id }).expect(409);
    await as(other, http().get(`/api/v1/files/${id}/access`)).expect(403);
  });

  it('writes only inside the upload folder', () => {
    const files = readdirSync(dir, { recursive: true }) as string[];
    expect(files.length).toBeGreaterThan(0);
    expect(files.every(f => !f.includes('..'))).toBe(true);
  });
});
