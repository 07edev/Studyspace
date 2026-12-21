import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PageQuery } from '../../../common/utils/page';
import { PlaceCategory } from '../place.enums';
import { AddressDto, GeoPointDto, OpeningDayDto } from './admin-places.dto';

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOptional = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? undefined : t;
};
const toCsvUpper = ({ value }: { value: unknown }) => {
  if (Array.isArray(value)) {
    return value.flatMap(v => String(v).split(',')).map(s => s.trim().toUpperCase()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  }
  return undefined;
};

export const EXTERNAL_PROVIDERS = [
  'OVERPASS',
  'PHOTON',
  'OSM',
  'WIKIDATA',
  'GOOGLE_PLACES',
  'GEOAPIFY',
  'GOONG',
] as const;
export type ExternalProviderName = (typeof EXTERNAL_PROVIDERS)[number];

export const OPEN_DATA_SOURCES = ['OVERTURE', 'FOURSQUARE_OS', 'GEOFABRIK', 'OSM_OVERPASS'] as const;
export type OpenDataSourceName = (typeof OPEN_DATA_SOURCES)[number];

export class PlaceCandidatesSearchQueryDto extends PageQuery {
  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  q?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(120)
  province?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(120)
  ward?: string;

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
  @Max(25_000)
  radiusMeters?: number;

  @IsOptional()
  @IsEnum(PlaceCategory)
  category?: PlaceCategory;

  @IsOptional()
  @Transform(toCsvUpper)
  @IsIn(EXTERNAL_PROVIDERS, { each: true })
  providers?: ExternalProviderName[];

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  provinceCode?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  wardCode?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  autoExpandRadius?: boolean;
}

export class BatchImportItemDto {
  @Transform(trim)
  @IsString()
  @MinLength(8)
  candidateToken: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @IsOptional()
  @IsEnum(PlaceCategory)
  category?: PlaceCategory;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(400)
  addressText?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  provinceCode?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  wardCode?: string;

  @ValidateNested()
  @Type(() => GeoPointDto)
  location: GeoPointDto;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(300)
  website?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpeningDayDto)
  hours?: OpeningDayDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  amenities?: string[];

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class BatchImportRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => BatchImportItemDto)
  items: BatchImportItemDto[];

  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED'])
  defaultStatus?: 'DRAFT' | 'PUBLISHED';

  @IsOptional()
  @IsBoolean()
  updateExisting?: boolean;
}

export class OpenDataImportRequestDto {
  @IsIn(OPEN_DATA_SOURCES)
  source: OpenDataSourceName;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(500)
  filePath?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(500)
  url?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  provinceCode?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  wardCode?: string;

  @IsOptional()
  @IsEnum(PlaceCategory)
  category?: PlaceCategory;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(500)
  @Max(25_000)
  radiusMeters?: number;

  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED'])
  defaultStatus?: 'DRAFT' | 'PUBLISHED';

  @IsOptional()
  @IsBoolean()
  updateExisting?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  maxRecords?: number;
}

export class DuplicateCheckDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ValidateNested()
  @Type(() => GeoPointDto)
  location: GeoPointDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  address?: AddressDto;

  @IsOptional()
  @IsString()
  @Matches(OBJECT_ID, { message: 'excludePlaceId không hợp lệ.' })
  excludePlaceId?: string;
}

export class ReverseGeocodeQueryDto {
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;
}

export class ForwardGeocodeQueryDto {
  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(240)
  line1?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  provinceCode?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(24)
  wardCode?: string;
}
