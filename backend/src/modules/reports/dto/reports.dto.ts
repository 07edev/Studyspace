import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, IsArray, IsEnum, IsIn, IsInt, IsISO8601, IsOptional, IsString, Matches, Max,
  MaxLength, Min, MinLength, ValidateIf,
} from 'class-validator';
import { PageQuery } from '../../../common/utils/page';
import { ReportReason, ReportResolution, ReportStatus, ReportTargetType } from '../report.schema';

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);

// ReportWrite — OTHER needs a description of at least 10 characters.
export class CreateReportDto {
  @IsEnum(ReportTargetType)
  targetType: ReportTargetType;

  @IsString()
  @Matches(OBJECT_ID)
  targetId: string;

  @IsEnum(ReportReason)
  reason: ReportReason;

  // Required (>= 10 chars) when reason = OTHER; checked in ReportsService so the rule reads clearly.
  @ValidateIf(dto => dto.reason === ReportReason.OTHER || dto.description !== undefined)
  @trim() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(5)
  @IsString({ each: true }) @Matches(OBJECT_ID, { each: true })
  evidenceFileIds?: string[];
}

// GET /users/me/reports
export class MyReportsQuery extends PageQuery {
  @IsOptional() @IsEnum(ReportStatus)
  status?: ReportStatus;
}

// GET /admin/reports: q, targetType, targetId, status, assignedTo, from, to, page, limit
export class AdminReportsQuery extends PageQuery {
  @IsOptional() @trim() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @IsEnum(ReportTargetType)
  targetType?: ReportTargetType;

  @IsOptional() @IsString() @Matches(OBJECT_ID)
  targetId?: string;

  @IsOptional() @IsEnum(ReportStatus)
  status?: ReportStatus;

  // An admin id, or "none" for reports nobody has taken yet.
  @IsOptional() @IsString() @Matches(/^([a-fA-F0-9]{24}|none)$/)
  assignedTo?: string;

  @IsOptional() @IsISO8601({ strict: true })
  from?: string;

  @IsOptional() @IsISO8601({ strict: true })
  to?: string;
}

// ReportAssign
export class ReportAssignDto {
  @IsString()
  @Matches(OBJECT_ID)
  adminId: string;

  @IsOptional() @trim() @IsString() @MaxLength(500)
  note?: string;

  @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000)
  expectedVersion: number;
}

// ReportDecision — RESOLVE needs a resolution; REJECT must not carry one.
export class ReportDecisionDto {
  @IsIn(['RESOLVE', 'REJECT'])
  action: 'RESOLVE' | 'REJECT';

  // Presence rules (required for RESOLVE, forbidden for REJECT) are checked in ReportsService.
  @ValidateIf(dto => dto.action === 'RESOLVE' || dto.resolution !== undefined)
  @IsEnum(ReportResolution)
  resolution?: ReportResolution;

  @trim() @IsString() @MinLength(10) @MaxLength(1000)
  reason: string;

  @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000)
  expectedVersion: number;
}
