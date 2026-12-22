import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import type { IdentityContext } from '../../common/identity';
import type { RequestWithId } from '../../common/middleware/request-id.middleware';
import { CreateReportDto, MyReportsQuery } from './dto/reports.dto';
import { ReportsService } from './reports.service';

// Reports (USER) — 3 operations: POST /reports, GET /users/me/reports, GET /users/me/reports/{id}.
@ApiTags('Reports')
@ApiBearerAuth()
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post('reports')
  create(
    @CurrentUser() actor: IdentityContext,
    @Body() dto: CreateReportDto,
    @Req() req: RequestWithId,
  ) {
    return this.reports.create(actor.userId, dto, req.requestId);
  }

  @Get('users/me/reports')
  mine(@CurrentUser() actor: IdentityContext, @Query() query: MyReportsQuery) {
    return this.reports.mine(actor.userId, query);
  }

  @Get('users/me/reports/:reportId')
  detail(@CurrentUser() actor: IdentityContext, @Param('reportId') reportId: string) {
    return this.reports.detail(actor.userId, reportId);
  }
}
