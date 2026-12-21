import { createReadStream } from 'fs';
import { createInterface } from 'readline';
import { Readable } from 'stream';
import { createGunzip } from 'zlib';
import { normalizeSearchText } from '../../../common/utils/text-normalize';
import { PlaceCategory, PlaceOrigin } from '../place.enums';
import {
  classifyStudyPlace,
  extractAmenitiesFromTags,
  normalizePlaceName,
  normalizeVietnamPhone,
  normalizeWebsiteUrl,
  parseOsmOpeningHours,
  type NormalizedExternalPlace,
} from '../providers/place-normalizer';
import {
  isInVietnamBounds,
  nearestProvinceByCoords,
  resolveProvinceFromText,
} from '../providers/vn-admin-aliases';

export const OPEN_DATA_LICENSES = {
  OVERTURE: 'Overture Maps Places (CDLA-Permissive-2.0 / ODbL 1.0)',
  FOURSQUARE_OS: 'Foursquare Open Source Places (Apache License 2.0)',
  GEOFABRIK: '© OpenStreetMap contributors via Geofabrik Vietnam (ODbL 1.0)',
} as const;

/** Parses one RFC 4180 CSV line cleanly without external dependencies. */
export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

/**
 * 1) Overture Maps Places parser (GeoJSON Feature / GeoJSONSeq / flat NDJSON).
 * Expected schema: https://docs.overturemaps.org/schema/reference/places/place/
 */
export function parseOvertureRecord(
  raw: Record<string, unknown>,
  targetCategory?: PlaceCategory,
): NormalizedExternalPlace | null {
  const props =
    raw.type === 'Feature' && raw.properties && typeof raw.properties === 'object'
      ? (raw.properties as Record<string, unknown>)
      : raw;
  const geom =
    raw.geometry && typeof raw.geometry === 'object'
      ? (raw.geometry as { type?: string; coordinates?: unknown })
      : undefined;

  let lat: number | undefined;
  let lng: number | undefined;
  if (geom?.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
    lng = Number(geom.coordinates[0]);
    lat = Number(geom.coordinates[1]);
  } else if (typeof props.lat === 'number' && typeof props.lng === 'number') {
    lat = props.lat;
    lng = props.lng;
  } else if (typeof props.latitude === 'number' && typeof props.longitude === 'number') {
    lat = props.latitude;
    lng = props.longitude;
  }
  if (lat === undefined || lng === undefined || !isInVietnamBounds(lat, lng)) return null;

  const names = props.names as { primary?: string } | undefined;
  const name = normalizePlaceName(names?.primary ?? (props.name as string | undefined));
  if (!name || name.length < 2) return null;

  const catsObj = props.categories as { primary?: string; alternate?: string[] } | undefined;
  const categories: string[] = [];
  if (catsObj?.primary) categories.push(catsObj.primary);
  if (Array.isArray(catsObj?.alternate)) categories.push(...catsObj.alternate);
  if (typeof props.category === 'string') categories.push(props.category);

  const classified = classifyStudyPlace({ name, categories });
  if (!classified) return null;
  if (targetCategory && classified.category !== targetCategory) return null;

  const addresses = Array.isArray(props.addresses)
    ? (props.addresses as { freeform?: string; locality?: string; region?: string; country?: string }[])
    : [];
  const addr0 = addresses[0];
  if (addr0?.country && addr0.country.toUpperCase() !== 'VN') return null;

  const line1 = addr0?.freeform?.trim()?.slice(0, 240);
  const addressText = [addr0?.freeform, addr0?.locality, addr0?.region, 'Việt Nam']
    .filter(Boolean)
    .join(', ')
    .slice(0, 400);

  const phones = Array.isArray(props.phones) ? (props.phones as string[]) : [];
  const websites = Array.isArray(props.websites) ? (props.websites as string[]) : [];
  const externalId = String(raw.id ?? props.id ?? `overture/${lat.toFixed(5)},${lng.toFixed(5)}`);
  const province =
    resolveProvinceFromText(addr0?.region || addr0?.locality || addressText) ??
    nearestProvinceByCoords(lat, lng);

  return {
    provider: PlaceOrigin.OVERTURE,
    sourceEngine: 'OVERTURE',
    providerPlaceId: externalId,
    name,
    nameNormalized: normalizeSearchText(name),
    category: classified.category,
    subcategory: classified.subcategory,
    addressLine1: line1,
    addressText: addressText || undefined,
    provinceCode: province?.code,
    location: { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
    phone: normalizeVietnamPhone(phones[0]),
    website: normalizeWebsiteUrl(websites[0]),
    amenities: [],
    licenseNotice: OPEN_DATA_LICENSES.OVERTURE,
    storedFields: ['name', 'address', 'location', 'category', 'phone', 'website'],
    bulkImportAllowed: true,
  };
}

/**
 * 2) Foursquare Open Source Places parser (NDJSON or CSV row).
 * Schema: fsq_place_id, name, latitude, longitude, address, locality, region, country, tel, website, fsq_category_labels
 */
export function parseFoursquareOsRecord(
  raw: Record<string, unknown>,
  targetCategory?: PlaceCategory,
): NormalizedExternalPlace | null {
  const country = String(raw.country ?? '').trim().toUpperCase();
  if (country && country !== 'VN') return null;
  if (raw.date_closed && String(raw.date_closed).trim() !== '') return null;

  const lat = Number(raw.latitude ?? raw.lat);
  const lng = Number(raw.longitude ?? raw.lng ?? raw.lon);
  if (!isInVietnamBounds(lat, lng)) return null;

  const name = normalizePlaceName(String(raw.name ?? ''));
  if (!name || name.length < 2) return null;

  const rawCats = raw.fsq_category_labels;
  const categories = Array.isArray(rawCats)
    ? rawCats.map(String)
    : typeof rawCats === 'string'
      ? rawCats.split(/[|;>]/).map(s => s.trim()).filter(Boolean)
      : [];

  const classified = classifyStudyPlace({ name, categories });
  if (!classified) return null;
  if (targetCategory && classified.category !== targetCategory) return null;

  const line1 = raw.address ? String(raw.address).trim().slice(0, 240) : undefined;
  const addressText = [raw.address, raw.locality, raw.region, 'Việt Nam']
    .map(v => (v ? String(v).trim() : ''))
    .filter(Boolean)
    .join(', ')
    .slice(0, 400);
  const externalId = String(raw.fsq_place_id ?? raw.id ?? `fsq/${lat.toFixed(5)},${lng.toFixed(5)}`);
  const province =
    resolveProvinceFromText(String(raw.region ?? raw.locality ?? addressText)) ??
    nearestProvinceByCoords(lat, lng);

  return {
    provider: PlaceOrigin.FOURSQUARE_OS,
    sourceEngine: 'FOURSQUARE_OS',
    providerPlaceId: externalId,
    name,
    nameNormalized: normalizeSearchText(name),
    category: classified.category,
    subcategory: classified.subcategory,
    addressLine1: line1,
    addressText: addressText || undefined,
    provinceCode: province?.code,
    location: { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
    phone: normalizeVietnamPhone(raw.tel ? String(raw.tel) : undefined),
    website: normalizeWebsiteUrl(raw.website ? String(raw.website) : undefined),
    amenities: [],
    licenseNotice: OPEN_DATA_LICENSES.FOURSQUARE_OS,
    storedFields: ['name', 'address', 'location', 'category', 'phone', 'website'],
    bulkImportAllowed: true,
  };
}

/**
 * 3) Geofabrik Vietnam OpenStreetMap extract parser (osmium export -f geojsonseq / NDJSON).
 */
export function parseGeofabrikOsmRecord(
  raw: Record<string, unknown>,
  targetCategory?: PlaceCategory,
): NormalizedExternalPlace | null {
  const tags =
    raw.type === 'Feature' && raw.properties && typeof raw.properties === 'object'
      ? (raw.properties as Record<string, string | undefined>)
      : ((raw.tags as Record<string, string | undefined>) ?? (raw as Record<string, string | undefined>));
  const geom =
    raw.geometry && typeof raw.geometry === 'object'
      ? (raw.geometry as { type?: string; coordinates?: unknown })
      : undefined;

  let lat: number | undefined;
  let lng: number | undefined;
  if (geom?.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
    lng = Number(geom.coordinates[0]);
    lat = Number(geom.coordinates[1]);
  } else if (
    geom?.type === 'Polygon' &&
    Array.isArray(geom.coordinates) &&
    Array.isArray(geom.coordinates[0]) &&
    geom.coordinates[0].length > 0
  ) {
    // Compute centroid of outer polygon ring for building footprints
    const ring = geom.coordinates[0] as [number, number][];
    const sum = ring.reduce(
      (acc, pt) => [acc[0] + Number(pt[0]), acc[1] + Number(pt[1])],
      [0, 0],
    );
    lng = sum[0] / ring.length;
    lat = sum[1] / ring.length;
  } else if (typeof raw.lat === 'number' && typeof raw.lon === 'number') {
    lat = raw.lat;
    lng = raw.lon;
  }
  if (lat === undefined || lng === undefined || !isInVietnamBounds(lat, lng)) return null;

  const name = normalizePlaceName(tags['name:vi'] || tags.name);
  if (!name || name.length < 2) return null;

  const classified = classifyStudyPlace({
    name,
    amenity: tags.amenity,
    office: tags.office,
    shop: tags.shop,
    cuisine: tags.cuisine,
    description: tags.description,
  });
  if (!classified) return null;
  if (targetCategory && classified.category !== targetCategory) return null;

  const streetLine = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ').trim();
  const addressText = [
    streetLine || tags['addr:full'],
    tags['addr:suburb'] || tags['addr:quarter'] || tags['addr:ward'],
    tags['addr:district'],
    tags['addr:city'] || tags['addr:province'],
    'Việt Nam',
  ]
    .filter(Boolean)
    .join(', ')
    .slice(0, 400);

  const osmType = tags['@type'] || (raw.type !== 'Feature' ? String(raw.type ?? 'node') : 'node');
  const osmIdNum = tags['@id'] ?? raw.id;
  const providerPlaceId = osmIdNum
    ? `${osmType}/${osmIdNum}`
    : `geofabrik/${lat.toFixed(5)},${lng.toFixed(5)}`;
  const province =
    resolveProvinceFromText(tags['addr:city'] || tags['addr:province'] || addressText) ??
    nearestProvinceByCoords(lat, lng);

  return {
    provider: PlaceOrigin.OSM,
    sourceEngine: 'GEOFABRIK',
    providerPlaceId,
    name,
    nameNormalized: normalizeSearchText(name),
    category: classified.category,
    subcategory: classified.subcategory,
    addressLine1: (streetLine || tags['addr:full'] || undefined)?.slice(0, 240),
    addressText: addressText || undefined,
    provinceCode: province?.code,
    location: { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
    phone: normalizeVietnamPhone(tags.phone || tags['contact:phone']),
    website: normalizeWebsiteUrl(tags.website || tags['contact:website']),
    openingHoursRaw: tags.opening_hours?.slice(0, 200),
    hours: parseOsmOpeningHours(tags.opening_hours),
    amenities: extractAmenitiesFromTags(tags),
    description: tags.description?.slice(0, 500),
    sourceUrl: osmIdNum ? `https://www.openstreetmap.org/${osmType}/${osmIdNum}` : undefined,
    licenseNotice: OPEN_DATA_LICENSES.GEOFABRIK,
    storedFields: ['name', 'address', 'location', 'category', 'phone', 'website', 'hours', 'amenities'],
    bulkImportAllowed: true,
  };
}

/**
 * Memory-safe line-by-line streaming reader supporting local files, HTTP(S) URLs, optional .gz compression,
 * GeoJSONSeq (RFC 7464), NDJSON, and CSV — NEVER loads entire files into RAM.
 */
export async function* streamOpenDataRecords(input: {
  filePath?: string;
  url?: string;
  format?: 'ndjson' | 'csv';
}): AsyncGenerator<Record<string, unknown>> {
  let rawStream: Readable;
  let hintName = '';

  if (input.filePath) {
    hintName = input.filePath.toLowerCase();
    rawStream = createReadStream(input.filePath);
  } else if (input.url) {
    hintName = input.url.toLowerCase();
    const res = await fetch(input.url, {
      headers: { 'User-Agent': 'StudySpaceG1-Importer/1.0' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Không thể tải luồng dữ liệu mở (${res.status}).`);
    }
    rawStream = Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream);
  } else {
    throw new Error('Cần cung cấp đường dẫn tệp (filePath) hoặc URL dữ liệu mở.');
  }

  const stream = hintName.endsWith('.gz') ? rawStream.pipe(createGunzip()) : rawStream;
  const isCsv =
    input.format === 'csv' ||
    hintName.endsWith('.csv') ||
    hintName.endsWith('.csv.gz');

  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  let csvHeaders: string[] | undefined;

  for await (const rawLine of rl) {
    // Strip optional RFC 7464 GeoJSONSeq record separator (0x1e) and BOM
    const line = rawLine.replace(/^[\uFEFF\x1e]+/, '').trim();
    if (!line) continue;

    if (isCsv) {
      const cells = parseCsvLine(line);
      if (!csvHeaders) {
        csvHeaders = cells.map(h => h.trim());
        continue;
      }
      const row: Record<string, unknown> = {};
      for (let i = 0; i < csvHeaders.length; i += 1) {
        row[csvHeaders[i]] = cells[i] ?? '';
      }
      yield row;
      continue;
    }

    try {
      const parsed = JSON.parse(line) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        // If someone passes a small GeoJSON FeatureCollection on one line, iterate features cleanly
        if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
          for (const feat of obj.features) {
            if (feat && typeof feat === 'object') {
              yield feat as Record<string, unknown>;
            }
          }
        } else {
          yield obj;
        }
      }
    } catch {
      // Skip malformed line while streaming without aborting the entire dataset
    }
  }
}
