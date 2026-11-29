import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiException } from '../../common/api-error';
import { CurrentUser, Public } from '../../common/decorators/auth.decorators';
import { Role } from '../../common/enums';
import type { IdentityContext } from '../../common/identity';
import {
  MAX_PLACE_IMAGE_BYTES,
  PlaceMediaService,
  type UploadedBinaryFile,
} from './place-media.service';
import type { PlaceFilePurpose } from './ports/place-file.port';

const ALLOWED_PURPOSES = new Set<PlaceFilePurpose>(['PLACE_IMAGE', 'REVIEW_IMAGE', 'EVIDENCE']);

@ApiTags('PlaceMedia')
@Controller()
export class PlaceMediaController {
  constructor(private readonly media: PlaceMediaService) {}

  @Post('admin/places/images')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PLACE_IMAGE_BYTES },
    }),
  )
  uploadAdminPlaceImage(
    @CurrentUser() actor: IdentityContext,
    @UploadedFile() file: UploadedBinaryFile | undefined,
    @Body('alt') alt?: string,
  ) {
    const allowed =
      actor.role === Role.SUPER_ADMIN ||
      (actor.role === Role.ADMIN &&
        actor.permissions.some(
          p => p.module === 'PLACES' && (p.actions.includes('CREATE') || p.actions.includes('UPDATE')),
        ));
    if (!allowed) {
      throw new ApiException(403, 'FORBIDDEN', 'Bạn không có quyền tải ảnh cho địa điểm.');
    }
    return this.media.saveUploadedImage(actor, file, 'PLACE_IMAGE', alt);
  }

  @Post('places/images')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PLACE_IMAGE_BYTES },
    }),
  )
  uploadUserPlaceImage(
    @CurrentUser() actor: IdentityContext,
    @UploadedFile() file: UploadedBinaryFile | undefined,
    @Body('purpose') purpose?: string,
    @Body('alt') alt?: string,
  ) {
    const resolvedPurpose: PlaceFilePurpose =
      purpose && ALLOWED_PURPOSES.has(purpose as PlaceFilePurpose)
        ? (purpose as PlaceFilePurpose)
        : 'PLACE_IMAGE';
    return this.media.saveUploadedImage(actor, file, resolvedPurpose, alt);
  }

  @Public()
  @Get('places/media/:fileId')
  async servePlaceMedia(
    @Param('fileId') fileId: string,
    @Res() res: Response,
  ) {
    const file = await this.media.getFileForServing(fileId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(file.absolutePath);
  }
}
