import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQuery } from '../../../common/utils/page';
import { PlaceCategory, QuietLevel, StudySuitability } from '../place.enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toBool = ({ value }: { value: unknown }) => {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
};
const toCsvList = ({ value }: { value: unknown }) => {
  if (Array.isArray(value)) {
    return value.flatMap(v => String(v).split(',')).map(s => s.trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(',').map(s => s.trim()).filter(Boolean);
  }
  return undefined;
};

export const PLACE_PUBLIC_SORTS = [
  'RECOMMENDED',
  'DISTANCE',
  'PRICE_ASC',
  'RATING',
  'NEWEST',
  'UPDATED',
  'POPULAR',
] as const;
export type PlacePublicSort = (typeof PLACE_PUBLIC_SORTS)[number];

export class HomeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  /** Bán kính mục "Gần bạn" (mét); mặc định HOME_NEARBY_RADIUS_M, giống "Gần tôi" ở Khám phá. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(50_000)
  radiusMeters?: number;
}

/** Bán kính mặc định của mục "Gần bạn" trên Trang chủ: 5 km. */
export const HOME_NEARBY_RADIUS_M = 5_000;

// Filters shared by the list and the map, so both views always show the same places.
export class PlaceFiltersQueryDto extends PageQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsEnum(PlaceCategory)
  category?: PlaceCategory;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(24)
  provinceCode?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(24)
  wardCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(50_000)
  radiusMeters?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  minPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  maxPrice?: number;

  @IsOptional()
  @Transform(toCsvList)
  @IsString({ each: true })
  amenities?: string[];

  @IsOptional()
  @IsEnum(QuietLevel)
  quietLevel?: QuietLevel;

  @IsOptional()
  @IsEnum(StudySuitability)
  studySuitability?: StudySuitability;

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  openNow?: boolean;

  // JSON-encoded object or "defId:val,defId2:val2" string for dynamic attribute filtering
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  attributeFilters?: string;
}

export class PlacesPublicQueryDto extends PlaceFiltersQueryDto {
  @IsOptional()
  @IsIn(PLACE_PUBLIC_SORTS)
  sort?: PlacePublicSort;
}

export class PlacesMapQueryDto extends PlaceFiltersQueryDto {
  // Format: minLng,minLat,maxLng,maxLat
  @Transform(trim)
  @IsString()
  bbox: string;
}

export class PlacesFacetsQueryDto {
  @IsOptional()
  @IsEnum(PlaceCategory)
  category?: PlaceCategory;
}
