import { Controller, Get, Inject, Param, Put, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiException } from '../../common/api-error';
import { Public } from '../../common/decorators/auth.decorators';
import { APP_CONFIG, type AppConfig } from '../../config/configuration';
import { LocalFileStorage } from './local-file-storage';

const MAX_BYTES = 21_000_000; // a little above the largest accepted file (20 MB)

// Development only: the target of LocalFileStorage's signed URLs. The signature in the URL is the
// authorization (it names the exact file, the operation and an expiry), so no login is needed,
// exactly like a presigned S3 URL. Registered only when LocalFileStorage is the active storage.
@ApiExcludeController()
@Controller('files/local')
export class LocalFilesController {
  constructor(
    private readonly storage: LocalFileStorage,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // The route does not exist in production, whatever the configuration.
  private devOnly() {
    if (this.config.nodeEnv === 'production') {
      throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy nội dung được yêu cầu.');
    }
  }

  @Public()
  @Put(':token')
  async upload(@Param('token') token: string, @Req() req: Request, @Res() res: Response) {
    this.devOnly();
    const grant = this.storage.verify(token, 'PUT');
    const declared = (req.headers['content-type'] ?? '').split(';')[0].trim();
    if (!grant.contentType || declared !== grant.contentType) {
      throw new ApiException(422, 'FILE_TYPE_UNSUPPORTED', 'Định dạng tệp không khớp với yêu cầu tải lên.');
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > MAX_BYTES) {
        throw new ApiException(413, 'FILE_TOO_LARGE', 'Tệp quá lớn.');
      }
      chunks.push(chunk as Buffer);
    }
    await this.storage.put(grant.key, grant.contentType, Buffer.concat(chunks));
    res.status(200).end();
  }

  @Public()
  @Get(':token')
  async download(@Param('token') token: string, @Res() res: Response) {
    this.devOnly();
    const grant = this.storage.verify(token, 'GET');
    const bytes = await this.storage.read(grant.key);
    res
      .status(200)
      .setHeader('Content-Type', await this.storage.contentTypeOf(grant.key))
      .setHeader('Cache-Control', 'private, max-age=60')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(bytes);
  }
}
