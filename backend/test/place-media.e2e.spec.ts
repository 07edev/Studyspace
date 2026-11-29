import request from 'supertest';
import { Role } from '../src/common/enums';
import { PlaceCategory, PlaceOrigin, PlaceStatus } from '../src/modules/places/place.enums';
import { startEnv, type TestEnv } from './helpers';

// Minimal valid 1x1 PNG & minimal JPEG header bytes
const PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
const JPEG_BYTES = Buffer.from('ffd8ffe000104a46494600010101004800480000ffd9', 'hex');

let env: TestEnv;
let editorId: string;
let readerId: string;
const http = () => request(env.app.getHttpServer());

beforeAll(async () => {
  // No PlaceFileRef override: exercises the real PlaceMediaService end-to-end.
  env = await startEnv();
  editorId = await env.createUser({
    role: Role.ADMIN,
    permissions: [{ module: 'PLACES', actions: ['READ', 'CREATE', 'UPDATE'] }],
  });
  readerId = await env.createUser({
    role: Role.ADMIN,
    permissions: [{ module: 'PLACES', actions: ['READ'] }],
  });
});

afterAll(() => env.close());

describe('Place Media Upload & Public Serving E2E', () => {
  let pngFileId: string;
  let jpegFileId: string;
  let placeId: string;

  it('rejects upload without PLACES CREATE/UPDATE permission and rejects invalid image bytes', async () => {
    await http()
      .post('/api/v1/admin/places/images')
      .set('Authorization', `Bearer ${env.token(readerId)}`)
      .attach('file', PNG_BYTES, { filename: 'cafe.png', contentType: 'image/png' })
      .expect(403);

    const invalid = await http()
      .post('/api/v1/admin/places/images')
      .set('Authorization', `Bearer ${env.token(editorId)}`)
      .attach('file', Buffer.from('not-an-image'), { filename: 'fake.jpg', contentType: 'image/jpeg' })
      .expect(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('uploads real space photos, attaches them on create & edit, and serves them publicly', async () => {
    const up1 = await http()
      .post('/api/v1/admin/places/images')
      .set('Authorization', `Bearer ${env.token(editorId)}`)
      .field('alt', 'Góc bàn học cạnh cửa sổ')
      .attach('file', PNG_BYTES, { filename: 'window-seat.png', contentType: 'image/png' })
      .expect(201);
    pngFileId = up1.body.data.fileId;
    expect(pngFileId).toMatch(/^[a-f0-9]{24}$/);
    expect(up1.body.data.url).toBe(`/api/v1/places/media/${pngFileId}`);
    expect(up1.body.data.mimeType).toBe('image/png');

    const up2 = await http()
      .post('/api/v1/admin/places/images')
      .set('Authorization', `Bearer ${env.token(editorId)}`)
      .attach('file', JPEG_BYTES, { filename: 'bar-counter.jpg', contentType: 'image/jpeg' })
      .expect(201);
    jpegFileId = up2.body.data.fileId;
    expect(up2.body.data.mimeType).toBe('image/jpeg');

    // Create place attaching both uploaded images with jpeg as cover
    const created = await http()
      .post('/api/v1/admin/places')
      .set('Authorization', `Bearer ${env.token(editorId)}`)
      .send({
        name: 'Tiệm Cà Phê Ánh Sáng',
        category: PlaceCategory.CAFE,
        address: { line1: '88 Xuân Thủy', provinceCode: '01', countryCode: 'VN' },
        location: { lat: 21.0368, lng: 105.7826 },
        origin: PlaceOrigin.MANUAL,
        status: PlaceStatus.PUBLISHED,
        imageFileIds: [pngFileId, jpegFileId],
        coverFileId: jpegFileId,
      })
      .expect(201);

    placeId = created.body.data.id;
    expect(created.body.data.images).toEqual([
      {
        fileId: pngFileId,
        url: `/api/v1/places/media/${pngFileId}`,
        alt: 'Góc bàn học cạnh cửa sổ',
        sortOrder: 0,
        isCover: false,
      },
      {
        fileId: jpegFileId,
        url: `/api/v1/places/media/${jpegFileId}`,
        sortOrder: 1,
        isCover: true,
      },
    ]);

    // Public detail returns the uploaded image URLs
    const pub = await http().get(`/api/v1/places/${placeId}`).expect(200);
    expect(pub.body.data.images).toHaveLength(2);
    expect(pub.body.data.images[1].url).toBe(`/api/v1/places/media/${jpegFileId}`);
    expect(pub.body.data.images[1].isCover).toBe(true);

    // Public media route serves exact PNG bytes with cross-origin resource policy
    const served = await http()
      .get(`/api/v1/places/media/${pngFileId}`)
      .buffer(true)
      .expect(200);
    expect(served.headers['content-type']).toContain('image/png');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.compare(served.body as Buffer, PNG_BYTES)).toBe(0);

    // Editing coverFileId alone preserves image URLs and updates cover flag
    const patched = await http()
      .patch(`/api/v1/admin/places/${placeId}`)
      .set('Authorization', `Bearer ${env.token(editorId)}`)
      .send({ coverFileId: pngFileId, version: 1 })
      .expect(200);
    expect(patched.body.data.images[0].isCover).toBe(true);
    expect(patched.body.data.images[0].url).toBe(`/api/v1/places/media/${pngFileId}`);
    expect(patched.body.data.images[1].isCover).toBe(false);
    expect(patched.body.data.images[1].url).toBe(`/api/v1/places/media/${jpegFileId}`);
  });

  it('rejects unknown fileIds when creating or editing a place', async () => {
    const missingId = '65f000000000000000000999';
    const res = await http()
      .patch(`/api/v1/admin/places/${placeId}`)
      .set('Authorization', `Bearer ${env.token(editorId)}`)
      .send({ imageFileIds: [missingId], version: 2 })
      .expect(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
