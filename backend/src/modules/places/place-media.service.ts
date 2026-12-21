import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { isValidObjectId, type Model, Types } from 'mongoose';
import { ApiException } from '../../common/api-error';
import type { IdentityContext } from '../../common/identity';
import { APP_CONFIG, type AppConfig } from '../../config/configuration';
import {
  PlaceFileRef,
  type PlaceFileMetadata,
  type PlaceFilePurpose,
} from './ports/place-file.port';
import { PlaceFileEntity } from './schemas/place-file.schema';

export const MAX_PLACE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;

export type UploadedBinaryFile = {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer?: Buffer;
};

export type UploadedPlaceImageDto = {
  fileId: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  originalName?: string;
  alt?: string;
};

function detectImageType(buf: Buffer): { mimeType: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

function cleanText(raw: string | undefined, maxLen: number): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\r\n\0]/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

@Injectable()
export class PlaceMediaService extends PlaceFileRef {
  private readonly uploadDir: string;

  constructor(
    @InjectModel(PlaceFileEntity.name) private readonly files: Model<PlaceFileEntity>,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    super();
    this.uploadDir = process.env.PLACE_UPLOAD_DIR?.trim()
      ? path.resolve(process.env.PLACE_UPLOAD_DIR.trim())
      : config.nodeEnv === 'test'
        ? path.join(os.tmpdir(), 'studyspace-test-place-uploads')
        : path.resolve(process.cwd(), 'uploads', 'places');
  }

  async saveUploadedImage(
    actor: IdentityContext,
    file: UploadedBinaryFile | undefined,
    purpose: PlaceFilePurpose = 'PLACE_IMAGE',
    alt?: string,
  ): Promise<UploadedPlaceImageDto> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new ApiException(422, 'VALIDATION_ERROR', 'Vui lòng chọn tệp ảnh hợp lệ để tải lên.', [
        { field: 'file', rule: 'required', message: 'Chưa có tệp ảnh nào được gửi lên.' },
      ]);
    }
    if (file.buffer.length > MAX_PLACE_IMAGE_BYTES) {
      throw new ApiException(422, 'VALIDATION_ERROR', 'Ảnh vượt quá dung lượng tối đa 5 MB.', [
        { field: 'file', rule: 'maxSize', message: 'Dung lượng ảnh tối đa là 5 MB.' },
      ]);
    }

    const detected = detectImageType(file.buffer);
    if (!detected) {
      throw new ApiException(
        422,
        'VALIDATION_ERROR',
        'Chỉ hỗ trợ tệp ảnh JPG, PNG hoặc WebP hợp lệ.',
        [{ field: 'file', rule: 'mimeType', message: 'Định dạng ảnh không được hỗ trợ.' }],
      );
    }

    const id = new Types.ObjectId();
    const fileId = String(id);
    const storageKey = `${fileId}.${detected.ext}`;
    const url = `/api/v1/places/media/${fileId}`;
    const originalName = cleanText(file.originalname, 200);
    const cleanedAlt = cleanText(alt, 200);

    await fs.mkdir(this.uploadDir, { recursive: true });
    const targetPath = path.join(this.uploadDir, storageKey);
    await fs.writeFile(targetPath, file.buffer);

    try {
      await this.files.create({
        _id: id,
        ownerId: new Types.ObjectId(actor.userId),
        purpose,
        mimeType: detected.mimeType,
        ext: detected.ext,
        sizeBytes: file.buffer.length,
        originalName,
        alt: cleanedAlt,
        storageKey,
        url,
      });
    } catch (err) {
      await fs.unlink(targetPath).catch(() => undefined);
      throw err;
    }

    return {
      fileId,
      url,
      mimeType: detected.mimeType,
      sizeBytes: file.buffer.length,
      ...(originalName ? { originalName } : {}),
      ...(cleanedAlt ? { alt: cleanedAlt } : {}),
    };
  }

  async assertReady(
    fileIds: string[],
    ownerId: string,
    purpose: PlaceFilePurpose,
  ): Promise<void> {
    if (!fileIds || fileIds.length === 0) {
      return;
    }
    const uniqueIds = Array.from(new Set(fileIds));
    for (const id of uniqueIds) {
      if (!OBJECT_ID.test(id)) {
        throw new ApiException(422, 'VALIDATION_ERROR', 'Mã tệp không hợp lệ.');
      }
    }

    const docs = await this.files
      .find({ _id: { $in: uniqueIds.map(id => new Types.ObjectId(id)) } })
      .lean();
    const byId = new Map(docs.map(doc => [String(doc._id), doc]));

    for (const id of uniqueIds) {
      const doc = byId.get(id);
      if (!doc) {
        throw new ApiException(
          422,
          'VALIDATION_ERROR',
          'Một hoặc nhiều tệp ảnh không tồn tại hoặc chưa được tải lên.',
        );
      }
      if (doc.purpose !== purpose) {
        throw new ApiException(
          422,
          'VALIDATION_ERROR',
          'Tệp ảnh không đúng mục đích sử dụng.',
        );
      }
      // For user-scoped uploads (review photos, suggestion evidence), enforce owner ownership.
      // For PLACE_IMAGE, any authorized admin may attach, reorder, or retain photos on a place.
      if (purpose !== 'PLACE_IMAGE' && String(doc.ownerId) !== ownerId) {
        throw new ApiException(403, 'FORBIDDEN', 'Bạn không có quyền sử dụng tệp ảnh này.');
      }
    }
  }

  async resolveMetadata(fileIds: string[]): Promise<Map<string, PlaceFileMetadata>> {
    const valid = Array.from(new Set((fileIds ?? []).filter(id => OBJECT_ID.test(id))));
    const result = new Map<string, PlaceFileMetadata>();
    if (valid.length === 0) {
      return result;
    }
    const docs = await this.files
      .find({ _id: { $in: valid.map(id => new Types.ObjectId(id)) } })
      .select({ url: 1, alt: 1 })
      .lean();
    for (const doc of docs) {
      result.set(String(doc._id), {
        url: doc.url,
        ...(doc.alt ? { alt: doc.alt } : {}),
      });
    }
    return result;
  }

  async getFileForServing(fileId: string): Promise<{
    absolutePath: string;
    mimeType: string;
    sizeBytes: number;
  }> {
    if (!isValidObjectId(fileId)) {
      throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy tệp ảnh.');
    }
    const doc = await this.files.findById(fileId).lean();
    if (!doc) {
      throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy tệp ảnh.');
    }
    const safeKey = path.basename(doc.storageKey);
    const absolutePath = path.join(this.uploadDir, safeKey);
    try {
      const stat = await fs.stat(absolutePath);
      if (!stat.isFile()) {
        throw new Error('not-file');
      }
    } catch {
      throw new ApiException(404, 'NOT_FOUND', 'Tệp ảnh không còn tồn tại trên máy chủ.');
    }
    return {
      absolutePath,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
    };
  }
}
