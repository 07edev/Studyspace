import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { join } from 'path';
import { Public } from '../../common/decorators/auth.decorators';
import { MAIL_BANNER_FILES } from './mail-templates';

/** backend/assets/mail, tính từ src/modules/auth (ts-node) hay dist/modules/auth (build): cùng độ sâu. */
const ASSET_DIR = join(__dirname, '..', '..', '..', 'assets', 'mail');
const ALLOWED = new Set(Object.values(MAIL_BANNER_FILES));

/** Ảnh công khai cho email (ảnh động đầu mail). Chỉ trả các file trong danh sách, không duyệt thư mục tuỳ ý. */
@ApiExcludeController()
@Controller('mail-assets')
export class MailAssetsController {
  @Public()
  @Get(':file')
  serve(@Param('file') file: string, @Res() res: Response) {
    if (!ALLOWED.has(file)) {
      throw new NotFoundException();
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    // Helmet mặc định chặn nhúng khác nguồn; webmail (Outlook web...) tải ảnh trực tiếp từ trình duyệt.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(join(ASSET_DIR, file));
  }
}
