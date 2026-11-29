import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import mongoose from 'mongoose';
import { normalizeSearchText } from '../src/common/utils/text-normalize';
import {
  parseFoursquareOsRecord,
  parseGeofabrikOsmRecord,
  parseOvertureRecord,
  streamOpenDataRecords,
} from '../src/modules/places/import/open-data-parsers';
import { PlaceCategory, PlaceOrigin, PlaceStatus, QuietLevel, StudySuitability } from '../src/modules/places/place.enums';
import {
  buildSafeImportPatch,
  evaluateDuplicatePair,
  type NormalizedExternalPlace,
} from '../src/modules/places/providers/place-normalizer';
import {
  buildPlaceSearchText,
  findProvinceByCode,
  nearestProvinceByCoords,
} from '../src/modules/places/providers/vn-admin-aliases';
import { ImportJobEntity, ImportJobSchema } from '../src/modules/places/schemas/import-job.schema';
import { PlaceEntity, PlaceSchema, type PlaceSourceDoc } from '../src/modules/places/schemas/place.schema';
import { haversineMeters } from '../src/modules/places/utils/opening-hours.util';

/**
 * Streaming CLI open-data importer for Overture Maps Places, Foursquare OS Places, and Geofabrik Vietnam OSM.
 * Usage:
 *   npm run import:places -- --source=overture --file=C:\data\vn-overture.geojsonseq --province=01 --status=DRAFT
 *   npm run import:places -- --source=foursquare --file=C:\data\vn-fsq.csv.gz --status=DRAFT --update=true
 *   npm run import:places -- --source=geofabrik --file=C:\data\vietnam-places.geojsonseq --limit=2000
 */
function loadEnv() {
  const envPath = resolve(__dirname, '..', '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (const raw of argv) {
    const m = raw.match(/^--([^=]+)=(.*)$/);
    if (m) args[m[1].toLowerCase()] = m[2];
  }
  return args;
}

async function main() {
  loadEnv();
  const args = parseArgs(process.argv.slice(2));
  const rawSource = (args.source ?? '').toUpperCase();
  const sourceMap: Record<string, 'OVERTURE' | 'FOURSQUARE_OS' | 'GEOFABRIK'> = {
    OVERTURE: 'OVERTURE',
    FOURSQUARE: 'FOURSQUARE_OS',
    FOURSQUARE_OS: 'FOURSQUARE_OS',
    GEOFABRIK: 'GEOFABRIK',
    OSM: 'GEOFABRIK',
  };
  const source = sourceMap[rawSource];
  if (!source || (!args.file && !args.url)) {
    console.error(
      'Usage: npm run import:places -- --source=<overture|foursquare|geofabrik> --file=<path> [--url=<url>] [--province=01] [--category=CAFE] [--radius=10000] [--status=DRAFT|PUBLISHED] [--update=true] [--limit=5000]',
    );
    process.exit(1);
  }

  const provinceCode = args.province?.padStart(2, '0');
  const provinceInfo = findProvinceByCode(provinceCode);
  const category = args.category ? (args.category.toUpperCase() as PlaceCategory) : undefined;
  const radiusMeters = args.radius ? Number(args.radius) : undefined;
  const defaultStatus = args.status?.toUpperCase() === 'PUBLISHED' ? PlaceStatus.PUBLISHED : PlaceStatus.DRAFT;
  const updateExisting = args.update !== 'false';
  const maxRecords = args.limit ? Number(args.limit) : 10_000;

  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/studyspace';
  await mongoose.connect(uri);
  const PlaceModel = mongoose.model(PlaceEntity.name, PlaceSchema);
  const JobModel = mongoose.model(ImportJobEntity.name, ImportJobSchema);

  const job = await JobModel.create({
    source,
    status: 'RUNNING',
    provinceCode,
    category,
    startedAt: new Date(),
  });

  let totalScanned = 0;
  let matchedStudy = 0;
  let created = 0;
  let updated = 0;
  let duplicatesSkipped = 0;
  let failed = 0;
  const errors: string[] = [];

  const upsertOne = async (item: NormalizedExternalPlace) => {
    const sourceDoc: PlaceSourceDoc = {
      provider: item.provider,
      providerPlaceId: item.providerPlaceId,
      sourceUrl: item.sourceUrl,
      fetchedAt: new Date(),
      licenseNote: item.licenseNotice,
      storedFields: item.storedFields,
    };

    let existing = await PlaceModel.findOne({
      status: { $ne: PlaceStatus.DELETED },
      sources: { $elemMatch: { provider: item.provider, providerPlaceId: item.providerPlaceId } },
    }).lean();

    if (!existing) {
      const delta = 0.0015;
      const nearby = await PlaceModel.find({
        status: { $ne: PlaceStatus.DELETED },
        location: {
          $geoWithin: {
            $box: [
              [item.location.lng - delta, item.location.lat - delta],
              [item.location.lng + delta, item.location.lat + delta],
            ],
          },
        },
      })
        .limit(20)
        .lean();
      existing =
        nearby.find(
          doc =>
            evaluateDuplicatePair(item, {
              sources: doc.sources,
              name: doc.name,
              addressText: doc.address?.displayText ?? doc.address?.line1,
              location: { lat: doc.location.coordinates[1], lng: doc.location.coordinates[0] },
              phone: doc.phone,
            }).same,
        ) ?? null;
    }

    if (existing) {
      if (!updateExisting) {
        duplicatesSkipped += 1;
        return;
      }
      const { patch, changedFields } = buildSafeImportPatch(existing, {
        ...item,
        addressDisplay: item.addressText,
        source: sourceDoc,
      });
      if (changedFields.length === 0) {
        await PlaceModel.updateOne({ _id: existing._id }, { $set: { sources: patch.sources } });
        duplicatesSkipped += 1;
      } else {
        await PlaceModel.updateOne({ _id: existing._id }, { $set: patch, $inc: { version: 1 } });
        updated += 1;
      }
      return;
    }

    const pCode = item.provinceCode ?? nearestProvinceByCoords(item.location.lat, item.location.lng).code;
    const line1 = item.addressLine1 || item.addressText?.split(',')[0]?.trim() || 'Đang cập nhật';
    await PlaceModel.create({
      name: item.name,
      nameNormalized: normalizeSearchText(item.name),
      searchText: buildPlaceSearchText({
        name: item.name,
        addressLine1: line1,
        addressDisplay: item.addressText,
        provinceCode: pCode,
        category: item.category,
        subcategory: item.subcategory,
        amenities: item.amenities,
      }),
      category: item.category,
      ...(item.subcategory ? { subcategory: item.subcategory } : {}),
      ...(item.description ? { description: item.description } : {}),
      address: {
        line1,
        ...(item.wardCode ? { wardCode: item.wardCode } : {}),
        provinceCode: pCode,
        countryCode: 'VN',
        ...(item.addressText ? { displayText: item.addressText } : {}),
      },
      location: { type: 'Point', coordinates: [item.location.lng, item.location.lat] },
      ...(item.phone ? { phone: item.phone } : {}),
      ...(item.website ? { website: item.website } : {}),
      images: [],
      hours: item.hours ?? [],
      amenities: item.amenities ?? [],
      quietLevel: QuietLevel.UNKNOWN,
      studySuitability: StudySuitability.UNKNOWN,
      attributes: [],
      fieldStates: [],
      sources: [sourceDoc],
      origin: item.provider as PlaceOrigin,
      status: defaultStatus,
      version: 1,
    });
    created += 1;
  };

  try {
    for await (const raw of streamOpenDataRecords({ filePath: args.file, url: args.url })) {
      totalScanned += 1;
      const parsed =
        source === 'OVERTURE'
          ? parseOvertureRecord(raw, category)
          : source === 'FOURSQUARE_OS'
            ? parseFoursquareOsRecord(raw, category)
            : parseGeofabrikOsmRecord(raw, category);
      if (!parsed) continue;
      if (provinceCode && parsed.provinceCode && parsed.provinceCode !== provinceCode) continue;
      if (provinceInfo && radiusMeters) {
        if (haversineMeters(provinceInfo.lat, provinceInfo.lng, parsed.location.lat, parsed.location.lng) > radiusMeters) {
          continue;
        }
      }
      matchedStudy += 1;
      try {
        await upsertOne(parsed);
      } catch (err) {
        failed += 1;
        if (errors.length < 50) errors.push(`${parsed.name}: ${(err as Error)?.message}`);
      }
      if (matchedStudy % 100 === 0) {
        console.log(
          `Progress: scanned=${totalScanned} matched=${matchedStudy} created=${created} updated=${updated} dup=${duplicatesSkipped} failed=${failed}`,
        );
      }
      if (matchedStudy >= maxRecords) break;
    }

    await JobModel.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'COMPLETED',
          totalScanned,
          matchedStudy,
          created,
          updated,
          duplicatesSkipped,
          failed,
          errors,
          finishedAt: new Date(),
        },
      },
    );
    console.log(
      `COMPLETED job=${job._id} source=${source} scanned=${totalScanned} matched=${matchedStudy} created=${created} updated=${updated} dup=${duplicatesSkipped} failed=${failed}`,
    );
  } catch (err) {
    await JobModel.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'FAILED',
          totalScanned,
          matchedStudy,
          created,
          updated,
          duplicatesSkipped,
          failed,
          errors: [...errors, (err as Error)?.message],
          finishedAt: new Date(),
        },
      },
    );
    throw err;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
