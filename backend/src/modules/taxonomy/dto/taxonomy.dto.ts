import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../../../common/utils/page';

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class TaxonomySearchQuery extends PageQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class MajorsQuery extends TaxonomySearchQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(OBJECT_ID, { message: 'Mã trường đại học không hợp lệ.' })
  universityId?: string;
}

export class WardsQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number;

  // Vietnam v2 provinces (e.g. Hanoi 126 wards, HCMC 168 wards) can exceed the default 100-row cap.
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(24)
  provinceCode?: string;
}
