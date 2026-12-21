import { Body, Controller, Delete, HttpCode, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, OptionalAuth } from '../../common/decorators/auth.decorators';
import type { IdentityContext } from '../../common/identity';
import { DocumentPatchDto, DocumentWriteDto, DocumentsQuery } from './dto/documents.dto';
import { DocumentsService } from './documents.service';

@ApiTags('Documents')
@ApiBearerAuth()
@Controller()
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @OptionalAuth()
  @Get('documents')
  list(@Query() query: DocumentsQuery) {
    return this.documents.listPublic(query);
  }

  @OptionalAuth()
  @Get('documents/:documentId')
  detail(@Param('documentId') documentId: string, @CurrentUser() actor?: IdentityContext) {
    return this.documents.detail(documentId, actor);
  }

  @Post('documents')
  create(@CurrentUser() actor: IdentityContext, @Body() dto: DocumentWriteDto) {
    return this.documents.create(actor.userId, dto);
  }

  @Patch('documents/:documentId')
  update(
    @Param('documentId') documentId: string,
    @CurrentUser() actor: IdentityContext,
    @Body() dto: DocumentPatchDto,
  ) {
    return this.documents.update(actor.userId, documentId, dto);
  }

  @HttpCode(204)
  @Delete('documents/:documentId')
  async remove(@Param('documentId') documentId: string, @CurrentUser() actor: IdentityContext) {
    await this.documents.remove(actor.userId, documentId);
  }

  @Get('users/me/documents')
  mine(@CurrentUser() actor: IdentityContext, @Query() query: DocumentsQuery) {
    return this.documents.mine(actor.userId, query);
  }

  @OptionalAuth()
  @Get('documents/:documentId/preview-access')
  preview(@Param('documentId') documentId: string, @CurrentUser() actor?: IdentityContext) {
    return this.documents.previewAccess(documentId, actor);
  }

  @OptionalAuth()
  @HttpCode(200)
  @Post('documents/:documentId/download-access')
  download(@Param('documentId') documentId: string, @CurrentUser() actor?: IdentityContext) {
    return this.documents.downloadAccess(documentId, actor);
  }
}
