import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Model, Types } from 'mongoose';
import { ApiException } from '../../../common/api-error';
import type { IdentityContext } from '../../../common/identity';
import { pageParams, toPage, type PageQuery } from '../../../common/utils/page';
import { normalizeSearchText } from '../../../common/utils/text-normalize';
import { AuditService } from '../../audit/audit.service';
import { TaxonomyService } from '../../taxonomy/taxonomy.service';
import type {
  BatchImportRequestDto,
  OpenDataImportRequestDto,
} from '../dto/place-providers.dto';
import {
  PlaceCategory,
  PlaceOrigin,
  PlaceStatus,
  QuietLevel,
  StudySuitability,
} from '../place.enums';
import { CandidateTokenService } from '../providers/candidate-token.service';
import {
  buildSafeImportPatch,
  evaluateDuplicatePair,
  normalizePlaceName,
  normalizeVietnamPhone,
  normalizeWebsiteUrl,
  type NormalizedExternalPlace,
} from '../providers/place-normalizer';
import { PlaceProvidersService } from '../providers/place-providers.service';
import {
  buildPlaceSearchText,
  findProvinceByCode,
  isInVietnamBounds,
  nearestProvinceByCoords,
} from '../providers/vn-admin-aliases';
import { ImportJobEntity, type ImportJobSource } from '../schemas/import-job.schema';
import { PlaceHistoryEntity } from '../schemas/place-history.schema';
import { PlaceEntity, type PlaceSourceDoc } from '../schemas/place.schema';
import { haversineMeters, validateOpeningHours } from '../utils/opening-hours.util';
import {
  parseFoursquareOsRecord,
  parseGeofabrikOsmRecord,
  parseOvertureRecord,
  streamOpenDataRecords,
} from './open-data-parsers';

const MAX_STORED_ERRORS = 50;
const STREAM_BATCH_SIZE = 100;

export type ImportJobDto = {
  id: string;
  source: ImportJobSource;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  provinceCode?: string;
  wardCode?: string;
  category?: PlaceCategory;
  totalScanned: number;
  matchedStudy: number;
  created: number;
  updated: number;
  duplicatesSkipped: number;
  failed: number;
  errors: string[];
  startedAt: string;
  finishedAt?: string;
};

export function toImportJobDto(doc: ImportJobEntity & { _id: unknown }): ImportJobDto {
  return {
    id: String(doc._id),
    source: doc.source,
    status: doc.status,
    ...(doc.provinceCode ? { provinceCode: doc.provinceCode } : {}),
    ...(doc.wardCode ? { wardCode: doc.wardCode } : {}),
    ...(doc.category ? { category: doc.category } : {}),
    totalScanned: doc.totalScanned ?? 0,
    matchedStudy: doc.matchedStudy ?? 0,
    created: doc.created ?? 0,
    updated: doc.updated ?? 0,
    duplicatesSkipped: doc.duplicatesSkipped ?? 0,
    failed: doc.failed ?? 0,
    errors: doc.errors ?? [],
    startedAt: doc.startedAt instanceof Date ? doc.startedAt.toISOString() : String(doc.startedAt),
    ...(doc.finishedAt
      ? { finishedAt: doc.finishedAt instanceof Date ? doc.finishedAt.toISOString() : String(doc.finishedAt) }
      : {}),
  };
}

@Injectable()
export class OpenDataImporterService {
  private readonly logger = new Logger('OpenDataImporter');

  constructor(
    @InjectModel(PlaceEntity.name) private readonly places: Model<PlaceEntity>,
    @InjectModel(PlaceHistoryEntity.name) private readonly histories: Model<PlaceHistoryEntity>,
    @InjectModel(ImportJobEntity.name) private readonly jobs: Model<ImportJobEntity>,
    private readonly tokens: CandidateTokenService,
    private readonly providers: PlaceProvidersService,
    private readonly taxonomy: TaxonomyService,
    private readonly audit: AuditService,
  ) {}

  /** Finds an existing non-deleted place matching by (provider, externalId) first, then branch-safe spatial+name. */
  async findMatchingPlace(incoming: {
    provider: PlaceOrigin;
    providerPlaceId: string;
    name: string;
    addressText?: string;
    location: { lat: number; lng: number };
    phone?: string;
  }) {
    const byExternal = await this.places
      .findOne({
        status: { $ne: PlaceStatus.DELETED },
        sources: {
          $elemMatch: {
            provider: incoming.provider,
            providerPlaceId: incoming.providerPlaceId,
          },
        },
      })
      .lean();
    if (byExternal) return byExternal;

    const deltaDeg = 0.0015; // ~165m spatial search window for branch-safe dedup
    const nearby = await this.places
      .find({
        status: { $ne: PlaceStatus.DELETED },
        location: {
          $geoWithin: {
            $box: [
              [incoming.location.lng - deltaDeg, incoming.location.lat - deltaDeg],
              [incoming.location.lng + deltaDeg, incoming.location.lat + deltaDeg],
            ],
          },
        },
      })
      .limit(25)
      .lean();

    for (const doc of nearby) {
      const ev = evaluateDuplicatePair(incoming, {
        sources: doc.sources,
        name: doc.name,
        addressText: doc.address?.displayText ?? doc.address?.line1,
        location: {
          lat: doc.location.coordinates[1],
          lng: doc.location.coordinates[0],
        },
        phone: doc.phone,
      });
      if (ev.same) return doc;
    }
    return null;
  }

  /** Upserts a single normalized open-data/candidate place safely respecting dedup and verified/locked fields. */
  async upsertNormalizedPlace(
    incoming: NormalizedExternalPlace,
    options: {
      defaultStatus: PlaceStatus.DRAFT | PlaceStatus.PUBLISHED;
      updateExisting: boolean;
      actorId?: string;
    },
  ): Promise<{ outcome: 'CREATED' | 'UPDATED' | 'DUPLICATE'; placeId: string }> {
    const sourceDoc: PlaceSourceDoc = {
      provider: incoming.provider,
      providerPlaceId: incoming.providerPlaceId,
      sourceUrl: incoming.sourceUrl,
      fetchedAt: new Date(),
      licenseNote: incoming.licenseNotice,
      storedFields: incoming.storedFields,
    };

    const existing = await this.findMatchingPlace({
      provider: incoming.provider,
      providerPlaceId: incoming.providerPlaceId,
      name: incoming.name,
      addressText: incoming.addressText,
      location: incoming.location,
      phone: incoming.phone,
    });

    if (existing) {
      if (!options.updateExisting) {
        return { outcome: 'DUPLICATE', placeId: String(existing._id) };
      }
      const { patch, changedFields } = buildSafeImportPatch(existing, {
        name: incoming.name,
        category: incoming.category,
        subcategory: incoming.subcategory,
        description: incoming.description,
        addressLine1: incoming.addressLine1,
        addressDisplay: incoming.addressText,
        provinceCode: incoming.provinceCode,
        wardCode: incoming.wardCode,
        location: incoming.location,
        phone: incoming.phone,
        website: incoming.website,
        hours: incoming.hours,
        amenities: incoming.amenities,
        source: sourceDoc,
      });

      if (changedFields.length === 0) {
        // Still refresh fetchedAt on matching source silently without inflating version
        await this.places.updateOne({ _id: existing._id }, { $set: { sources: patch.sources } });
        return { outcome: 'DUPLICATE', placeId: String(existing._id) };
      }

      await this.places.updateOne(
        { _id: existing._id },
        { $set: patch, $inc: { version: 1 } },
      );

      if (options.actorId && isValidObjectId(options.actorId)) {
        await this.histories.create({
          placeId: existing._id,
          actorId: new Types.ObjectId(options.actorId),
          changedAt: new Date(),
          diff: changedFields.map(field => ({
            field,
            after: patch[field],
            source: incoming.provider,
          })),
        });
      }
      return { outcome: 'UPDATED', placeId: String(existing._id) };
    }

    const provinceCode =
      incoming.provinceCode ?? nearestProvinceByCoords(incoming.location.lat, incoming.location.lng).code;
    const line1 = incoming.addressLine1 || incoming.addressText?.split(',')[0]?.trim() || 'Đang cập nhật';
    const searchText = buildPlaceSearchText({
      name: incoming.name,
      addressLine1: line1,
      addressDisplay: incoming.addressText,
      provinceCode,
      category: incoming.category,
      subcategory: incoming.subcategory,
      amenities: incoming.amenities,
    });

    const created = await this.places.create({
      name: incoming.name,
      nameNormalized: normalizeSearchText(incoming.name),
      searchText,
      category: incoming.category,
      ...(incoming.subcategory ? { subcategory: incoming.subcategory } : {}),
      ...(incoming.description ? { description: incoming.description } : {}),
      address: {
        line1,
        ...(incoming.wardCode ? { wardCode: incoming.wardCode } : {}),
        provinceCode,
        countryCode: 'VN',
        ...(incoming.addressText ? { displayText: incoming.addressText } : {}),
      },
      location: {
        type: 'Point',
        coordinates: [incoming.location.lng, incoming.location.lat],
      },
      ...(incoming.phone ? { phone: incoming.phone } : {}),
      ...(incoming.website ? { website: incoming.website } : {}),
      images: [],
      hours: incoming.hours ?? [],
      amenities: incoming.amenities ?? [],
      quietLevel: QuietLevel.UNKNOWN,
      studySuitability: StudySuitability.UNKNOWN,
      attributes: [],
      fieldStates: [],
      sources: [sourceDoc],
      origin: incoming.provider,
      status: options.defaultStatus,
      ...(options.actorId && isValidObjectId(options.actorId)
        ? { createdBy: new Types.ObjectId(options.actorId) }
        : {}),
      version: 1,
    });

    if (options.actorId && isValidObjectId(options.actorId)) {
      await this.histories.create({
        placeId: created._id,
        actorId: new Types.ObjectId(options.actorId),
        changedAt: new Date(),
        diff: [
          {
            field: 'place',
            after: { name: created.name, status: created.status },
            source: incoming.provider,
          },
        ],
      });
    }

    return { outcome: 'CREATED', placeId: String(created._id) };
  }

  /** Batch imports selected external candidates from ADM-08 (strictly blocking Google Places bulk DB scraping). */
  async batchImportCandidates(
    actor: IdentityContext,
    dto: BatchImportRequestDto,
    requestId: string,
  ) {
    const defaultStatus =
      dto.defaultStatus === 'PUBLISHED' ? PlaceStatus.PUBLISHED : PlaceStatus.DRAFT;
    const updateExisting = dto.updateExisting ?? false;

    const job = await this.jobs.create({
      source: 'BATCH_CANDIDATES',
      status: 'RUNNING',
      totalScanned: dto.items.length,
      matchedStudy: dto.items.length,
      actorId: isValidObjectId(actor.userId) ? new Types.ObjectId(actor.userId) : undefined,
      startedAt: new Date(),
    });

    let created = 0;
    let updated = 0;
    let duplicates = 0;
    let failed = 0;
    const errors: string[] = [];
    const results: {
      name: string;
      provider?: PlaceOrigin;
      status: 'CREATED' | 'UPDATED' | 'DUPLICATE' | 'FAILED';
      placeId?: string;
      message?: string;
    }[] = [];

    for (const item of dto.items) {
      try {
        const verified = this.tokens.verify(item.candidateToken);
        // STRICT Google Maps Platform TOS enforcement: never bulk-ingest Google Places into DB
        if (verified.provider === PlaceOrigin.GOOGLE_PLACES) {
          failed += 1;
          const msg =
            'Không được nhập hàng loạt dữ liệu Google Places vào CSDL theo điều khoản Google (chỉ xem & tạo thủ công kèm nguồn dẫn).';
          if (errors.length < MAX_STORED_ERRORS) errors.push(`${item.name}: ${msg}`);
          results.push({ name: item.name, provider: verified.provider, status: 'FAILED', message: msg });
          continue;
        }
        if (!isInVietnamBounds(item.location.lat, item.location.lng)) {
          failed += 1;
          const msg = 'Tọa độ nằm ngoài phạm vi Việt Nam.';
          if (errors.length < MAX_STORED_ERRORS) errors.push(`${item.name}: ${msg}`);
          results.push({ name: item.name, provider: verified.provider, status: 'FAILED', message: msg });
          continue;
        }

        const cleanName = normalizePlaceName(item.name);
        const safeHours = item.hours && item.hours.length > 0 ? validateOpeningHours(item.hours) : [];
        const normalized: NormalizedExternalPlace = {
          provider: verified.provider,
          providerPlaceId: verified.providerPlaceId,
          name: cleanName,
          nameNormalized: normalizeSearchText(cleanName),
          category: item.category ?? PlaceCategory.CAFE,
          addressLine1: item.addressText?.split(',')[0]?.trim()?.slice(0, 240),
          addressText: item.addressText,
          provinceCode: item.provinceCode,
          wardCode: item.wardCode,
          location: item.location,
          phone: normalizeVietnamPhone(item.phone),
          website: normalizeWebsiteUrl(item.website),
          hours: safeHours,
          amenities: item.amenities ?? [],
          description: item.description,
          sourceUrl: verified.sourceUrl,
          licenseNotice: verified.licenseNote ?? '',
          storedFields: verified.storedFields ?? ['name', 'address', 'location', 'category'],
          bulkImportAllowed: true,
        };

        const res = await this.upsertNormalizedPlace(normalized, {
          defaultStatus,
          updateExisting,
          actorId: actor.userId,
        });
        if (res.outcome === 'CREATED') created += 1;
        else if (res.outcome === 'UPDATED') updated += 1;
        else duplicates += 1;
        results.push({
          name: cleanName,
          provider: verified.provider,
          status: res.outcome,
          placeId: res.placeId,
        });
      } catch (err) {
        failed += 1;
        const msg = (err as Error)?.message ?? 'Lỗi không xác định khi nhập địa điểm.';
        if (errors.length < MAX_STORED_ERRORS) errors.push(`${item.name}: ${msg}`);
        results.push({ name: item.name, status: 'FAILED', message: msg });
      }
    }

    await this.jobs.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'COMPLETED',
          created,
          updated,
          duplicatesSkipped: duplicates,
          failed,
          errors,
          finishedAt: new Date(),
        },
      },
    );

    await this.audit.record({
      actorId: actor.userId,
      actorType: 'ADMIN',
      action: 'PLACES_BATCH_IMPORTED',
      resourceType: 'place_import_job',
      resourceId: String(job._id),
      requestId,
      after: { total: dto.items.length, created, updated, duplicates, failed },
    });

    return {
      jobId: String(job._id),
      total: dto.items.length,
      created,
      updated,
      duplicates,
      failed,
      results,
    };
  }

  /** Launches a tracked streaming bulk open-data import job (Overture, Foursquare OS, Geofabrik, or Overpass region). */
  async startOpenDataImport(
    actor: IdentityContext,
    dto: OpenDataImportRequestDto,
    requestId: string,
  ): Promise<ImportJobDto> {
    if (dto.source !== 'OSM_OVERPASS' && !dto.filePath && !dto.url) {
      throw new ApiException(
        422,
        'VALIDATION_ERROR',
        'Cần cung cấp đường dẫn tệp (filePath) hoặc URL cho nguồn dữ liệu mở.',
      );
    }

    const job = await this.jobs.create({
      source: dto.source,
      status: 'RUNNING',
      provinceCode: dto.provinceCode,
      wardCode: dto.wardCode,
      category: dto.category,
      actorId: isValidObjectId(actor.userId) ? new Types.ObjectId(actor.userId) : undefined,
      startedAt: new Date(),
    });

    // Execute asynchronously in background so HTTP response returns immediately and UI polls live progress
    void this.executeOpenDataJob(String(job._id), actor.userId, dto, requestId);

    return toImportJobDto(job);
  }

  /** Executes a streaming open-data import job (also reusable directly by the CLI script). */
  async executeOpenDataJob(
    jobId: string,
    actorId: string | undefined,
    dto: OpenDataImportRequestDto,
    requestId = 'cli-import',
  ): Promise<ImportJobDto> {
    const defaultStatus =
      dto.defaultStatus === 'PUBLISHED' ? PlaceStatus.PUBLISHED : PlaceStatus.DRAFT;
    const updateExisting = dto.updateExisting ?? true;
    const maxRecords = dto.maxRecords ?? 5000;

    let totalScanned = 0;
    let matchedStudy = 0;
    let created = 0;
    let updated = 0;
    let duplicatesSkipped = 0;
    let failed = 0;
    const errors: string[] = [];

    const provinceInfo = findProvinceByCode(dto.provinceCode);
    let wardName: string | undefined;
    if (dto.provinceCode && dto.wardCode) {
      const wards = (await this.taxonomy.listWards({ provinceCode: dto.provinceCode, limit: 500 })).items;
      wardName = wards.find(w => w.code === dto.wardCode)?.name;
    }

    const flushProgress = async (status: 'RUNNING' | 'COMPLETED' | 'FAILED') => {
      await this.jobs.updateOne(
        { _id: jobId },
        {
          $set: {
            status,
            totalScanned,
            matchedStudy,
            created,
            updated,
            duplicatesSkipped,
            failed,
            errors: errors.slice(0, MAX_STORED_ERRORS),
            ...(status !== 'RUNNING' ? { finishedAt: new Date() } : {}),
          },
        },
      );
    };

    try {
      if (dto.source === 'OSM_OVERPASS') {
        const items = await this.providers.searchOverpass(
          {
            provinceCode: dto.provinceCode,
            province: provinceInfo?.name,
            ward: wardName,
            lat: provinceInfo?.lat,
            lng: provinceInfo?.lng,
            radiusMeters: dto.radiusMeters ?? provinceInfo?.defaultRadiusMeters ?? 8000,
            category: dto.category,
          },
          dto.radiusMeters,
        );
        const bounded = items.slice(0, maxRecords);
        totalScanned = bounded.length;
        matchedStudy = bounded.length;

        for (let i = 0; i < bounded.length; i += 1) {
          const item = bounded[i];
          try {
            if (dto.wardCode) item.wardCode = dto.wardCode;
            const res = await this.upsertNormalizedPlace(item, {
              defaultStatus,
              updateExisting,
              actorId,
            });
            if (res.outcome === 'CREATED') created += 1;
            else if (res.outcome === 'UPDATED') updated += 1;
            else duplicatesSkipped += 1;
          } catch (err) {
            failed += 1;
            if (errors.length < MAX_STORED_ERRORS) {
              errors.push(`${item.name}: ${(err as Error)?.message}`);
            }
          }
          if ((i + 1) % 25 === 0) await flushProgress('RUNNING');
        }
      } else {
        // Streaming batch ingestion for Overture / Foursquare OS / Geofabrik (constant O(1) RAM)
        const batch: NormalizedExternalPlace[] = [];
        const flushBatch = async () => {
          for (const item of batch) {
            try {
              const res = await this.upsertNormalizedPlace(item, {
                defaultStatus,
                updateExisting,
                actorId,
              });
              if (res.outcome === 'CREATED') created += 1;
              else if (res.outcome === 'UPDATED') updated += 1;
              else duplicatesSkipped += 1;
            } catch (err) {
              failed += 1;
              if (errors.length < MAX_STORED_ERRORS) {
                errors.push(`${item.name}: ${(err as Error)?.message}`);
              }
            }
          }
          batch.length = 0;
          await flushProgress('RUNNING');
        };

        for await (const raw of streamOpenDataRecords({
          filePath: dto.filePath,
          url: dto.url,
        })) {
          totalScanned += 1;
          let parsed: NormalizedExternalPlace | null = null;
          if (dto.source === 'OVERTURE') parsed = parseOvertureRecord(raw, dto.category);
          else if (dto.source === 'FOURSQUARE_OS') parsed = parseFoursquareOsRecord(raw, dto.category);
          else if (dto.source === 'GEOFABRIK') parsed = parseGeofabrikOsmRecord(raw, dto.category);

          if (!parsed) continue;

          // Filter by province / radius / ward if specified
          if (dto.provinceCode && parsed.provinceCode && parsed.provinceCode !== dto.provinceCode) {
            continue;
          }
          if (provinceInfo && dto.radiusMeters) {
            const dist = haversineMeters(
              provinceInfo.lat,
              provinceInfo.lng,
              parsed.location.lat,
              parsed.location.lng,
            );
            if (dist > dto.radiusMeters) continue;
          }
          if (wardName && parsed.addressText) {
            if (!normalizeSearchText(parsed.addressText).includes(normalizeSearchText(wardName))) {
              continue;
            }
          }
          if (dto.wardCode && !parsed.wardCode) parsed.wardCode = dto.wardCode;

          matchedStudy += 1;
          batch.push(parsed);
          if (batch.length >= STREAM_BATCH_SIZE) {
            await flushBatch();
          }
          if (matchedStudy >= maxRecords) break;
        }
        if (batch.length > 0) await flushBatch();
      }

      await flushProgress('COMPLETED');
      if (actorId) {
        await this.audit.record({
          actorId,
          actorType: 'ADMIN',
          action: 'OPEN_DATA_IMPORT_COMPLETED',
          resourceType: 'place_import_job',
          resourceId: jobId,
          requestId,
          after: { source: dto.source, totalScanned, matchedStudy, created, updated, duplicatesSkipped, failed },
        });
      }
    } catch (err) {
      const msg = (err as Error)?.message ?? 'Lỗi nhập dữ liệu mở.';
      this.logger.error(`Import job ${jobId} failed: ${msg}`);
      if (errors.length < MAX_STORED_ERRORS) errors.push(msg);
      await flushProgress('FAILED');
    }

    const finalDoc = await this.jobs.findById(jobId).lean();
    return toImportJobDto(finalDoc as ImportJobEntity & { _id: unknown });
  }

  async listJobs(query: PageQuery = {}) {
    const { page, limit, skip } = pageParams(query);
    const [docs, total] = await Promise.all([
      this.jobs.find().sort({ startedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      this.jobs.countDocuments(),
    ]);
    return toPage(docs.map(toImportJobDto), total, page, limit);
  }

  async getJob(jobId: string): Promise<ImportJobDto> {
    if (!isValidObjectId(jobId)) {
      throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy tiến trình nhập dữ liệu.');
    }
    const doc = await this.jobs.findById(jobId).lean();
    if (!doc) {
      throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy tiến trình nhập dữ liệu.');
    }
    return toImportJobDto(doc);
  }
}
