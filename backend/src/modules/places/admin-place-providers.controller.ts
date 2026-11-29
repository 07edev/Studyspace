import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser, RequirePermission } from '../../common/decorators/auth.decorators';
import type { IdentityContext } from '../../common/identity';
import { PageQuery } from '../../common/utils/page';
import {
  BatchImportRequestDto,
  DuplicateCheckDto,
  ForwardGeocodeQueryDto,
  OpenDataImportRequestDto,
  PlaceCandidatesSearchQueryDto,
  ReverseGeocodeQueryDto,
} from './dto/place-providers.dto';
import { OpenDataImporterService } from './import/open-data-importer.service';
import { DuplicateCheckService } from './providers/duplicate-check.service';
import { PlaceProvidersService } from './providers/place-providers.service';

type ReqWithId = Request & { requestId?: string };

@ApiTags('AdminPlaces')
@Controller('admin')
export class AdminPlaceProvidersController {
  constructor(
    private readonly providers: PlaceProvidersService,
    private readonly duplicateCheck: DuplicateCheckService,
    private readonly importer: OpenDataImporterService,
  ) {}

  // Protect external provider search endpoints with rate limit.
  @Throttle({ default: { ttl: 60_000, limit: 40 } })
  @RequirePermission('PLACES', 'CREATE')
  @Get('place-candidates/search')
  searchCandidates(@Query() query: PlaceCandidatesSearchQueryDto) {
    return this.providers.searchCandidates(query);
  }

  @RequirePermission('PLACES', 'READ')
  @Get('place-providers/health')
  providersHealth() {
    return this.providers.getProvidersHealth();
  }

  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @RequirePermission('PLACES', 'CREATE')
  @HttpCode(200)
  @Post('place-candidates/batch-import')
  batchImportCandidates(
    @CurrentUser() actor: IdentityContext,
    @Body() dto: BatchImportRequestDto,
    @Req() req: ReqWithId,
  ) {
    return this.importer.batchImportCandidates(actor, dto, req.requestId ?? 'unknown');
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @RequirePermission('PLACES', 'CREATE')
  @HttpCode(202)
  @Post('place-imports/open-data')
  startOpenDataImport(
    @CurrentUser() actor: IdentityContext,
    @Body() dto: OpenDataImportRequestDto,
    @Req() req: ReqWithId,
  ) {
    return this.importer.startOpenDataImport(actor, dto, req.requestId ?? 'unknown');
  }

  @RequirePermission('PLACES', 'READ')
  @Get('place-imports/jobs')
  listImportJobs(@Query() query: PageQuery) {
    return this.importer.listJobs(query);
  }

  @RequirePermission('PLACES', 'READ')
  @Get('place-imports/jobs/:jobId')
  getImportJob(@Param('jobId') jobId: string) {
    return this.importer.getJob(jobId);
  }

  @RequirePermission('PLACES', 'CREATE')
  @HttpCode(200)
  @Post('places/duplicate-check')
  checkDuplicate(@Body() dto: DuplicateCheckDto) {
    return this.duplicateCheck.check(dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @RequirePermission('PLACES', 'READ')
  @Get('locations/reverse')
  reverseGeocode(@Query() query: ReverseGeocodeQueryDto) {
    return this.providers.reverseGeocode(query);
  }

  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @RequirePermission('PLACES', 'READ')
  @Get('locations/geocode')
  forwardGeocode(@Query() query: ForwardGeocodeQueryDto) {
    return this.providers.forwardGeocode(query);
  }
}
