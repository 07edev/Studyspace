import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '../../common/decorators/auth.decorators';
import type { IdentityContext } from '../../common/identity';
import type { RequestWithId } from '../../common/middleware/request-id.middleware';
import { PageQuery } from '../../common/utils/page';
import {
  AdminReportsQuery,
  ReportAssignDto,
  ReportDecisionDto,
} from './dto/reports.dto';
import { ReportsService } from './reports.service';

// AdminReports — 5 operations (ADM-22, ADM-23, A45–A49).
@ApiTags('Admin Reports')
@ApiBearerAuth()
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reports: ReportsService) {}

  @RequirePermission('REPORTS', 'READ')
  @Get()
  list(@Query() query: AdminReportsQuery) {
    return this.reports.adminList(query);
  }

  // Declared before ':reportId' so the literal path wins.
  @RequirePermission('REPORTS', 'ASSIGN')
  @Get('eligible-assignees')
  eligibleAssignees(@Query() query: PageQuery) {
    return this.reports.eligibleAssignees(query);
  }

  @RequirePermission('REPORTS', 'READ')
  @Get(':reportId')
  detail(@Param('reportId') reportId: string) {
    return this.reports.adminDetail(reportId);
  }

  @RequirePermission('REPORTS', 'ASSIGN')
  @Put(':reportId/assignment')
  assign(
    @Param('reportId') reportId: string,
    @CurrentUser() actor: IdentityContext,
    @Body() dto: ReportAssignDto,
    @Req() req: RequestWithId,
  ) {
    return this.reports.assign(actor, reportId, dto, req.requestId);
  }

  @RequirePermission('REPORTS', 'MODERATE')
  @HttpCode(200)
  @Post(':reportId/decision')
  decide(
    @Param('reportId') reportId: string,
    @CurrentUser() actor: IdentityContext,
    @Body() dto: ReportDecisionDto,
    @Req() req: RequestWithId,
  ) {
    return this.reports.decide(actor, reportId, dto, req.requestId);
  }
}
