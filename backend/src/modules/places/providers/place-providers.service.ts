import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ApiException } from '../../../common/api-error';
import { pageParams, toPage } from '../../../common/utils/page';
import { normalizeSearchText } from '../../../common/utils/text-normalize';
import { APP_CONFIG, type AppConfig } from '../../../config/configuration';
import { TaxonomyService } from '../../taxonomy/taxonomy.service';
import type {
  ExternalProviderName,
  ForwardGeocodeQueryDto,
  PlaceCandidatesSearchQueryDto,
  ReverseGeocodeQueryDto,
} from '../dto/place-providers.dto';
import { PlaceCategory, PlaceOrigin, PlaceStatus } from '../place.enums';
import { PlaceEntity } from '../schemas/place.schema';
import { haversineMeters } from '../utils/opening-hours.util';
import { CandidateTokenService } from './candidate-token.service';
import {
  classifyStudyPlace,
  deduplicateAndEnrichCandidates,
  evaluateDuplicatePair,
  extractAmenitiesFromTags,
  normalizePlaceName,
  normalizeVietnamPhone,
  normalizeWebsiteUrl,
  parseOsmOpeningHours,
  type NormalizedExternalPlace,
} from './place-normalizer';
import {
  ComplianceCache,
  diagnoseGooglePlacesError,
  PROVIDER_CATALOG,
  ProviderCircuitBreaker,
  runWithConcurrency,
  UpstreamProviderError,
  type PlaceSearchProviderName,
} from './provider-resilience';
import {
  detectStudyIntent,
  findLegacyAreaInQuery,
  findProvinceByCode,
  isInVietnamBounds,
  nearestProvinceByCoords,
  resolveProvinceFromText,
  stripVnPrefix,
} from './vn-admin-aliases';

export type GeocodedLocationResult = {
  location: { lat: number; lng: number };
  line1?: string;
  provinceCode?: string;
  provinceName?: string;
  wardCode?: string;
  wardName?: string;
  displayText?: string;
};

type NominatimAddress = {
  house_number?: string;
  road?: string;
  pedestrian?: string;
  residential?: string;
  neighbourhood?: string;
  amenity?: string;
  suburb?: string;
  quarter?: string;
  city_district?: string;
  village?: string;
  town?: string;
  hamlet?: string;
  borough?: string;
  municipality?: string;
  city?: string;
  state?: string;
  province?: string;
  region?: string;
};

const PROVINCE_PREFIXES = ['thanh pho', 'tp', 'tinh'];
const WARD_PREFIXES = ['phuong', 'xa', 'thi tran', 'dac khu'];

const extractStreetLine = (addr?: NominatimAddress, displayName?: string): string | undefined => {
  if (addr) {
    const joined = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
    if (joined) return joined.slice(0, 240);
    const fallback = (
      addr.pedestrian ||
      addr.residential ||
      addr.neighbourhood ||
      addr.amenity ||
      ''
    ).trim();
    if (fallback) return fallback.slice(0, 240);
  }
  const firstPart = displayName?.split(',')[0]?.trim();
  return firstPart ? firstPart.slice(0, 240) : undefined;
};

export type ProviderFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const CATEGORY_SEARCH_TERM: Record<PlaceCategory, string> = {
  [PlaceCategory.CAFE]: 'quán cà phê',
  [PlaceCategory.LIBRARY]: 'thư viện',
  [PlaceCategory.COWORKING]: 'coworking space',
  [PlaceCategory.STUDY_ROOM]: 'không gian tự học',
  [PlaceCategory.OTHER]: 'không gian học tập',
};

const DEFAULT_OSM_BUCKETS: { term: string; category: PlaceCategory }[] = [
  { term: 'thư viện', category: PlaceCategory.LIBRARY },
  { term: 'quán cà phê', category: PlaceCategory.CAFE },
  { term: 'coworking', category: PlaceCategory.COWORKING },
];

const DEFAULT_WIKIDATA_BUCKETS: { term: string; category: PlaceCategory }[] = [
  { term: 'thư viện', category: PlaceCategory.LIBRARY },
  { term: 'coworking', category: PlaceCategory.COWORKING },
];

const DEFAULT_GOOGLE_TERM = 'quán cà phê học bài, thư viện, coworking space';

const resolveBaseTerm = (query: PlaceCandidatesSearchQueryDto): string =>
  query.q?.trim() || (query.category ? CATEGORY_SEARCH_TERM[query.category] : '');

const resolveAreaSuffix = (query: PlaceCandidatesSearchQueryDto): string =>
  [query.ward?.trim(), query.province?.trim()].filter(Boolean).join(', ');

const toBboxFromCenter = (lat: number, lng: number, radiusMeters: number): [number, number, number, number] => {
  const dLat = radiusMeters / 111_000;
  const dLng = radiusMeters / (111_000 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return [
    Number((lat - dLat).toFixed(5)),
    Number((lng - dLng).toFixed(5)),
    Number((lat + dLat).toFixed(5)),
    Number((lng + dLng).toFixed(5)),
  ];
};

const ALL_SEARCH_PROVIDERS: PlaceSearchProviderName[] = [
  'OVERPASS',
  'PHOTON',
  'OSM',
  'WIKIDATA',
  'GEOAPIFY',
  'GOONG',
  'GOOGLE_PLACES',
];

@Injectable()
export class PlaceProvidersService {
  private readonly logger = new Logger('PlaceProviders');
  private fetcher: ProviderFetchFn = (...args) => fetch(...args);
  private customFetcher = false;
  private readonly breaker = new ProviderCircuitBreaker(3, 60_000);
  private readonly cache: ComplianceCache<NormalizedExternalPlace[]>;
  private readonly wardGeoCache = new Map<
    string,
    { lat: number; lng: number; bbox?: [number, number, number, number]; expiresAt: number }
  >();
  private preferredOverpassIdx = 0;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly tokens: CandidateTokenService,
    @Optional() private readonly taxonomy?: TaxonomyService,
    @Optional()
    @InjectModel(PlaceEntity.name)
    private readonly placesModel?: Model<PlaceEntity>,
  ) {
    this.cache = new ComplianceCache<NormalizedExternalPlace[]>(
      this.config.placeProviders?.providerCacheTtlMs ?? 300_000,
      200,
    );
  }

  setFetcher(fn: ProviderFetchFn) {
    this.fetcher = fn;
    this.customFetcher = true;
    this.cache.clear();
    this.wardGeoCache.clear();
    this.breaker.reset();
    this.preferredOverpassIdx = 0;
  }

  /** Resolves exact center coordinates & bounding box for a selected VN ward (cached 24h in memory). */
  private async resolveWardGeo(
    ward: string,
    province?: string,
  ): Promise<{ lat: number; lng: number; bbox?: [number, number, number, number] } | undefined> {
    const key = normalizeSearchText(`${ward}|${province ?? ''}`);
    if (!key) return undefined;
    const cached = this.wardGeoCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return { lat: cached.lat, lng: cached.lng, bbox: cached.bbox };
    }

    const legacy = findLegacyAreaInQuery(ward);
    if (!this.shouldThrottleLive()) {
      return legacy ? { lat: legacy.lat, lng: legacy.lng } : undefined;
    }

    try {
      const base = (this.config.placeProviders?.osmNominatimUrl ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
      const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
      const qText = [ward.trim(), province?.trim(), 'Việt Nam'].filter(Boolean).join(', ');
      const params = new URLSearchParams({
        q: qText,
        format: 'jsonv2',
        countrycodes: 'vn',
        limit: '1',
      });
      const rows = await this.fetchJson<
        { lat: string; lon: string; boundingbox?: [string, string, string, string] }[]
      >('OSM', `${base}/search?${params.toString()}`, {
        headers: { 'User-Agent': ua, Accept: 'application/json' },
      }, 4500);

      const first = Array.isArray(rows) ? rows[0] : undefined;
      if (first && Number.isFinite(Number(first.lat)) && Number.isFinite(Number(first.lon))) {
        const lat = Number(first.lat);
        const lng = Number(first.lon);
        const bb = first.boundingbox;
        const bbox: [number, number, number, number] | undefined =
          bb && bb.length === 4 && bb.every(v => Number.isFinite(Number(v)))
            ? [Number(bb[0]), Number(bb[1]), Number(bb[2]), Number(bb[3])]
            : undefined;
        this.wardGeoCache.set(key, {
          lat,
          lng,
          bbox,
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        });
        return { lat, lng, bbox };
      }
    } catch {
      // Fall back cleanly to legacy center lookup if Nominatim is temporarily busy
    }

    if (legacy) {
      this.wardGeoCache.set(key, {
        lat: legacy.lat,
        lng: legacy.lng,
        expiresAt: Date.now() + 60 * 60 * 1000,
      });
      return { lat: legacy.lat, lng: legacy.lng };
    }
    return undefined;
  }

  private shouldThrottleLive(): boolean {
    return !this.customFetcher && this.config.nodeEnv !== 'test';
  }

  private isProviderConfigured(provider: PlaceSearchProviderName): boolean {
    const cfg = this.config.placeProviders;
    if (provider === 'GOOGLE_PLACES') return Boolean(cfg?.googlePlacesApiKey?.trim());
    if (provider === 'GEOAPIFY') return Boolean(cfg?.geoapifyApiKey?.trim());
    if (provider === 'GOONG') return Boolean(cfg?.goongApiKey?.trim());
    return true;
  }

  private getOverpassEndpoints(): string[] {
    const primary = this.config.placeProviders?.osmOverpassUrl ?? 'https://overpass-api.de/api/interpreter';
    const mirrors = this.config.placeProviders?.osmOverpassMirrors ?? [];
    const list = [primary, ...mirrors].filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx);
    if (this.preferredOverpassIdx > 0 && this.preferredOverpassIdx < list.length) {
      return [
        list[this.preferredOverpassIdx],
        ...list.filter((_, i) => i !== this.preferredOverpassIdx),
      ];
    }
    return list;
  }

  getProvidersHealth() {
    return ALL_SEARCH_PROVIDERS.map(provider =>
      this.breaker.getHealth(provider, this.isProviderConfigured(provider)),
    );
  }

  private async fetchJson<T>(
    provider: PlaceSearchProviderName,
    url: string,
    init: RequestInit = {},
    timeoutOverrideMs?: number,
  ): Promise<T> {
    if (!this.breaker.canRequest(provider)) {
      throw new UpstreamProviderError(
        'EXTERNAL_PROVIDER_UNAVAILABLE',
        503,
        `Nguồn ${PROVIDER_CATALOG[provider].label} đang tạm ngắt (circuit open) do lỗi liên tiếp.`,
        false,
      );
    }

    await this.breaker.waitRateLimit(provider, this.shouldThrottleLive());

    const timeoutMs = timeoutOverrideMs ?? this.config.placeProviders?.providerTimeoutMs ?? 9000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = Date.now();
    try {
      const res = await this.fetcher(url, { ...init, signal: controller.signal });
      const latency = Date.now() - start;
      if (res.status === 429) {
        const err = new UpstreamProviderError(
          'UPSTREAM_RATE_LIMITED',
          429,
          'Nguồn dữ liệu bên ngoài đang giới hạn tốc độ truy vấn. Vui lòng thử lại sau.',
          true,
        );
        this.breaker.recordFailure(provider, { status: 429, message: err.message }, latency);
        throw err;
      }
      if (res.status === 401 || res.status === 403) {
        const bodyText = await res.text().catch(() => '');
        const diag =
          provider === 'GOOGLE_PLACES'
            ? diagnoseGooglePlacesError(res.status, bodyText)
            : {
                message: `Nguồn ${PROVIDER_CATALOG[provider].label} từ chối truy cập (${res.status}).`,
                hint: `Kiểm tra API key và quyền truy cập của ${PROVIDER_CATALOG[provider].label} trong backend/.env.`,
              };
        const err = new UpstreamProviderError(
          'PROVIDER_PERMISSION_DENIED',
          res.status,
          diag.message,
          false,
          diag.hint,
        );
        this.breaker.recordFailure(
          provider,
          { status: res.status, message: diag.message, diagnosticHint: diag.hint },
          latency,
        );
        throw err;
      }
      if (!res.ok) {
        const retryable = res.status >= 500 || res.status === 408;
        const err = new UpstreamProviderError(
          'EXTERNAL_PROVIDER_UNAVAILABLE',
          503,
          `Nguồn ${PROVIDER_CATALOG[provider].label} phản hồi lỗi (${res.status}).`,
          retryable,
        );
        this.breaker.recordFailure(provider, { status: res.status, message: err.message }, latency);
        throw err;
      }
      const data = (await res.json()) as T;
      this.breaker.recordSuccess(provider, latency, res.status);
      return data;
    } catch (error) {
      if (error instanceof UpstreamProviderError) throw error;
      const latency = Date.now() - start;
      const isAbort = (error as Error)?.name === 'AbortError';
      const msg = isAbort
        ? `Quá thời gian chờ phản hồi từ ${PROVIDER_CATALOG[provider].label} (${timeoutMs}ms).`
        : `Không thể kết nối ${PROVIDER_CATALOG[provider].label}.`;
      const err = new UpstreamProviderError('EXTERNAL_PROVIDER_UNAVAILABLE', 503, msg, true);
      this.breaker.recordFailure(provider, { status: isAbort ? 504 : 503, message: msg }, latency);
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Resolves effective geographic center, provinceCode, and radius for a search query (supporting old/new VN names). */
  private resolveGeoContext(query: PlaceCandidatesSearchQueryDto): {
    lat?: number;
    lng?: number;
    provinceCode?: string;
    provinceName?: string;
    radiusMeters: number;
    explicitRadius: boolean;
  } {
    const legacyInQ = findLegacyAreaInQuery(query.q);
    const provFromCode = findProvinceByCode(query.provinceCode);
    const provFromName = resolveProvinceFromText(query.province);
    const provFromQ = !provFromCode && !provFromName ? resolveProvinceFromText(query.q) : undefined;
    const province = provFromCode ?? provFromName ?? (legacyInQ ? findProvinceByCode(legacyInQ.provinceCode) : provFromQ);

    const lat = query.lat ?? legacyInQ?.lat ?? province?.lat;
    const lng = query.lng ?? legacyInQ?.lng ?? province?.lng;
    const explicitRadius = query.radiusMeters !== undefined;
    const radiusMeters = query.radiusMeters ?? (legacyInQ ? 4000 : province?.defaultRadiusMeters ?? 6000);

    return {
      lat,
      lng,
      provinceCode: province?.code,
      provinceName: query.province ?? province?.name,
      radiusMeters,
      explicitRadius,
    };
  }

  /**
   * 1) OpenStreetMap Overpass API with multi-mirror failover, timeout, retry, and study-tag queries.
   * Returns dozens to hundreds of real named cafes, milk-tea shops, libraries, bookstores, coworking & study rooms.
   */
  async searchOverpass(
    query: PlaceCandidatesSearchQueryDto,
    radiusOverride?: number,
  ): Promise<NormalizedExternalPlace[]> {
    const geo = this.resolveGeoContext(query);
    const effectiveRadius = Math.min(radiusOverride ?? geo.radiusMeters, 25_000);
    const cacheKey = JSON.stringify({
      q: query.q ?? '',
      category: query.category ?? '',
      province: geo.provinceCode ?? '',
      ward: query.ward ?? '',
      lat: geo.lat ? Number(geo.lat.toFixed(3)) : '',
      lng: geo.lng ? Number(geo.lng.toFixed(3)) : '',
      r: effectiveRadius,
    });
    const cached = this.cache.get('OVERPASS', cacheKey);
    if (cached) return cached;

    if (!this.breaker.canRequest('OVERPASS')) {
      throw new UpstreamProviderError('EXTERNAL_PROVIDER_UNAVAILABLE', 503, 'Overpass tạm ngắt.', false);
    }

    // Build bounding boxes: target area (capped at 6km on initial scan for fast Overpass response) or 3 major VN hubs
    const bboxes: [number, number, number, number][] =
      geo.lat !== undefined && geo.lng !== undefined
        ? [toBboxFromCenter(geo.lat, geo.lng, Math.min(effectiveRadius, radiusOverride ? 12_000 : 6000))]
        : [
            toBboxFromCenter(21.0285, 105.8542, 4000), // Hà Nội
            toBboxFromCenter(10.7769, 106.7009, 4000), // TP.HCM
            toBboxFromCenter(16.0544, 108.2022, 4000), // Đà Nẵng
          ];

    const clausesForBbox = (b: [number, number, number, number]): string => {
      const box = `(${b[0]},${b[1]},${b[2]},${b[3]})`;
      switch (query.category) {
        case PlaceCategory.CAFE:
          return `node["amenity"="cafe"]["name"]${box};way["amenity"="cafe"]["name"]${box};node["shop"~"^(coffee|tea)$"]["name"]${box};`;
        case PlaceCategory.LIBRARY:
          return `node["amenity"="library"]["name"]${box};way["amenity"="library"]["name"]${box};node["shop"="books"]["name"]${box};`;
        case PlaceCategory.COWORKING:
          return `node["office"="coworking"]["name"]${box};way["office"="coworking"]["name"]${box};node["amenity"="coworking_space"]["name"]${box};`;
        case PlaceCategory.STUDY_ROOM:
          return `node["amenity"~"^(study_centre|library|coworking_space)$"]["name"]${box};way["amenity"~"^(study_centre|library)$"]["name"]${box};`;
        default:
          return `node["amenity"~"^(cafe|library|coworking_space|study_centre)$"]["name"]${box};node["office"="coworking"]["name"]${box};node["shop"="books"]["name"]${box};`;
      }
    };

    const overpassQl = `[out:json][timeout:8];(${bboxes.map(clausesForBbox).join('')});out center 200;`;
    const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
    const endpoints = this.getOverpassEndpoints();
    const allBaseEndpoints = [
      this.config.placeProviders?.osmOverpassUrl ?? 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
      ...(this.config.placeProviders?.osmOverpassMirrors ?? []),
    ];

    type OverpassResp = {
      elements?: {
        type: 'node' | 'way' | 'relation';
        id: number;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }[];
    };

    const queryMirror = async (
      url: string,
      signal: AbortSignal,
    ): Promise<{ data: OverpassResp; url: string; latency: number; status: number }> => {
      const start = Date.now();
      const res = await this.fetcher(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': ua,
          Accept: 'application/json',
        },
        body: `data=${encodeURIComponent(overpassQl)}`,
        signal,
      });
      const latency = Date.now() - start;
      if (res.status === 429) {
        throw new UpstreamProviderError('UPSTREAM_RATE_LIMITED', 429, 'Overpass rate-limited.', true);
      }
      if (!res.ok) {
        throw new UpstreamProviderError('EXTERNAL_PROVIDER_UNAVAILABLE', 503, `Overpass (${res.status})`, true);
      }
      return { data: (await res.json()) as OverpassResp, url, latency, status: res.status };
    };

    let data: OverpassResp | undefined;
    let lastErr: unknown;
    const perMirrorTimeout = Math.min(this.config.placeProviders?.providerTimeoutMs ?? 8000, 6500);

    // Race Overpass mirrors in parallel pairs (when live) so a congested primary mirror never stalls results
    const waveSize = this.shouldThrottleLive() ? 2 : 1;
    for (let i = 0; i < endpoints.length; i += waveSize) {
      const wave = endpoints.slice(i, i + waveSize);
      const controllers = wave.map(() => new AbortController());
      const timers = controllers.map(c => setTimeout(() => c.abort(), perMirrorTimeout));
      try {
        await this.breaker.waitRateLimit('OVERPASS', this.shouldThrottleLive());
        const winner = await Promise.any(
          wave.map((url, idx) => queryMirror(url, controllers[idx].signal)),
        );
        controllers.forEach(c => c.abort());
        data = winner.data;
        this.breaker.recordSuccess('OVERPASS', winner.latency, winner.status);
        const preferred = allBaseEndpoints.indexOf(winner.url);
        if (preferred >= 0) this.preferredOverpassIdx = preferred;
        break;
      } catch (err) {
        if (err instanceof AggregateError && err.errors.length > 0) {
          lastErr = err.errors[0];
        } else {
          lastErr = err;
        }
      } finally {
        timers.forEach(t => clearTimeout(t));
      }
    }

    if (!data) {
      const err =
        lastErr instanceof UpstreamProviderError
          ? lastErr
          : new UpstreamProviderError('EXTERNAL_PROVIDER_UNAVAILABLE', 503, 'Tất cả mirror Overpass đều quá tải hoặc hết thời gian chờ.', true);
      this.breaker.recordFailure('OVERPASS', { status: err.status, message: err.message });
      throw err;
    }

    const qNorm = normalizeSearchText(query.q ?? '');
    const wardNorm = stripVnPrefix(query.ward ?? '', WARD_PREFIXES);
    const items: NormalizedExternalPlace[] = [];

    for (const el of data.elements ?? []) {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (lat === undefined || lng === undefined || !isInVietnamBounds(lat, lng)) continue;
      const tags = el.tags ?? {};
      const name = normalizePlaceName(tags['name:vi'] || tags.name);
      if (!name || name.length < 2) continue;

      const classified = classifyStudyPlace({
        name,
        amenity: tags.amenity,
        office: tags.office,
        shop: tags.shop,
        cuisine: tags.cuisine,
        description: tags.description,
        fallbackCategory: query.category,
      });
      if (!classified) continue;

      const streetLine = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ').trim();
      const addrParts = [
        streetLine || tags['addr:full'],
        tags['addr:suburb'] || tags['addr:quarter'] || tags['addr:ward'],
        tags['addr:district'],
        tags['addr:city'] || tags['addr:province'] || geo.provinceName,
      ].filter(Boolean);
      const addressText = addrParts.join(', ').slice(0, 400) || undefined;

      // Filter by keyword (Vietnamese accented or accent-free) when user typed q
      if (qNorm) {
        const hay = normalizeSearchText(`${name} ${addressText ?? ''} ${classified.subcategory ?? ''}`);
        const tokens = qNorm.split(' ').filter(t => t.length >= 2);
        const intentTokens = detectStudyIntent(query.q, query.category).category === classified.category;
        const textMatch = tokens.length === 0 || tokens.some(t => hay.includes(t));
        if (!textMatch && !intentTokens) continue;
      }

      // If user selected a specific ward and OSM provided ward/suburb text, prefer matching ward
      if (wardNorm && addressText) {
        const addrNorm = normalizeSearchText(addressText);
        if (tags['addr:suburb'] || tags['addr:ward'] || tags['addr:quarter']) {
          if (!addrNorm.includes(wardNorm)) continue;
        }
      }

      const province =
        resolveProvinceFromText(tags['addr:city'] || tags['addr:province']) ??
        findProvinceByCode(geo.provinceCode) ??
        nearestProvinceByCoords(lat, lng);

      const hours = parseOsmOpeningHours(tags.opening_hours);
      const amenities = extractAmenitiesFromTags(tags);

      items.push({
        provider: PlaceOrigin.OSM,
        sourceEngine: 'OVERPASS',
        providerPlaceId: `${el.type}/${el.id}`,
        name,
        nameNormalized: normalizeSearchText(name),
        category: classified.category,
        subcategory: classified.subcategory,
        addressLine1: (streetLine || tags['addr:full'] || undefined)?.slice(0, 240),
        addressText,
        provinceCode: province?.code,
        location: { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
        phone: normalizeVietnamPhone(tags.phone || tags['contact:phone']),
        website: normalizeWebsiteUrl(tags.website || tags['contact:website']),
        openingHoursRaw: tags.opening_hours?.slice(0, 200),
        hours,
        amenities,
        description: tags.description?.slice(0, 500),
        wikidataId: tags.wikidata && /^Q\d+$/.test(tags.wikidata) ? tags.wikidata : undefined,
        sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
        licenseNotice: PROVIDER_CATALOG.OVERPASS.licenseNotice,
        storedFields: ['name', 'address', 'location', 'category', 'phone', 'website', 'hours', 'amenities'],
        bulkImportAllowed: true,
      });
    }

    this.cache.set('OVERPASS', cacheKey, items);
    return items;
  }

  /**
   * 2) Photon (Komoot OSM POI search) — fast Vietnamese name & address search with multi-bucket parallel fan-out.
   */
  private async fetchPhotonBucket(
    term: string,
    query: PlaceCandidatesSearchQueryDto,
    geo: ReturnType<PlaceProvidersService['resolveGeoContext']>,
    options: { osmTag?: string; fallbackCategory?: PlaceCategory; limit?: number } = {},
  ): Promise<NormalizedExternalPlace[]> {
    const base = (this.config.placeProviders?.photonApiUrl ?? 'https://photon.komoot.io').replace(/\/$/, '');
    const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
    const areaSuffix = resolveAreaSuffix(query);
    const searchQ = areaSuffix ? `${term} ${areaSuffix}` : term;

    const params = new URLSearchParams({
      q: searchQ,
      limit: String(options.limit ?? 50),
      bbox: '102.0,8.0,110.0,23.5',
    });
    if (geo.lat !== undefined && geo.lng !== undefined) {
      params.set('lat', String(geo.lat));
      params.set('lon', String(geo.lng));
    }
    if (options.osmTag) {
      params.append('osm_tag', options.osmTag);
    }

    type PhotonFeature = {
      geometry?: { coordinates?: [number, number] };
      properties?: {
        osm_type?: string;
        osm_id?: number;
        osm_key?: string;
        osm_value?: string;
        name?: string;
        housenumber?: string;
        street?: string;
        district?: string;
        locality?: string;
        city?: string;
        state?: string;
        countrycode?: string;
      };
    };

    const res = await this.fetchJson<{ features?: PhotonFeature[] }>(
      'PHOTON',
      `${base}/api/?${params.toString()}`,
      { headers: { 'User-Agent': ua, Accept: 'application/json' } },
    );

    const osmTypeMap: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };
    const items: NormalizedExternalPlace[] = [];

    for (const f of res.features ?? []) {
      const coords = f.geometry?.coordinates;
      const p = f.properties;
      if (!coords || coords.length < 2 || !p?.name) continue;
      const [lng, lat] = coords;
      if (!isInVietnamBounds(lat, lng)) continue;
      if (p.countrycode && p.countrycode.toUpperCase() !== 'VN') continue;

      const name = normalizePlaceName(p.name);
      if (!name || name.length < 2) continue;

      const classified = classifyStudyPlace({
        name,
        amenity: p.osm_key === 'amenity' ? p.osm_value : undefined,
        office: p.osm_key === 'office' ? p.osm_value : undefined,
        shop: p.osm_key === 'shop' ? p.osm_value : undefined,
        fallbackCategory:
          query.category ?? options.fallbackCategory ?? (query.q ? PlaceCategory.OTHER : undefined),
      });
      if (!classified) continue;

      const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
      const addressText = [streetLine, p.locality || p.district, p.city || p.state, 'Việt Nam']
        .filter(Boolean)
        .join(', ')
        .slice(0, 400);
      const osmType = osmTypeMap[p.osm_type ?? ''] ?? 'node';
      const osmId = p.osm_id ? `${osmType}/${p.osm_id}` : `photon/${lat.toFixed(5)},${lng.toFixed(5)}`;
      const province =
        resolveProvinceFromText(p.city || p.state) ??
        findProvinceByCode(geo.provinceCode) ??
        nearestProvinceByCoords(lat, lng);

      // Keep province-scoped searches tight when Photon returns distant Vietnamese cities
      if (geo.provinceCode && province && province.code !== geo.provinceCode) {
        if (geo.lat !== undefined && geo.lng !== undefined) {
          const dist = haversineMeters(geo.lat, geo.lng, lat, lng);
          if (dist > 35_000) continue;
        }
      }

      items.push({
        provider: PlaceOrigin.OSM,
        sourceEngine: 'PHOTON',
        providerPlaceId: osmId,
        name,
        nameNormalized: normalizeSearchText(name),
        category: classified.category,
        subcategory: classified.subcategory,
        addressLine1: streetLine || undefined,
        addressText: addressText || undefined,
        provinceCode: province?.code,
        location: { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
        amenities: [],
        sourceUrl: p.osm_id ? `https://www.openstreetmap.org/${osmType}/${p.osm_id}` : undefined,
        licenseNotice: PROVIDER_CATALOG.PHOTON.licenseNotice,
        storedFields: ['name', 'address', 'location', 'category'],
        bulkImportAllowed: true,
      });
    }
    return items;
  }

  async searchPhoton(query: PlaceCandidatesSearchQueryDto): Promise<NormalizedExternalPlace[]> {
    const geo = this.resolveGeoContext(query);
    const cacheKey = JSON.stringify({
      q: query.q ?? '',
      category: query.category ?? '',
      province: geo.provinceCode ?? '',
      ward: query.ward ?? '',
    });
    const cached = this.cache.get('PHOTON', cacheKey);
    if (cached) return cached;

    type BucketSpec = { term: string; osmTag?: string; fallbackCategory?: PlaceCategory; limit?: number };
    let buckets: BucketSpec[];

    if (query.q?.trim()) {
      const osmTag =
        query.category === PlaceCategory.CAFE
          ? 'amenity:cafe'
          : query.category === PlaceCategory.LIBRARY
            ? 'amenity:library'
            : query.category === PlaceCategory.COWORKING
              ? 'office:coworking'
              : undefined;
      buckets = [{ term: query.q.trim(), osmTag, fallbackCategory: query.category, limit: 50 }];
    } else if (!this.shouldThrottleLive()) {
      // Keep unit test calls deterministic (1 bucket)
      buckets = [{ term: detectStudyIntent(undefined, query.category).osmQueries[0] || 'cafe', limit: 30 }];
    } else if (query.category === PlaceCategory.CAFE) {
      buckets = [
        { term: 'cafe', osmTag: 'amenity:cafe', fallbackCategory: PlaceCategory.CAFE, limit: 50 },
        { term: 'coffee', osmTag: 'amenity:cafe', fallbackCategory: PlaceCategory.CAFE, limit: 50 },
        { term: 'cà phê', osmTag: 'amenity:cafe', fallbackCategory: PlaceCategory.CAFE, limit: 40 },
        { term: 'trà sữa', fallbackCategory: PlaceCategory.CAFE, limit: 35 },
      ];
    } else if (query.category === PlaceCategory.LIBRARY) {
      buckets = [
        { term: 'thư viện', osmTag: 'amenity:library', fallbackCategory: PlaceCategory.LIBRARY, limit: 40 },
        { term: 'nhà sách', osmTag: 'shop:books', fallbackCategory: PlaceCategory.LIBRARY, limit: 40 },
      ];
    } else if (query.category === PlaceCategory.COWORKING) {
      buckets = [
        { term: 'coworking', fallbackCategory: PlaceCategory.COWORKING, limit: 40 },
        { term: 'working space', fallbackCategory: PlaceCategory.COWORKING, limit: 30 },
      ];
    } else if (query.category === PlaceCategory.STUDY_ROOM) {
      buckets = [
        { term: 'study', fallbackCategory: PlaceCategory.STUDY_ROOM, limit: 30 },
        { term: 'thư viện', osmTag: 'amenity:library', fallbackCategory: PlaceCategory.LIBRARY, limit: 30 },
      ];
    } else {
      // Default browse: maximize real VN coverage across cafes, milk tea, libraries, bookstores & coworking (< 1s!)
      buckets = [
        { term: 'cafe', osmTag: 'amenity:cafe', fallbackCategory: PlaceCategory.CAFE, limit: 50 },
        { term: 'coffee', osmTag: 'amenity:cafe', fallbackCategory: PlaceCategory.CAFE, limit: 50 },
        { term: 'trà sữa', fallbackCategory: PlaceCategory.CAFE, limit: 30 },
        { term: 'thư viện', osmTag: 'amenity:library', fallbackCategory: PlaceCategory.LIBRARY, limit: 30 },
        { term: 'nhà sách', osmTag: 'shop:books', fallbackCategory: PlaceCategory.LIBRARY, limit: 30 },
        { term: 'coworking', fallbackCategory: PlaceCategory.COWORKING, limit: 30 },
      ];
    }

    const settled = await runWithConcurrency(
      buckets.map(b => () => this.fetchPhotonBucket(b.term, query, geo, b)),
      3,
    );
    const groups: NormalizedExternalPlace[][] = [];
    let lastError: UpstreamProviderError | undefined;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') groups.push(outcome.value);
      else if (outcome.reason instanceof UpstreamProviderError) lastError = outcome.reason;
    }

    const { items } = deduplicateAndEnrichCandidates(groups);
    if (items.length === 0 && lastError) throw lastError;
    if (items.length > 0) this.cache.set('PHOTON', cacheKey, items);
    return items;
  }

  /**
   * 3) OpenStreetMap Nominatim — search fallback + primary geocoder/reverse-geocoder (strict 1 req/sec policy).
   */
  private async fetchOsmSingle(
    term: string,
    query: PlaceCandidatesSearchQueryDto,
    fallbackCategory?: PlaceCategory,
    limit = 20,
  ): Promise<NormalizedExternalPlace[]> {
    const base = (this.config.placeProviders?.osmNominatimUrl ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
    const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
    const areaSuffix = resolveAreaSuffix(query);
    const searchQ = areaSuffix ? `${term}, ${areaSuffix}` : term;
    const params = new URLSearchParams({
      q: searchQ,
      format: 'jsonv2',
      addressdetails: '1',
      countrycodes: 'vn',
      limit: String(limit),
    });
    if (query.lat !== undefined && query.lng !== undefined) {
      const d = (query.radiusMeters ?? 12_000) / 111_000;
      params.set('viewbox', `${query.lng - d},${query.lat + d},${query.lng + d},${query.lat - d}`);
      if (query.radiusMeters !== undefined && !query.ward) {
        params.set('bounded', '1');
      }
    }

    const rows = await this.fetchJson<
      {
        osm_type?: string;
        osm_id?: number | string;
        display_name?: string;
        name?: string;
        type?: string;
        category?: string;
        lat: string;
        lon: string;
        address?: NominatimAddress;
      }[]
    >('OSM', `${base}/search?${params.toString()}`, {
      headers: { 'User-Agent': ua, Accept: 'application/json' },
    });

    const items: NormalizedExternalPlace[] = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      const lat = Number(r.lat);
      const lng = Number(r.lon);
      if (!isInVietnamBounds(lat, lng)) continue;
      const name = normalizePlaceName(r.name || r.display_name?.split(',')[0] || term);
      if (!name) continue;
      const classified = classifyStudyPlace({
        name,
        amenity: r.type,
        description: r.category,
        fallbackCategory: query.category ?? fallbackCategory ?? PlaceCategory.OTHER,
      });
      if (!classified) continue;
      const osmId = `${r.osm_type ?? 'node'}/${r.osm_id ?? ''}`;
      const province =
        resolveProvinceFromText(r.address?.city || r.address?.state || r.address?.province) ??
        resolveProvinceFromText(query.province) ??
        nearestProvinceByCoords(lat, lng);
      items.push({
        provider: PlaceOrigin.OSM,
        sourceEngine: 'OSM',
        providerPlaceId: osmId,
        name,
        nameNormalized: normalizeSearchText(name),
        category: classified.category,
        subcategory: classified.subcategory,
        addressLine1: extractStreetLine(r.address, r.display_name),
        addressText: r.display_name?.slice(0, 400),
        provinceCode: province?.code,
        location: { lat, lng },
        amenities: [],
        sourceUrl: r.osm_type && r.osm_id ? `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}` : undefined,
        licenseNotice: PROVIDER_CATALOG.OSM.licenseNotice,
        storedFields: ['name', 'address', 'location', 'category'],
        bulkImportAllowed: true,
      });
    }
    return items;
  }

  async searchOsm(query: PlaceCandidatesSearchQueryDto): Promise<NormalizedExternalPlace[]> {
    const cacheKey = JSON.stringify({
      q: query.q ?? '',
      category: query.category ?? '',
      province: query.province ?? '',
      ward: query.ward ?? '',
      lat: query.lat ?? '',
      lng: query.lng ?? '',
      r: query.radiusMeters ?? '',
    });
    const cached = this.cache.get('OSM', cacheKey);
    if (cached) return cached;

    const baseTerm = resolveBaseTerm(query);
    if (baseTerm) {
      const items = await this.fetchOsmSingle(baseTerm, query, query.category, 20);
      this.cache.set('OSM', cacheKey, items);
      return items;
    }

    const groups: NormalizedExternalPlace[][] = [];
    let lastError: UpstreamProviderError | undefined;
    for (const bucket of DEFAULT_OSM_BUCKETS) {
      try {
        groups.push(await this.fetchOsmSingle(bucket.term, query, bucket.category, 10));
      } catch (err) {
        if (err instanceof UpstreamProviderError) lastError = err;
        this.logger.warn(`OSM default bucket "${bucket.term}" failed: ${(err as Error)?.message}`);
      }
    }
    const { items } = deduplicateAndEnrichCandidates(groups);
    if (items.length === 0 && lastError) throw lastError;
    if (items.length > 0) this.cache.set('OSM', cacheKey, items);
    return items;
  }

  /**
   * 4) Wikidata — Vietnamese study landmarks + entity enrichment for OSM POIs carrying `wikidata` tags.
   */
  private async fetchWikidataSingle(
    term: string,
    query: PlaceCandidatesSearchQueryDto,
    fallbackCategory?: PlaceCategory,
    limit = 8,
  ): Promise<NormalizedExternalPlace[]> {
    const api = this.config.placeProviders?.wikidataApiUrl ?? 'https://www.wikidata.org/w/api.php';
    const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
    const areaSuffix = resolveAreaSuffix(query);
    const searchTerm = areaSuffix ? `${term} ${areaSuffix}` : `${term} Việt Nam`;
    const searchParams = new URLSearchParams({
      action: 'wbsearchentities',
      search: searchTerm,
      language: 'vi',
      uselang: 'vi',
      format: 'json',
      limit: String(limit),
    });
    const searchRes = await this.fetchJson<{
      search?: { id: string; label?: string; description?: string; concepturi?: string }[];
    }>('WIKIDATA', `${api}?${searchParams.toString()}`, { headers: { 'User-Agent': ua } });

    const hits = searchRes.search ?? [];
    if (hits.length === 0) return [];

    const entitiesParams = new URLSearchParams({
      action: 'wbgetentities',
      ids: hits.map(h => h.id).join('|'),
      props: 'claims|labels|descriptions',
      languages: 'vi|en',
      format: 'json',
    });
    const entitiesRes = await this.fetchJson<{
      entities?: Record<
        string,
        {
          claims?: {
            P625?: { mainsnak?: { datavalue?: { value?: { latitude?: number; longitude?: number } } } }[];
            P856?: { mainsnak?: { datavalue?: { value?: string } } }[];
            P18?: { mainsnak?: { datavalue?: { value?: string } } }[];
          };
        }
      >;
    }>('WIKIDATA', `${api}?${entitiesParams.toString()}`, { headers: { 'User-Agent': ua } });

    const results: NormalizedExternalPlace[] = [];
    for (const hit of hits) {
      const entity = entitiesRes.entities?.[hit.id];
      const coord = entity?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
      if (
        typeof coord?.latitude !== 'number' ||
        typeof coord?.longitude !== 'number' ||
        !isInVietnamBounds(coord.latitude, coord.longitude)
      ) {
        continue;
      }
      const name = normalizePlaceName(hit.label ?? hit.id);
      const classified = classifyStudyPlace({
        name,
        description: hit.description,
        fallbackCategory: query.category ?? fallbackCategory ?? PlaceCategory.LIBRARY,
      });
      if (!classified) continue;

      const website = normalizeWebsiteUrl(entity?.claims?.P856?.[0]?.mainsnak?.datavalue?.value);
      const rawImage = entity?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      const imageUrl = rawImage
        ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(rawImage.replace(/ /g, '_'))}?width=800`
        : undefined;
      const province = nearestProvinceByCoords(coord.latitude, coord.longitude);

      results.push({
        provider: PlaceOrigin.WIKIDATA,
        sourceEngine: 'WIKIDATA',
        providerPlaceId: hit.id,
        name,
        nameNormalized: normalizeSearchText(name),
        category: classified.category,
        subcategory: classified.subcategory,
        addressText: hit.description?.slice(0, 400),
        description: hit.description?.slice(0, 400),
        provinceCode: province?.code,
        location: { lat: coord.latitude, lng: coord.longitude },
        website,
        imageUrl,
        amenities: [],
        wikidataId: hit.id,
        sourceUrl: hit.concepturi ?? `https://www.wikidata.org/wiki/${hit.id}`,
        licenseNotice: PROVIDER_CATALOG.WIKIDATA.licenseNotice,
        storedFields: ['name', 'location', 'website', 'description', 'sourceUrl'],
        bulkImportAllowed: true,
      });
    }
    return results;
  }

  async searchWikidata(query: PlaceCandidatesSearchQueryDto): Promise<NormalizedExternalPlace[]> {
    const cacheKey = JSON.stringify({
      q: query.q ?? '',
      category: query.category ?? '',
      province: query.province ?? '',
      ward: query.ward ?? '',
    });
    const cached = this.cache.get('WIKIDATA', cacheKey);
    if (cached) return cached;

    const baseTerm = resolveBaseTerm(query);
    if (baseTerm) {
      const items = await this.fetchWikidataSingle(baseTerm, query, query.category, 8);
      this.cache.set('WIKIDATA', cacheKey, items);
      return items;
    }

    const settled = await Promise.allSettled(
      DEFAULT_WIKIDATA_BUCKETS.map(b => this.fetchWikidataSingle(b.term, query, b.category, 6)),
    );
    const groups: NormalizedExternalPlace[][] = [];
    let lastError: UpstreamProviderError | undefined;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') groups.push(outcome.value);
      else if (outcome.reason instanceof UpstreamProviderError) lastError = outcome.reason;
    }
    const { items } = deduplicateAndEnrichCandidates(groups);
    if (items.length === 0 && lastError) throw lastError;
    if (items.length > 0) this.cache.set('WIKIDATA', cacheKey, items);
    return items;
  }

  /** Enriches OSM/Overpass places that carry a `wikidata` Q-ID with website, image, and description from Wikidata. */
  private async enrichItemsWithWikidata(items: NormalizedExternalPlace[]): Promise<void> {
    const qids = [...new Set(items.map(i => i.wikidataId).filter((id): id is string => Boolean(id)))].slice(0, 20);
    if (qids.length === 0 || !this.breaker.canRequest('WIKIDATA')) return;
    try {
      const api = this.config.placeProviders?.wikidataApiUrl ?? 'https://www.wikidata.org/w/api.php';
      const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
      const params = new URLSearchParams({
        action: 'wbgetentities',
        ids: qids.join('|'),
        props: 'claims|descriptions',
        languages: 'vi|en',
        format: 'json',
      });
      const res = await this.fetchJson<{
        entities?: Record<
          string,
          {
            descriptions?: { vi?: { value?: string }; en?: { value?: string } };
            claims?: {
              P856?: { mainsnak?: { datavalue?: { value?: string } } }[];
              P18?: { mainsnak?: { datavalue?: { value?: string } } }[];
            };
          }
        >;
      }>('WIKIDATA', `${api}?${params.toString()}`, { headers: { 'User-Agent': ua } }, 4000);

      for (const item of items) {
        if (!item.wikidataId) continue;
        const entity = res.entities?.[item.wikidataId];
        if (!entity) continue;
        if (!item.website) {
          item.website = normalizeWebsiteUrl(entity.claims?.P856?.[0]?.mainsnak?.datavalue?.value);
        }
        if (!item.description) {
          item.description = (entity.descriptions?.vi?.value || entity.descriptions?.en?.value)?.slice(0, 400);
        }
        if (!item.imageUrl) {
          const rawImg = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
          if (rawImg) {
            item.imageUrl = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(rawImg.replace(/ /g, '_'))}?width=800`;
          }
        }
      }
    } catch {
      // Enrichment is strictly best-effort and never breaks search
    }
  }

  /**
   * 5) Geoapify Places API v2 — high-volume structured OSM/POI search (up to 100 real venues per region call).
   */
  private async fetchGeoapifyRegion(
    apiKey: string,
    query: PlaceCandidatesSearchQueryDto,
    geo: { lat?: number; lng?: number; provinceCode?: string },
    radiusMeters: number,
    limit: number,
  ): Promise<NormalizedExternalPlace[]> {
    const intent = detectStudyIntent(query.q, query.category);
    const params = new URLSearchParams({
      categories: intent.geoapifyCategories.join(','),
      lang: 'vi',
      limit: String(limit),
      apiKey,
    });

    // Only pass Geoapify `name=` when user typed an actual venue keyword (not solely a district/province name)
    const qTrim = query.q?.trim();
    if (qTrim) {
      const isPureArea =
        Boolean(findLegacyAreaInQuery(qTrim) || resolveProvinceFromText(qTrim)) &&
        normalizeSearchText(qTrim).split(' ').length <= 3;
      if (!isPureArea) {
        params.set('name', qTrim);
      }
    }

    if (geo.lat !== undefined && geo.lng !== undefined) {
      params.set('filter', `circle:${geo.lng},${geo.lat},${radiusMeters}`);
      params.set('bias', `proximity:${geo.lng},${geo.lat}`);
    } else {
      params.set('filter', 'rect:102.0,8.0,110.0,23.5');
    }

    type GeoapifyFeature = {
      properties?: {
        place_id?: string;
        name?: string;
        formatted?: string;
        address_line1?: string;
        city?: string;
        state?: string;
        lat?: number;
        lon?: number;
        categories?: string[];
        website?: string;
        opening_hours?: string;
        contact?: { phone?: string };
        datasource?: { raw?: Record<string, string> };
      };
    };

    const res = await this.fetchJson<{ features?: GeoapifyFeature[] }>(
      'GEOAPIFY',
      `https://api.geoapify.com/v2/places?${params.toString()}`,
      { headers: { Accept: 'application/json' } },
    );

    const items: NormalizedExternalPlace[] = [];
    for (const f of res.features ?? []) {
      const p = f.properties;
      if (!p?.name || typeof p.lat !== 'number' || typeof p.lon !== 'number') continue;
      if (!isInVietnamBounds(p.lat, p.lon)) continue;
      const name = normalizePlaceName(p.name);
      if (!name) continue;
      const classified = classifyStudyPlace({
        name,
        categories: p.categories,
        fallbackCategory: query.category ?? PlaceCategory.CAFE,
      });
      if (!classified) continue;

      const raw = p.datasource?.raw ?? {};
      const province =
        resolveProvinceFromText(p.city || p.state) ??
        findProvinceByCode(geo.provinceCode) ??
        nearestProvinceByCoords(p.lat, p.lon);

      items.push({
        provider: PlaceOrigin.GEOAPIFY,
        sourceEngine: 'GEOAPIFY',
        providerPlaceId: p.place_id ?? `geoapify/${p.lat.toFixed(5)},${p.lon.toFixed(5)}`,
        name,
        nameNormalized: normalizeSearchText(name),
        category: classified.category,
        subcategory: classified.subcategory,
        addressLine1: p.address_line1?.slice(0, 240),
        addressText: p.formatted?.slice(0, 400),
        provinceCode: province?.code,
        location: { lat: p.lat, lng: p.lon },
        phone: normalizeVietnamPhone(p.contact?.phone || raw.phone || raw['contact:phone']),
        website: normalizeWebsiteUrl(p.website || raw.website || raw['contact:website']),
        openingHoursRaw: (p.opening_hours || raw.opening_hours)?.slice(0, 200),
        hours: parseOsmOpeningHours(p.opening_hours || raw.opening_hours),
        amenities: extractAmenitiesFromTags(raw),
        wikidataId: raw.wikidata && /^Q\d+$/.test(raw.wikidata) ? raw.wikidata : undefined,
        licenseNotice: PROVIDER_CATALOG.GEOAPIFY.licenseNotice,
        storedFields: ['name', 'address', 'location', 'category', 'phone', 'website', 'hours', 'amenities'],
        bulkImportAllowed: true,
      });
    }
    return items;
  }

  async searchGeoapify(
    query: PlaceCandidatesSearchQueryDto,
    radiusOverride?: number,
  ): Promise<NormalizedExternalPlace[]> {
    const apiKey = this.config.placeProviders?.geoapifyApiKey?.trim();
    if (!apiKey) return [];

    const geo = this.resolveGeoContext(query);
    const effectiveRadius = Math.min(radiusOverride ?? geo.radiusMeters, 25_000);
    const cacheKey = JSON.stringify({
      q: query.q ?? '',
      category: query.category ?? '',
      province: geo.provinceCode ?? '',
      ward: query.ward ?? '',
      lat: geo.lat ? Number(geo.lat.toFixed(3)) : '',
      lng: geo.lng ? Number(geo.lng.toFixed(3)) : '',
      r: effectiveRadius,
    });
    const cached = this.cache.get('GEOAPIFY', cacheKey);
    if (cached) return cached;

    let items: NormalizedExternalPlace[];
    if (geo.lat !== undefined && geo.lng !== undefined) {
      items = await this.fetchGeoapifyRegion(apiKey, query, geo, effectiveRadius, 100);
    } else if (this.shouldThrottleLive()) {
      // Nationwide default browse: fetch Vietnam's 3 major student hubs in parallel (up to 160 real places!)
      const hubs = [
        { lat: 21.0285, lng: 105.8542, provinceCode: '01', limit: 60 },
        { lat: 10.7769, lng: 106.7009, provinceCode: '79', limit: 60 },
        { lat: 16.0544, lng: 108.2022, provinceCode: '48', limit: 40 },
      ];
      const settled = await runWithConcurrency(
        hubs.map(h => () => this.fetchGeoapifyRegion(apiKey, query, h, 8000, h.limit)),
        3,
      );
      const groups: NormalizedExternalPlace[][] = [];
      for (const s of settled) {
        if (s.status === 'fulfilled') groups.push(s.value);
      }
      items = deduplicateAndEnrichCandidates(groups).items;
    } else {
      items = await this.fetchGeoapifyRegion(apiKey, query, geo, effectiveRadius, 100);
    }

    if (items.length > 0) this.cache.set('GEOAPIFY', cacheKey, items);
    return items;
  }

  /**
   * 6) Goong Maps Vietnam Places API — deep Vietnam street/alley/cafe coverage.
   */
  async searchGoong(
    query: PlaceCandidatesSearchQueryDto,
    radiusOverride?: number,
  ): Promise<NormalizedExternalPlace[]> {
    const apiKey = this.config.placeProviders?.goongApiKey?.trim();
    if (!apiKey) return [];

    const geo = this.resolveGeoContext(query);
    const effectiveRadiusKm = Math.max(1, Math.min(Math.round((radiusOverride ?? geo.radiusMeters) / 1000), 50));
    const baseTerm = resolveBaseTerm(query) || 'quán cà phê';
    const areaSuffix = resolveAreaSuffix(query);
    const input = areaSuffix ? `${baseTerm} ${areaSuffix}` : baseTerm;

    const cacheKey = JSON.stringify({
      input,
      lat: geo.lat ? Number(geo.lat.toFixed(3)) : '',
      lng: geo.lng ? Number(geo.lng.toFixed(3)) : '',
      r: effectiveRadiusKm,
    });
    const cached = this.cache.get('GOONG', cacheKey);
    if (cached) return cached;

    const params = new URLSearchParams({
      api_key: apiKey,
      input,
      limit: '15',
      radius: String(effectiveRadiusKm),
    });
    if (geo.lat !== undefined && geo.lng !== undefined) {
      params.set('location', `${geo.lat},${geo.lng}`);
    }

    type GoongAutoRes = {
      predictions?: {
        place_id: string;
        description?: string;
        structured_formatting?: { main_text?: string; secondary_text?: string };
      }[];
    };

    const auto = await this.fetchJson<GoongAutoRes>(
      'GOONG',
      `https://rsapi.goong.io/Place/AutoComplete?${params.toString()}`,
    );
    const predictions = (auto.predictions ?? []).slice(0, 10);
    if (predictions.length === 0) return [];

    type GoongDetailRes = {
      result?: {
        place_id: string;
        name?: string;
        formatted_address?: string;
        geometry?: { location?: { lat: number; lng: number } };
        compound?: { province?: string; commune?: string };
      };
    };

    const detailTasks = predictions.map(pred => async () => {
      const dParams = new URLSearchParams({ api_key: apiKey, place_id: pred.place_id });
      const detail = await this.fetchJson<GoongDetailRes>(
        'GOONG',
        `https://rsapi.goong.io/Place/Detail?${dParams.toString()}`,
      );
      return { pred, detail: detail.result };
    });

    const settled = await runWithConcurrency(detailTasks, 3);
    const items: NormalizedExternalPlace[] = [];

    for (const outcome of settled) {
      if (outcome.status !== 'fulfilled') continue;
      const { pred, detail } = outcome.value;
      const loc = detail?.geometry?.location;
      if (!loc || !isInVietnamBounds(loc.lat, loc.lng)) continue;
      const name = normalizePlaceName(
        detail?.name || pred.structured_formatting?.main_text || pred.description?.split(',')[0],
      );
      if (!name) continue;
      const classified = classifyStudyPlace({
        name,
        description: detail?.formatted_address || pred.description,
        fallbackCategory: query.category ?? PlaceCategory.CAFE,
      });
      if (!classified) continue;

      const province =
        resolveProvinceFromText(detail?.compound?.province || detail?.formatted_address) ??
        findProvinceByCode(geo.provinceCode) ??
        nearestProvinceByCoords(loc.lat, loc.lng);

      items.push({
        provider: PlaceOrigin.GOONG,
        sourceEngine: 'GOONG',
        providerPlaceId: detail?.place_id ?? pred.place_id,
        name,
        nameNormalized: normalizeSearchText(name),
        category: classified.category,
        subcategory: classified.subcategory,
        addressLine1: detail?.formatted_address?.split(',')[0]?.trim()?.slice(0, 240),
        addressText: (detail?.formatted_address || pred.description)?.slice(0, 400),
        provinceCode: province?.code,
        location: { lat: loc.lat, lng: loc.lng },
        amenities: [],
        licenseNotice: PROVIDER_CATALOG.GOONG.licenseNotice,
        storedFields: ['name', 'address', 'location', 'category'],
        bulkImportAllowed: true,
      });
    }

    this.cache.set('GOONG', cacheKey, items);
    return items;
  }

  /**
   * 7) Google Places API (New) — STRICT TOS compliance: NO caching, NO bulk DB scraping, full 403/429 diagnostics.
   */
  async searchGooglePlaces(
    query: PlaceCandidatesSearchQueryDto,
    radiusOverride?: number,
  ): Promise<NormalizedExternalPlace[]> {
    const apiKey = this.config.placeProviders?.googlePlacesApiKey;
    if (!apiKey) return [];

    const geo = this.resolveGeoContext(query);
    const baseTerm = resolveBaseTerm(query) || DEFAULT_GOOGLE_TERM;
    const area = resolveAreaSuffix(query);
    const textQuery = area ? `${baseTerm}, ${area}` : baseTerm;

    const res = await this.fetchJson<{
      places?: {
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude: number; longitude: number };
        googleMapsUri?: string;
        primaryType?: string;
        nationalPhoneNumber?: string;
        websiteUri?: string;
      }[];
    }>('GOOGLE_PLACES', 'https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        // Valid Places API (New) FieldMask covering essentials without Enterprise Atmosphere pricing bloat
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryType,places.nationalPhoneNumber,places.websiteUri',
      },
      body: JSON.stringify({
        textQuery,
        languageCode: 'vi',
        regionCode: 'VN',
        maxResultCount: 20,
        ...(geo.lat !== undefined && geo.lng !== undefined
          ? {
              locationBias: {
                circle: {
                  center: { latitude: geo.lat, longitude: geo.lng },
                  radius: Math.min(radiusOverride ?? geo.radiusMeters, 50_000),
                },
              },
            }
          : {}),
      }),
    });

    // Strict Google Places TOS: never cache; store only providerPlaceId + link attribution; bulkImportAllowed=false
    const items: NormalizedExternalPlace[] = [];
    for (const p of res.places ?? []) {
      if (!p.location || typeof p.location.latitude !== 'number') continue;
      if (!isInVietnamBounds(p.location.latitude, p.location.longitude)) continue;
      const name = normalizePlaceName(p.displayName?.text ?? baseTerm);
      if (!name) continue;
      const classified = classifyStudyPlace({
        name,
        amenity: p.primaryType,
        fallbackCategory: query.category ?? PlaceCategory.CAFE,
      });
      if (!classified) continue;

      const province =
        resolveProvinceFromText(p.formattedAddress) ??
        findProvinceByCode(geo.provinceCode) ??
        nearestProvinceByCoords(p.location.latitude, p.location.longitude);

      items.push({
        provider: PlaceOrigin.GOOGLE_PLACES,
        sourceEngine: 'GOOGLE_PLACES',
        providerPlaceId: p.id,
        name,
        nameNormalized: normalizeSearchText(name),
        category: classified.category,
        subcategory: classified.subcategory,
        addressLine1: p.formattedAddress?.split(',')[0]?.trim()?.slice(0, 240),
        addressText: p.formattedAddress?.slice(0, 400),
        provinceCode: province?.code,
        location: { lat: p.location.latitude, lng: p.location.longitude },
        phone: normalizeVietnamPhone(p.nationalPhoneNumber),
        website: normalizeWebsiteUrl(p.websiteUri),
        amenities: [],
        sourceUrl: p.googleMapsUri,
        licenseNotice: PROVIDER_CATALOG.GOOGLE_PLACES.licenseNotice,
        storedFields: ['providerPlaceId', 'sourceUrl'],
        bulkImportAllowed: false,
      });
    }
    return items;
  }

  /** Annotates external candidates with existing internal DB matches so admin sees duplicates before importing. */
  private async annotateExistingDbMatches(
    items: NormalizedExternalPlace[],
  ): Promise<Map<NormalizedExternalPlace, { placeId: string; score: number }>> {
    const matchMap = new Map<NormalizedExternalPlace, { placeId: string; score: number }>();
    if (!this.placesModel || items.length === 0) return matchMap;

    try {
      const lats = items.map(i => i.location.lat);
      const lngs = items.map(i => i.location.lng);
      const minLat = Math.min(...lats) - 0.003;
      const maxLat = Math.max(...lats) + 0.003;
      const minLng = Math.min(...lngs) - 0.003;
      const maxLng = Math.max(...lngs) + 0.003;

      const existingDocs = await this.placesModel
        .find({
          status: { $ne: PlaceStatus.DELETED },
          location: {
            $geoWithin: {
              $box: [
                [minLng, minLat],
                [maxLng, maxLat],
              ],
            },
          },
        })
        .select('_id name address location sources phone')
        .limit(400)
        .lean();

      if (existingDocs.length === 0) return matchMap;

      for (const item of items) {
        for (const doc of existingDocs) {
          const ev = evaluateDuplicatePair(
            {
              provider: item.provider,
              providerPlaceId: item.providerPlaceId,
              name: item.name,
              addressText: item.addressText,
              location: item.location,
              phone: item.phone,
            },
            {
              sources: doc.sources,
              name: doc.name,
              addressText: doc.address?.displayText ?? doc.address?.line1,
              location: {
                lat: doc.location.coordinates[1],
                lng: doc.location.coordinates[0],
              },
              phone: doc.phone,
            },
          );
          if (ev.same) {
            matchMap.set(item, { placeId: String(doc._id), score: ev.similarityScore });
            break;
          }
        }
      }
    } catch {
      // Non-fatal: DB annotation is best-effort
    }
    return matchMap;
  }

  async searchCandidates(query: PlaceCandidatesSearchQueryDto) {
    const { page, limit, skip } = pageParams(query);

    // When a specific Ward/Commune is selected, resolve its true coordinates & boundary box
    // so Overpass, Geoapify, Photon, OSM, and radius filtering center on the ward (not province center!).
    const wardGeo = query.ward?.trim()
      ? await this.resolveWardGeo(query.ward, query.province)
      : undefined;
    const effectiveQuery: PlaceCandidatesSearchQueryDto = wardGeo
      ? {
          ...query,
          lat: wardGeo.lat,
          lng: wardGeo.lng,
          radiusMeters: query.radiusMeters ?? 3500,
        }
      : query;
    const geo = this.resolveGeoContext(effectiveQuery);

    const requested: ExternalProviderName[] =
      effectiveQuery.providers && effectiveQuery.providers.length > 0
        ? effectiveQuery.providers
        : ALL_SEARCH_PROVIDERS.filter(p => this.isProviderConfigured(p));

    if (
      requested.length === 1 &&
      !this.isProviderConfigured(requested[0])
    ) {
      throw new ApiException(
        503,
        'EXTERNAL_PROVIDER_UNAVAILABLE',
        `${PROVIDER_CATALOG[requested[0]].label} chưa được cấu hình ở máy chủ.`,
      );
    }

    const activeProviders = requested.filter(p => this.isProviderConfigured(p));
    const maxConcurrency = this.config.placeProviders?.providerMaxConcurrency ?? 4;

    const runPass = async (
      providersToRun: ExternalProviderName[],
      radiusOverride?: number,
    ) => {
      const tasks = providersToRun.map(provider => async () => {
        switch (provider) {
          case 'OVERPASS':
            return this.searchOverpass(effectiveQuery, radiusOverride);
          case 'PHOTON':
            return this.searchPhoton(effectiveQuery);
          case 'OSM':
            return this.searchOsm(effectiveQuery);
          case 'WIKIDATA':
            return this.searchWikidata(effectiveQuery);
          case 'GEOAPIFY':
            return this.searchGeoapify(effectiveQuery, radiusOverride);
          case 'GOONG':
            return this.searchGoong(effectiveQuery, radiusOverride);
          case 'GOOGLE_PLACES':
            return this.searchGooglePlaces(effectiveQuery, radiusOverride);
        }
      });

      const settled = await runWithConcurrency(tasks, maxConcurrency);
      const groups: NormalizedExternalPlace[][] = [];
      const errors: UpstreamProviderError[] = [];

      settled.forEach((outcome, idx) => {
        if (outcome.status === 'fulfilled') {
          groups.push(outcome.value);
        } else {
          const err = outcome.reason;
          this.logger.warn(`Provider ${providersToRun[idx]} failed: ${(err as Error)?.message}`);
          if (err instanceof UpstreamProviderError) errors.push(err);
        }
      });

      return { groups, errors };
    };

    let { groups, errors } = await runPass(activeProviders);
    let { items: raw } = deduplicateAndEnrichCandidates(groups);

    // Progressive radius expansion (capped at 25km) ONLY when no strict ward boundary without radius was requested
    const radiusProviders = activeProviders.filter(
      p => p === 'OVERPASS' || p === 'GEOAPIFY' || p === 'GOONG',
    );
    const shouldExpand =
      effectiveQuery.autoExpandRadius !== false &&
      !query.ward &&
      raw.length < 6 &&
      geo.lat !== undefined &&
      geo.lng !== undefined &&
      geo.radiusMeters < 20_000 &&
      radiusProviders.length > 0;

    if (shouldExpand && this.shouldThrottleLive()) {
      const expandedRadius = Math.min(geo.radiusMeters * 2, 25_000);
      const second = await runPass(radiusProviders, expandedRadius);
      groups = [...groups, ...second.groups];
      raw = deduplicateAndEnrichCandidates(groups).items;
    }

    if (raw.length === 0 && errors.length > 0 && errors.length === activeProviders.length) {
      const rateLimited = errors.find(e => e.code === 'UPSTREAM_RATE_LIMITED');
      const primary = rateLimited ?? errors[0];
      throw new ApiException(primary.status, primary.code, primary.message);
    }

    // Strict Ward / Commune filtering & ranking when user selected a Ward
    if (query.ward?.trim()) {
      const wardNorm = stripVnPrefix(query.ward, WARD_PREFIXES);
      const explicitRadius = query.radiusMeters;
      const bb = wardGeo?.bbox;
      const margin = 0.002; // ~220m border tolerance around OSM ward bounding box

      const scored = raw
        .map(item => {
          const addrNorm = normalizeSearchText(item.addressText ?? '');
          const addrMatchesWard = Boolean(wardNorm && wardNorm.length >= 2 && addrNorm.includes(wardNorm));
          const insideBbox = Boolean(
            bb &&
              item.location.lat >= bb[0] - margin &&
              item.location.lat <= bb[1] + margin &&
              item.location.lng >= bb[2] - margin &&
              item.location.lng <= bb[3] + margin,
          );
          const dist = wardGeo
            ? haversineMeters(wardGeo.lat, wardGeo.lng, item.location.lat, item.location.lng)
            : Number.POSITIVE_INFINITY;
          return { item, addrMatchesWard, insideBbox, dist };
        })
        .filter(entry => {
          if (explicitRadius !== undefined && wardGeo) {
            // User selected Ward + Radius: keep places within radius of the ward center OR explicitly inside that ward
            return entry.dist <= explicitRadius || entry.addrMatchesWard;
          }
          // User selected Ward only: strictly keep places inside the ward (by address match or ward bbox/3.5km)
          if (entry.addrMatchesWard || entry.insideBbox) return true;
          if (!bb && wardGeo && entry.dist <= 3500) return true;
          return false;
        })
        .sort(
          (a, b) =>
            Number(b.addrMatchesWard) - Number(a.addrMatchesWard) ||
            Number(b.insideBbox) - Number(a.insideBbox) ||
            a.dist - b.dist,
        );

      raw = scored.map(entry => {
        if (entry.addrMatchesWard && query.wardCode && !entry.item.wardCode) {
          entry.item.wardCode = query.wardCode;
        }
        return entry.item;
      });
    } else if (geo.lat !== undefined && geo.lng !== undefined && query.radiusMeters !== undefined) {
      // Province + explicit radius filter
      raw = raw
        .map(item => ({
          item,
          dist: haversineMeters(geo.lat!, geo.lng!, item.location.lat, item.location.lng),
        }))
        .filter(entry => entry.dist <= query.radiusMeters!)
        .sort((a, b) => a.dist - b.dist)
        .map(entry => entry.item);
    } else if (geo.lat !== undefined && geo.lng !== undefined && query.q) {
      // Prefer nearby hits when searching with a keyword + location
      raw = [...raw].sort(
        (a, b) =>
          haversineMeters(geo.lat!, geo.lng!, a.location.lat, a.location.lng) -
          haversineMeters(geo.lat!, geo.lng!, b.location.lat, b.location.lng),
      );
    }

    const total = raw.length;
    const pageSlice = raw.slice(skip, skip + limit);

    // Best-effort Wikidata enrichment for page items carrying a wikidata Q-id + DB duplicate tagging
    await Promise.all([
      this.enrichItemsWithWikidata(pageSlice),
      Promise.resolve(),
    ]);
    const existingMatches = await this.annotateExistingDbMatches(pageSlice);

    const dtoSlice = pageSlice.map(item => {
      const { token, expiresAt } = this.tokens.issue({
        provider: item.provider,
        providerPlaceId: item.providerPlaceId,
        name: item.name,
        lat: item.location.lat,
        lng: item.location.lng,
        sourceUrl: item.sourceUrl,
        licenseNote: item.licenseNotice,
        storedFields: item.storedFields,
      });
      const existing = existingMatches.get(item);
      const distanceMeters =
        geo.lat !== undefined && geo.lng !== undefined
          ? haversineMeters(geo.lat, geo.lng, item.location.lat, item.location.lng)
          : undefined;
      return {
        candidateToken: token,
        provider: item.provider,
        sourceEngine: item.sourceEngine,
        providerPlaceId: item.providerPlaceId,
        name: item.name,
        ...(item.addressText ? { addressText: item.addressText } : {}),
        location: item.location,
        ...(item.category ? { category: item.category } : {}),
        ...(item.subcategory ? { subcategory: item.subcategory } : {}),
        ...(item.phone ? { phone: item.phone } : {}),
        ...(item.website ? { website: item.website } : {}),
        ...(item.openingHoursRaw ? { openingHoursRaw: item.openingHoursRaw } : {}),
        ...(item.hours ? { hours: item.hours } : {}),
        ...(item.amenities.length > 0 ? { amenities: item.amenities } : {}),
        ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
        ...(item.provinceCode ? { provinceCode: item.provinceCode } : {}),
        ...(item.wardCode ? { wardCode: item.wardCode } : {}),
        ...(distanceMeters !== undefined ? { distanceMeters } : {}),
        ...(existing ? { existingPlaceId: existing.placeId, duplicateScore: existing.score } : {}),
        bulkImportAllowed: item.bulkImportAllowed,
        expiresAt,
        licenseNotice: item.licenseNotice,
      };
    });

    return toPage(dtoSlice, total, page, limit);
  }

  private async matchVnAdmin(addr?: NominatimAddress): Promise<{
    provinceCode?: string;
    provinceName?: string;
    wardCode?: string;
    wardName?: string;
  }> {
    if (!addr || !this.taxonomy) return {};
    const provinceCandidates = [addr.city, addr.state, addr.province, addr.region].filter(
      (v): v is string => Boolean(v && v.trim()),
    );
    const provincesPage = await this.taxonomy.listProvinces({ limit: 100 });
    const provinces = provincesPage.items;

    let matchedProvince: { code: string; name: string } | undefined;
    for (const raw of provinceCandidates) {
      const viaAlias = resolveProvinceFromText(raw);
      if (viaAlias) {
        matchedProvince =
          provinces.find(p => p.code === viaAlias.code) ?? { code: viaAlias.code, name: viaAlias.name };
        break;
      }
      const target = stripVnPrefix(raw, PROVINCE_PREFIXES);
      if (!target) continue;
      matchedProvince = provinces.find(p => {
        const pNorm = stripVnPrefix(p.name, PROVINCE_PREFIXES);
        return pNorm === target || pNorm.includes(target) || target.includes(pNorm);
      });
      if (matchedProvince) break;
    }

    if (!matchedProvince) return {};

    const wardCandidates = [
      addr.suburb,
      addr.quarter,
      addr.city_district,
      addr.village,
      addr.town,
      addr.hamlet,
      addr.borough,
      addr.municipality,
    ].filter((v): v is string => Boolean(v && v.trim()));

    let matchedWard: { code: string; name: string } | undefined;
    if (wardCandidates.length > 0) {
      const wardsPage = await this.taxonomy.listWards({
        provinceCode: matchedProvince.code,
        limit: 500,
      });
      const wards = wardsPage.items;
      for (const raw of wardCandidates) {
        const target = stripVnPrefix(raw, WARD_PREFIXES);
        if (!target) continue;
        matchedWard =
          wards.find(w => stripVnPrefix(w.name, WARD_PREFIXES) === target) ??
          wards.find(w => {
            const wNorm = stripVnPrefix(w.name, WARD_PREFIXES);
            return wNorm.includes(target) || target.includes(wNorm);
          });
        if (matchedWard) break;
      }
    }

    return {
      provinceCode: matchedProvince.code,
      provinceName: matchedProvince.name,
      ...(matchedWard ? { wardCode: matchedWard.code, wardName: matchedWard.name } : {}),
    };
  }

  async reverseGeocode(query: ReverseGeocodeQueryDto): Promise<GeocodedLocationResult> {
    const base = (this.config.placeProviders?.osmNominatimUrl ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
    const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
    const params = new URLSearchParams({
      lat: String(query.lat),
      lon: String(query.lng),
      format: 'jsonv2',
      addressdetails: '1',
      'accept-language': 'vi',
    });
    let res: {
      lat?: string;
      lon?: string;
      display_name?: string;
      address?: NominatimAddress;
      error?: string;
    };
    try {
      res = await this.fetchJson('OSM', `${base}/reverse?${params.toString()}`, {
        headers: { 'User-Agent': ua, Accept: 'application/json' },
      });
    } catch (err) {
      if (err instanceof UpstreamProviderError) {
        throw new ApiException(err.status, err.code, err.message);
      }
      throw new ApiException(503, 'EXTERNAL_PROVIDER_UNAVAILABLE', 'Không thể tra cứu địa chỉ từ tọa độ.');
    }

    if (res.error) {
      throw new ApiException(404, 'GEOCODE_NOT_FOUND', 'Không xác định được địa chỉ cho tọa độ này.');
    }

    const matched = await this.matchVnAdmin(res.address);
    const line1 = extractStreetLine(res.address, res.display_name);
    return {
      location: { lat: query.lat, lng: query.lng },
      ...(line1 ? { line1 } : {}),
      ...matched,
      ...(res.display_name ? { displayText: res.display_name.slice(0, 400) } : {}),
    };
  }

  async forwardGeocode(query: ForwardGeocodeQueryDto): Promise<GeocodedLocationResult> {
    if (!query.line1 && !query.provinceCode && !query.wardCode) {
      throw new ApiException(
        422,
        'VALIDATION_ERROR',
        'Vui lòng nhập số nhà/tên đường hoặc chọn tỉnh/phường để tìm tọa độ.',
      );
    }

    let provinceName: string | undefined;
    let wardName: string | undefined;
    if (this.taxonomy && query.provinceCode) {
      const provinces = (await this.taxonomy.listProvinces({ limit: 100 })).items;
      provinceName = provinces.find(p => p.code === query.provinceCode)?.name;
      if (query.wardCode) {
        const wards = (
          await this.taxonomy.listWards({ provinceCode: query.provinceCode, limit: 500 })
        ).items;
        wardName = wards.find(w => w.code === query.wardCode)?.name;
      }
    }

    const base = (this.config.placeProviders?.osmNominatimUrl ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
    const ua = this.config.placeProviders?.osmUserAgent ?? 'StudySpaceG1/1.0 (+https://studyspace.local)';
    const geoapifyKey = this.config.placeProviders?.geoapifyApiKey?.trim();

    // Build progressive Vietnamese address variants so house numbers / alleys (e.g. "48A1 ngõ 123 Yên Xá")
    // still resolve accurately to the street/alley instead of falling back too far or failing.
    const rawLine1 = query.line1?.trim() ?? '';
    const lineVariants: string[] = [];
    if (rawLine1) {
      lineVariants.push(rawLine1);
      // Strip leading house number (e.g. "48A1 ngõ 123 Yên Xá" -> "ngõ 123 Yên Xá", "12B Nguyễn Huệ" -> "Nguyễn Huệ")
      const withoutHouse = rawLine1
        .replace(/^(số\s*)?[0-9]+[a-zA-Z0-9/\-]*\s*[,.\-]?\s*/iu, '')
        .trim();
      if (withoutHouse.length >= 2 && withoutHouse !== rawLine1) {
        lineVariants.push(withoutHouse);
      }
      // Strip alley/lane prefix (e.g. "ngõ 123 Yên Xá" / "ngách 4/2 Yên Xá" / "hẻm 15 Lê Lợi" -> "Yên Xá" / "Lê Lợi")
      const withoutAlley = withoutHouse
        .replace(/^(?:(?:ngõ|ngách|hẻm|kiệt|tổ|khu|lô|tầng)\s+[0-9a-zA-Z/\-]+\s*[,.\-]?\s*)+/iu, '')
        .trim();
      if (withoutAlley.length >= 2 && !lineVariants.includes(withoutAlley)) {
        lineVariants.push(withoutAlley);
      }
    }

    const streetAttempts: string[] = [];
    for (const v of lineVariants) {
      if (wardName && provinceName) streetAttempts.push(`${v}, ${wardName}, ${provinceName}, Việt Nam`);
      if (provinceName) streetAttempts.push(`${v}, ${provinceName}, Việt Nam`);
      if (!provinceName && !wardName) streetAttempts.push(`${v}, Việt Nam`);
    }
    const adminFallbacks = [
      wardName && provinceName ? `${wardName}, ${provinceName}, Việt Nam` : '',
      provinceName ? `${provinceName}, Việt Nam` : '',
    ].filter(Boolean);

    const dedupe = (list: string[]) => list.filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);
    const streetQueries = dedupe(streetAttempts);
    const fallbackQueries = dedupe(adminFallbacks);

    type NominatimHit = {
      lat: string;
      lon: string;
      display_name?: string;
      address?: NominatimAddress;
    };

    const queryNominatim = async (qText: string): Promise<NominatimHit | undefined> => {
      const params = new URLSearchParams({
        q: qText,
        format: 'jsonv2',
        addressdetails: '1',
        countrycodes: 'vn',
        limit: '1',
        'accept-language': 'vi',
      });
      const rows = await this.fetchJson<NominatimHit[]>(
        'OSM',
        `${base}/search?${params.toString()}`,
        { headers: { 'User-Agent': ua, Accept: 'application/json' } },
      );
      if (Array.isArray(rows) && rows.length > 0 && Number.isFinite(Number(rows[0].lat))) {
        return rows[0];
      }
      return undefined;
    };

    const queryGeoapify = async (qText: string): Promise<NominatimHit | undefined> => {
      if (!geoapifyKey) return undefined;
      try {
        const params = new URLSearchParams({
          text: qText,
          filter: 'countrycode:vn',
          lang: 'vi',
          limit: '1',
          format: 'json',
          apiKey: geoapifyKey,
        });
        const res = await this.fetchJson<{
          results?: Array<{
            lat?: number;
            lon?: number;
            formatted?: string;
            street?: string;
            housenumber?: string;
            suburb?: string;
            city?: string;
            state?: string;
          }>;
        }>('GEOAPIFY', `https://api.geoapify.com/v1/geocode/search?${params.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        const first = res?.results?.[0];
        if (first && Number.isFinite(first.lat) && Number.isFinite(first.lon)) {
          return {
            lat: String(first.lat),
            lon: String(first.lon),
            display_name: first.formatted,
            address: {
              house_number: first.housenumber,
              road: first.street,
              suburb: first.suburb,
              city: first.city,
              state: first.state,
            },
          };
        }
      } catch {
        // Optional secondary geocoder; ignore errors and continue fallback chain.
      }
      return undefined;
    };

    let hit: NominatimHit | undefined;
    let lastProviderError: unknown;

    // 1. Prefer street-level precision (try Nominatim, then Geoapify on the richest street text before dropping down)
    for (let i = 0; i < streetQueries.length; i++) {
      const qText = streetQueries[i];
      try {
        hit = await queryNominatim(qText);
        if (hit) break;
      } catch (err) {
        lastProviderError = err;
      }
      if (i === 0 && geoapifyKey) {
        hit = await queryGeoapify(qText);
        if (hit) break;
      }
    }

    // 2. If street lookup missed (e.g. brand-new alley or 2025 ward rename), try Geoapify on stripped street then admin center
    if (!hit && geoapifyKey && streetQueries.length > 1) {
      hit = await queryGeoapify(streetQueries[streetQueries.length - 1]);
    }
    if (!hit) {
      for (const qText of fallbackQueries) {
        try {
          hit = await queryNominatim(qText);
          if (hit) break;
        } catch (err) {
          lastProviderError = err;
        }
        if (!hit && geoapifyKey) {
          hit = await queryGeoapify(qText);
          if (hit) break;
        }
      }
    }

    if (!hit) {
      if (lastProviderError instanceof UpstreamProviderError) {
        throw new ApiException(lastProviderError.status, lastProviderError.code, lastProviderError.message);
      }
      throw new ApiException(
        404,
        'GEOCODE_NOT_FOUND',
        'Không tìm thấy tọa độ khớp với địa chỉ đã nhập. Vui lòng kiểm tra lại địa chỉ chi tiết.',
      );
    }

    const matched = await this.matchVnAdmin(hit.address);
    const resolvedLine1 = rawLine1 || extractStreetLine(hit.address, hit.display_name);
    const finalProvinceName = provinceName ?? matched.provinceName;
    const finalWardName = wardName ?? matched.wardName;
    const composedDisplay = [resolvedLine1, finalWardName, finalProvinceName].filter(Boolean).join(', ');
    return {
      location: {
        lat: Number(Number(hit.lat).toFixed(6)),
        lng: Number(Number(hit.lon).toFixed(6)),
      },
      ...(resolvedLine1 ? { line1: resolvedLine1 } : {}),
      provinceCode: query.provinceCode ?? matched.provinceCode,
      provinceName: finalProvinceName,
      wardCode: query.wardCode ?? matched.wardCode,
      wardName: finalWardName,
      ...((composedDisplay || hit.display_name)
        ? { displayText: (composedDisplay || hit.display_name!).slice(0, 400) }
        : {}),
    };
  }
}
