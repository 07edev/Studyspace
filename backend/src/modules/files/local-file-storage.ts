import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ApiException } from '../../common/api-error';
import { APP_CONFIG, type AppConfig } from '../../config/configuration';
import { FileScanner, FileStorage } from './file-storage';
import type { FileHead } from './file.types';

type Operation = 'PUT' | 'GET';
type Grant = { key: string; op: Operation; exp: number; contentType?: string };

export const LOCAL_FILE_ROUTE = '/api/v1/files/local';

/**
 * Development-only storage on the local disk, used when no S3 bucket is configured and
 * NODE_ENV is not production. It behaves like presigned S3 URLs: the app uploads straight to
 * a short-lived signed URL, and later reads through another one. Never selected in production.
 *
 * URLs are RELATIVE (the phone/emulator reaches the backend at a different address than the
 * machine itself); the app resolves them against its API address.
 */
@Injectable()
export class LocalFileStorage extends FileStorage {
  private readonly root: string;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
    this.root = resolve(config.files?.localDir ?? join(process.cwd(), '.uploads'));
  }

  isConfigured() {
    return true;
  }

  // ---- signed grants (HMAC with the JWT secret; no extra secret to manage in dev) ----
  private sign(grant: Grant): string {
    const body = Buffer.from(JSON.stringify(grant)).toString('base64url');
    const mac = createHmac('sha256', this.config.jwtAccessSecret).update(body).digest('base64url');
    return `${body}.${mac}`;
  }

  /** Throws 403 unless the token is genuine, unexpired and meant for `op`. */
  verify(token: string, op: Operation): Grant {
    const [body, mac] = token.split('.');
    const expected = body
      ? createHmac('sha256', this.config.jwtAccessSecret).update(body).digest('base64url')
      : '';
    const ok = !!mac && mac.length === expected.length && timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
    let grant: Grant | undefined;
    if (ok) {
      try {
        grant = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Grant;
      } catch {
        grant = undefined;
      }
    }
    if (!grant || grant.op !== op || grant.exp < Date.now()) {
      throw new ApiException(403, 'FORBIDDEN', 'Liên kết tệp không hợp lệ hoặc đã hết hạn.');
    }
    return grant;
  }

  // ---- paths: every key stays inside the upload folder ----
  private pathOf(key: string): string {
    const full = resolve(this.root, key);
    if (full !== this.root && !full.startsWith(this.root + sep)) {
      throw new ApiException(400, 'VALIDATION_ERROR', 'Khóa tệp không hợp lệ.');
    }
    return full;
  }

  async createUploadUrl(input: { key: string; contentType: string; expiresInSeconds: number }) {
    const token = this.sign({ key: input.key, op: 'PUT', exp: Date.now() + input.expiresInSeconds * 1000, contentType: input.contentType });
    return `${LOCAL_FILE_ROUTE}/${token}`;
  }

  async createAccessUrl(key: string, expiresInSeconds: number) {
    return `${LOCAL_FILE_ROUTE}/${this.sign({ key, op: 'GET', exp: Date.now() + expiresInSeconds * 1000 })}`;
  }

  /** Used by the local upload route: stores the bytes and remembers the declared content type. */
  async put(key: string, contentType: string, bytes: Buffer) {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    await writeFile(`${path}.type`, contentType);
  }

  async head(key: string): Promise<FileHead> {
    const path = this.pathOf(key);
    try {
      const [info, type] = await Promise.all([stat(path), readFile(`${path}.type`, 'utf8')]);
      return { sizeBytes: info.size, contentType: type };
    } catch {
      throw new ApiException(409, 'FILE_NOT_UPLOADED', 'Tệp chưa được tải lên storage.');
    }
  }

  async read(key: string) {
    try {
      return await readFile(this.pathOf(key));
    } catch {
      throw new ApiException(503, 'FILE_STORAGE_READ_FAILED', 'Không thể đọc nội dung tệp để kiểm tra.');
    }
  }

  async contentTypeOf(key: string): Promise<string> {
    try {
      return await readFile(`${this.pathOf(key)}.type`, 'utf8');
    } catch {
      return 'application/octet-stream';
    }
  }

  async delete(key: string) {
    const path = this.pathOf(key);
    await Promise.all([rm(path, { force: true }), rm(`${path}.type`, { force: true })]);
  }
}

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/**
 * Development-only stand-in for ClamAV: lets everything through except the standard EICAR test
 * string, so the "infected file" path can still be tried. NOT a virus scanner; never used in production.
 */
@Injectable()
export class DevFileScanner extends FileScanner {
  private readonly logger = new Logger('Files');
  private warned = false;

  async scan(bytes: Buffer): Promise<'CLEAN' | 'INFECTED'> {
    if (!this.warned) {
      this.warned = true;
      this.logger.warn('No ClamAV configured: uploads are NOT scanned (development only).');
    }
    return bytes.includes(EICAR) ? 'INFECTED' : 'CLEAN';
  }
}
