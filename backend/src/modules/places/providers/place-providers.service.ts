import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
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
import { PlaceCategory, PlaceOrigin } from '../place.enums';
import { CandidateTokenService } from './candidate-token.service';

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

const stripAdminPrefix = (raw: string, prefixes: string[]): string => {
  let norm = normalizeSearchText(raw);
  for (const prefix of prefixes) {
    if (norm.startsWith(`${prefix} `)) {
      norm = norm.slice(prefix.length + 1).trim();
    }
  }
  return norm;
};

const PROVINCE_PREFIXES = ['thanh pho', 'tp', 'tinh'];
const WARD_PREFIXES = ['phuong', 'xa', 'thi tran', 'dac khu'];

const extractStreetLine = (addr?: NominatimAddress, displayName?: string): string | undefined => {
  if (addr) {
    const joined = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
    if (joined) return joined.slice(0, 240);
    const fallback = (addr.pedestrian || addr.residential || addr.neighbourhood || addr.amenity || '').trim();
    if (fallback) return fallback.slice(0, 240);
  }
  const firstPart = displayName?.split(',')[0]?.trim();
  return firstPart ? firstPart.slice(0, 240) : undefined;
};

export type ProviderFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export type RawCandidate = {
  provider: PlaceOrigin;
  providerPlaceId: string;
  name: string;
  addressText?: string;
  location: { lat: number; lng: number };
  category?: PlaceCategory;
  sourceUrl?: string;
  licenseNotice: string;
  storedFields: string[];
};

const CATEGORY_SEARCH_TERM: Record<PlaceCategory, string> = {
  [PlaceCategory.CAFE]: 'quán cà phê',
  [PlaceCategory.LIBRARY]: 'thư viện',
  [PlaceCategory.COWORKING]: 'coworking space',
  [PlaceCategory.STUDY_ROOM]: 'phòng học',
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

const DEFAULT_GOOGLE_TERM = 'thư viện, quán cà phê học bài, coworking space';

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 60;

const resolveBaseTerm = (query: PlaceCandidatesSearchQueryDto): string =>
  query.q?.trim() || (query.category ? CATEGORY_SEARCH_TERM[query.category] : '');

const resolveAreaSuffix = (query: PlaceCandidatesSearchQueryDto): string =>
  [query.ward?.trim(), query.province?.trim()].filter(Boolean).join(', ');

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const IS_IN_VIETNAM_BOUNDS = (lat: number, lng: number): boolean =>
  lat >= 8.0 && lat <= 23.5 && lng >= 102.0 && lng <= 110.0;

const haversineMeters = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number => {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
};

const interleaveAndDedupe = (groups: RawCandidate[][]): RawCandidate[] => {
  const seen = new Set<string>();
  const merged: RawCandidate[] = [];
  const maxLen = groups.reduce((acc, g) => Math.max(acc, g.length), 0);
  for (let i = 0; i < maxLen; i += 1) {
    for (const group of groups) {
      const item = group[i];
      if (!item) continue;
      const key = `${item.provider}:${item.providerPlaceId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
};

const guessCategory = (hint?: string): PlaceCategory | undefined => {
  const lower = (hint ?? '').toLowerCase();
  if (/library|thu vien|thư viện/.test(lower)) return PlaceCategory.LIBRARY;
  if (/cowork/.test(lower)) return PlaceCategory.COWORKING;
  if (/study|hoc|học/.test(lower)) return PlaceCategory.STUDY_ROOM;
  if (/cafe|coffee|ca phe|cà phê/.test(lower)) return PlaceCategory.CAFE;
  return undefined;
};

class UpstreamError extends Error {
  constructor(
    public readonly code: 'UPSTREAM_RATE_LIMITED' | 'EXTERNAL_PROVIDER_UNAVAILABLE',
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

@Injectable()
export class PlaceProvidersService {
  private readonly logger = new Logger('PlaceProviders');
  private fetcher: ProviderFetchFn = (...args) => fetch(...args);
  private customFetcher = false;
  private readonly providerCache = new Map<string, { expiresAt: number; items: RawCandidate[] }>();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly tokens: CandidateTokenService,
    @Optional() private readonly taxonomy?: TaxonomyService,
  ) {}

  setFetcher(fn: ProviderFetchFn) {
    this.fetcher = fn;
    this.customFetcher = true;
    this.providerCache.clear();
  }

  private getCached(key: string): RawCandidate[] | undefined {
    const hit = this.providerCache.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= Date.now()) {
      this.providerCache.delete(key);
      return undefined;
    }
    return hit.items;
  }

  private setCached(key: string, items: RawCandidate[]) {
    if (this.providerCache.size >= CACHE_MAX_ENTRIES) {
      const oldest = this.providerCache.keys().next().value;
      if (oldest) this.providerCache.delete(oldest);
    }
    this.providerCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, items });
  }

  private shouldThrottleLiveOsm(): boolean {
    return !this.customFetcher && this.config.nodeEnv !== 'test';
  }

  private async fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
    const timeoutMs = this.config.placeProviders?.providerTimeoutMs ?? 8000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await this.fetcher(url, { ...init, signal: controller.signal });
      if (res.status === 429) {
        throw new UpstreamError(
          'UPSTREAM_RATE_LIMITED',
          429,
          'Nguồn dữ liệu bên ngoài đang giới hạn tốc độ truy vấn. Vui lòng thử lại sau.',
        );
      }
      if (!res.ok) {
        throw new UpstreamError(
          'EXTERNAL_PROVIDER_UNAVAILABLE',
          503,
          `Nguồn dữ liệu bên ngoài phản hồi lỗi (${res.status}).`,
        );
      }
      return (await res.json()) as T;
    } catch (error) {
      if (error instanceof UpstreamError) throw error;
      throw new UpstreamError(
        'EXTERNAL_PROVIDER_UNAVAILABLE',
        503,
        'Không thể kết nối nguồn dữ liệu địa điểm bên ngoài.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchOsmSingle(
    term: string,
    query: PlaceCandidatesSearchQueryDto,
    fallbackCategory?: PlaceCategory,
    limit = 15,
  ): Promise<RawCandidate[]> {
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
      const d = ((query.radiusMeters ?? 12_000) / 111_000);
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
      }[]
    >(`${base}/search?${params.toString()}`, {
      headers: { 'User-Agent': ua, Accept: 'application/json' },
    });

    return (Array.isArray(rows) ? rows : [])
      .filter(r => Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lon)))
      .map(r => {
        const osmId = `${r.osm_type ?? 'node'}/${r.osm_id ?? ''}`;
        const name = (r.name || r.display_name?.split(',')[0] || term).slice(0, 160);
        return {
          provider: PlaceOrigin.OSM,
          providerPlaceId: osmId,
          name,
          addressText: r.display_name?.slice(0, 400),
          location: { lat: Number(r.lat), lng: Number(r.lon) },
          category: query.category ?? guessCategory(`${r.type ?? ''} ${r.category ?? ''} ${name}`) ?? fallbackCategory,
          sourceUrl: r.osm_type && r.osm_id ? `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}` : undefined,
          licenseNotice: '© OpenStreetMap contributors (ODbL 1.0)',
          storedFields: ['name', 'address', 'location', 'category'],
        };
      });
  }

  async searchOsm(query: PlaceCandidatesSearchQueryDto): Promise<RawCandidate[]> {
    const cacheKey = `OSM:${JSON.stringify({
      q: query.q ?? '',
      category: query.category ?? '',
      province: query.province ?? '',
      ward: query.ward ?? '',
      lat: query.lat ?? '',
      lng: query.lng ?? '',
      radiusMeters: query.radiusMeters ?? '',
    })}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    const baseTerm = resolveBaseTerm(query);
    if (baseTerm) {
      const items = await this.fetchOsmSingle(baseTerm, query, query.category, 15);
      this.setCached(cacheKey, items);
      return items;
    }

    // Default browse (no q & no category): load diverse Vietnamese study places politely within Nominatim rate limits.
    const groups: RawCandidate[][] = [];
    let lastError: UpstreamError | undefined;
    for (let i = 0; i < DEFAULT_OSM_BUCKETS.length; i += 1) {
      if (i > 0 && this.shouldThrottleLiveOsm()) {
        await sleep(1050);
      }
      const bucket = DEFAULT_OSM_BUCKETS[i];
      try {
        const items = await this.fetchOsmSingle(bucket.term, query, bucket.category, 10);
        groups.push(items);
      } catch (err) {
        if (err instanceof UpstreamError) lastError = err;
        this.logger.warn(`OSM default bucket "${bucket.term}" failed: ${(err as Error)?.message}`);
      }
    }
    const merged = interleaveAndDedupe(groups);
    if (merged.length === 0 && lastError) {
      throw lastError;
    }
    if (merged.length > 0) {
      this.setCached(cacheKey, merged);
    }
    return merged;
  }

  private async fetchWikidataSingle(
    term: string,
    query: PlaceCandidatesSearchQueryDto,
    fallbackCategory?: PlaceCategory,
    limit = 8,
  ): Promise<RawCandidate[]> {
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
    }>(`${api}?${searchParams.toString()}`, { headers: { 'User-Agent': ua } });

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
          };
        }
      >;
    }>(`${api}?${entitiesParams.toString()}`, { headers: { 'User-Agent': ua } });

    const results: RawCandidate[] = [];
    for (const hit of hits) {
      const entity = entitiesRes.entities?.[hit.id];
      const coord = entity?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
      if (
        typeof coord?.latitude !== 'number' ||
        typeof coord?.longitude !== 'number' ||
        !IS_IN_VIETNAM_BOUNDS(coord.latitude, coord.longitude)
      ) {
        continue;
      }
      results.push({
        provider: PlaceOrigin.WIKIDATA,
        providerPlaceId: hit.id,
        name: (hit.label ?? hit.id).slice(0, 160),
        addressText: hit.description?.slice(0, 400),
        location: { lat: coord.latitude, lng: coord.longitude },
        category: query.category ?? guessCategory(`${hit.label ?? ''} ${hit.description ?? ''}`) ?? fallbackCategory,
        sourceUrl: hit.concepturi ?? `https://www.wikidata.org/wiki/${hit.id}`,
        licenseNotice: 'Wikidata (CC0 1.0 Public Domain)',
        storedFields: ['name', 'location', 'sourceUrl'],
      });
    }
    return results;
  }

  async searchWikidata(query: PlaceCandidatesSearchQueryDto): Promise<RawCandidate[]> {
    const cacheKey = `WIKIDATA:${JSON.stringify({
      q: query.q ?? '',
      category: query.category ?? '',
      province: query.province ?? '',
      ward: query.ward ?? '',
    })}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    const baseTerm = resolveBaseTerm(query);
    if (baseTerm) {
      const items = await this.fetchWikidataSingle(baseTerm, query, query.category, 8);
      this.setCached(cacheKey, items);
      return items;
    }

    const settled = await Promise.allSettled(
      DEFAULT_WIKIDATA_BUCKETS.map(b => this.fetchWikidataSingle(b.term, query, b.category, 6)),
    );
    const groups: RawCandidate[][] = [];
    let lastError: UpstreamError | undefined;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        groups.push(outcome.value);
      } else if (outcome.reason instanceof UpstreamError) {
        lastError = outcome.reason;
      }
    }
    const merged = interleaveAndDedupe(groups);
    if (merged.length === 0 && lastError) {
      throw lastError;
    }
    if (merged.length > 0) {
      this.setCached(cacheKey, merged);
    }
    return merged;
  }

  async searchGooglePlaces(query: PlaceCandidatesSearchQueryDto): Promise<RawCandidate[]> {
    const apiKey = this.config.placeProviders?.googlePlacesApiKey;
    if (!apiKey) {
      return [];
    }
    const baseTerm = resolveBaseTerm(query) || DEFAULT_GOOGLE_TERM;
    const res = await this.fetchJson<{
      places?: {
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude: number; longitude: number };
        googleMapsUri?: string;
        primaryType?: string;
      }[];
    }>('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryType',
      },
      body: JSON.stringify({
        textQuery: (() => {
          const area = resolveAreaSuffix(query);
          return area ? `${baseTerm}, ${area}` : baseTerm;
        })(),
        languageCode: 'vi',
        regionCode: 'VN',
        maxResultCount: 10,
        ...(query.lat !== undefined && query.lng !== undefined
          ? {
              locationBias: {
                circle: {
                  center: { latitude: query.lat, longitude: query.lng },
                  radius: Math.min(query.radiusMeters ?? 12_000, 50_000),
                },
              },
            }
          : {}),
      }),
    });

    // Strict Google Places TOS: store only providerPlaceId + link attribution, never cache arbitrary fields long-term.
    return (res.places ?? [])
      .filter(p => p.location && typeof p.location.latitude === 'number')
      .map(p => ({
        provider: PlaceOrigin.GOOGLE_PLACES,
        providerPlaceId: p.id,
        name: (p.displayName?.text ?? baseTerm).slice(0, 160),
        addressText: p.formattedAddress?.slice(0, 400),
        location: { lat: p.location!.latitude, lng: p.location!.longitude },
        category: query.category ?? guessCategory(`${p.primaryType ?? ''} ${p.displayName?.text ?? ''}`),
        sourceUrl: p.googleMapsUri,
        licenseNotice: 'Google Places API (chỉ lưu mã liên kết & nguồn dẫn theo điều khoản Google)',
        storedFields: ['providerPlaceId', 'sourceUrl'],
      }));
  }

  async searchCandidates(query: PlaceCandidatesSearchQueryDto) {
    const { page, limit, skip } = pageParams(query);
    const hasGoogle = Boolean(this.config.placeProviders?.googlePlacesApiKey);
    const requested: ExternalProviderName[] =
      query.providers && query.providers.length > 0
        ? query.providers
        : hasGoogle
          ? ['OSM', 'WIKIDATA', 'GOOGLE_PLACES']
          : ['OSM', 'WIKIDATA'];

    if (requested.length === 1 && requested[0] === 'GOOGLE_PLACES' && !hasGoogle) {
      throw new ApiException(
        503,
        'EXTERNAL_PROVIDER_UNAVAILABLE',
        'Google Places API chưa được cấu hình ở máy chủ.',
      );
    }

    const tasks = requested.map(async provider => {
      if (provider === 'OSM') return this.searchOsm(query);
      if (provider === 'WIKIDATA') return this.searchWikidata(query);
      return this.searchGooglePlaces(query);
    });

    const settled = await Promise.allSettled(tasks);
    const groups: RawCandidate[][] = [];
    const errors: UpstreamError[] = [];

    settled.forEach((outcome, idx) => {
      if (outcome.status === 'fulfilled') {
        groups.push(outcome.value);
      } else {
        const err = outcome.reason;
        this.logger.warn(`Provider ${requested[idx]} failed: ${(err as Error)?.message}`);
        if (err instanceof UpstreamError) errors.push(err);
      }
    });

    let raw = interleaveAndDedupe(groups);

    if (raw.length === 0 && errors.length > 0 && errors.length === requested.length) {
      const rateLimited = errors.find(e => e.code === 'UPSTREAM_RATE_LIMITED');
      const primary = rateLimited ?? errors[0];
      throw new ApiException(primary.status, primary.code, primary.message);
    }

    // Apply explicit radius filter around the selected area center (when user enters radiusMeters without ward override).
    if (query.lat !== undefined && query.lng !== undefined && query.radiusMeters !== undefined && !query.ward) {
      const center = { lat: query.lat, lng: query.lng };
      raw = raw
        .map(item => ({ item, dist: haversineMeters(center, item.location) }))
        .filter(entry => entry.dist <= query.radiusMeters!)
        .sort((a, b) => a.dist - b.dist)
        .map(entry => entry.item);
    }

    const total = raw.length;
    const slice = raw.slice(skip, skip + limit).map(item => {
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
      return {
        candidateToken: token,
        provider: item.provider,
        providerPlaceId: item.providerPlaceId,
        name: item.name,
        ...(item.addressText ? { addressText: item.addressText } : {}),
        location: item.location,
        ...(item.category ? { category: item.category } : {}),
        expiresAt,
        licenseNotice: item.licenseNotice,
      };
    });

    return toPage(slice, total, page, limit);
  }

  private async matchVnAdmin(addr?: NominatimAddress): Promise<{
    provinceCode?: string;
    provinceName?: string;
    wardCode?: string;
    wardName?: string;
  }> {
    if (!addr || !this.taxonomy) return {};
    const provinceCandidates = [addr.city, addr.state, addr.province, addr.region]
      .filter((v): v is string => Boolean(v && v.trim()));
    const provincesPage = await this.taxonomy.listProvinces({ limit: 100 });
    const provinces = provincesPage.items;

    let matchedProvince: { code: string; name: string } | undefined;
    for (const raw of provinceCandidates) {
      const target = stripAdminPrefix(raw, PROVINCE_PREFIXES);
      if (!target) continue;
      const aliasTarget =
        target === 'sai gon' || target === 'hcm' || target === 'ho chi minh city'
          ? 'ho chi minh'
          : target === 'thua thien hue'
            ? 'hue'
            : target;
      matchedProvince = provinces.find(p => {
        const pNorm = stripAdminPrefix(p.name, PROVINCE_PREFIXES);
        return pNorm === aliasTarget || pNorm.includes(aliasTarget) || aliasTarget.includes(pNorm);
      });
      if (matchedProvince) break;
    }

    if (!matchedProvince) {
      return {};
    }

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
        const target = stripAdminPrefix(raw, WARD_PREFIXES);
        if (!target) continue;
        matchedWard =
          wards.find(w => stripAdminPrefix(w.name, WARD_PREFIXES) === target) ??
          wards.find(w => {
            const wNorm = stripAdminPrefix(w.name, WARD_PREFIXES);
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
      res = await this.fetchJson(`${base}/reverse?${params.toString()}`, {
        headers: { 'User-Agent': ua, Accept: 'application/json' },
      });
    } catch (err) {
      if (err instanceof UpstreamError) {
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

    const attempts = [
      [query.line1, wardName, provinceName, 'Việt Nam'].filter(Boolean).join(', '),
      query.line1 && provinceName ? [query.line1, provinceName, 'Việt Nam'].join(', ') : '',
      wardName || provinceName ? [wardName, provinceName, 'Việt Nam'].filter(Boolean).join(', ') : '',
    ].filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);

    type NominatimHit = {
      lat: string;
      lon: string;
      display_name?: string;
      address?: NominatimAddress;
    };

    let hit: NominatimHit | undefined;
    for (const qText of attempts) {
      const params = new URLSearchParams({
        q: qText,
        format: 'jsonv2',
        addressdetails: '1',
        countrycodes: 'vn',
        limit: '1',
        'accept-language': 'vi',
      });
      try {
        const rows = await this.fetchJson<NominatimHit[]>(`${base}/search?${params.toString()}`, {
          headers: { 'User-Agent': ua, Accept: 'application/json' },
        });
        if (Array.isArray(rows) && rows.length > 0 && Number.isFinite(Number(rows[0].lat))) {
          hit = rows[0];
          break;
        }
      } catch (err) {
        if (err instanceof UpstreamError) {
          throw new ApiException(err.status, err.code, err.message);
        }
        throw new ApiException(503, 'EXTERNAL_PROVIDER_UNAVAILABLE', 'Không thể tra cứu tọa độ từ địa chỉ.');
      }
    }

    if (!hit) {
      throw new ApiException(
        404,
        'GEOCODE_NOT_FOUND',
        'Không tìm thấy tọa độ khớp với địa chỉ đã nhập. Thử kiểm tra tên đường hoặc chọn trên bản đồ.',
      );
    }

    const matched = await this.matchVnAdmin(hit.address);
    const resolvedLine1 = query.line1 || extractStreetLine(hit.address, hit.display_name);
    return {
      location: {
        lat: Number(Number(hit.lat).toFixed(6)),
        lng: Number(Number(hit.lon).toFixed(6)),
      },
      ...(resolvedLine1 ? { line1: resolvedLine1 } : {}),
      provinceCode: query.provinceCode ?? matched.provinceCode,
      provinceName: provinceName ?? matched.provinceName,
      wardCode: query.wardCode ?? matched.wardCode,
      wardName: wardName ?? matched.wardName,
      ...(hit.display_name ? { displayText: hit.display_name.slice(0, 400) } : {}),
    };
  }
}
