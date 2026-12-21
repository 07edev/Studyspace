import { normalizeSearchText } from '../../../common/utils/text-normalize';
import {
  DayOfWeek,
  FieldVerifiedStatus,
  PlaceCategory,
  PlaceOrigin,
} from '../place.enums';
import type {
  FieldStateDoc,
  OpeningDayDoc,
  OpeningIntervalDoc,
  PlaceEntity,
  PlaceSourceDoc,
} from '../schemas/place.schema';
import { haversineMeters } from '../utils/opening-hours.util';
import {
  buildPlaceSearchText,
  detectStudyIntent,
  isInVietnamBounds,
} from './vn-admin-aliases';

export const SOURCE_RELIABILITY: Record<PlaceOrigin, number> = {
  [PlaceOrigin.MANUAL]: 100,
  [PlaceOrigin.USER_SUGGESTION]: 88,
  [PlaceOrigin.GOOGLE_PLACES]: 85,
  [PlaceOrigin.GOONG]: 82,
  [PlaceOrigin.OVERTURE]: 78,
  [PlaceOrigin.FOURSQUARE_OS]: 75,
  [PlaceOrigin.OSM]: 74,
  [PlaceOrigin.GEOAPIFY]: 72,
  [PlaceOrigin.WIKIDATA]: 70,
  [PlaceOrigin.MIXED]: 80,
};

export type NormalizedExternalPlace = {
  provider: PlaceOrigin;
  sourceEngine?: string;
  providerPlaceId: string;
  name: string;
  nameNormalized: string;
  category: PlaceCategory;
  subcategory?: string;
  addressLine1?: string;
  addressText?: string;
  provinceCode?: string;
  wardCode?: string;
  location: { lat: number; lng: number };
  phone?: string;
  website?: string;
  openingHoursRaw?: string;
  hours?: OpeningDayDoc[];
  amenities: string[];
  imageUrl?: string;
  description?: string;
  wikidataId?: string;
  sourceUrl?: string;
  licenseNotice: string;
  storedFields: string[];
  bulkImportAllowed: boolean;
};

export function normalizePlaceName(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '')
    .trim()
    .slice(0, 160);
}

export function normalizeVietnamPhone(raw?: string): string | undefined {
  if (!raw) return undefined;
  const first = raw.split(/[;,/]/)[0]?.trim() ?? '';
  const digits = first.replace(/[^\d+]/g, '');
  if (!digits) return undefined;
  if (digits.startsWith('+84') && digits.length >= 11 && digits.length <= 13) {
    return digits;
  }
  if (digits.startsWith('84') && digits.length >= 10 && digits.length <= 12) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 11) {
    return `+84${digits.slice(1)}`;
  }
  if (digits.length >= 8 && digits.length <= 15) {
    return digits;
  }
  return undefined;
}

export function normalizeWebsiteUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().split(/\s+/)[0];
  if (!trimmed) return undefined;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    if (!parsed.hostname.includes('.')) return undefined;
    return parsed.toString().slice(0, 300);
  } catch {
    return undefined;
  }
}

const OSM_DAY_INDEX: Record<string, number> = {
  mo: 0,
  tu: 1,
  we: 2,
  th: 3,
  fr: 4,
  sa: 5,
  su: 6,
};

const ORDERED_DAYS: DayOfWeek[] = [
  DayOfWeek.MON,
  DayOfWeek.TUE,
  DayOfWeek.WED,
  DayOfWeek.THU,
  DayOfWeek.FRI,
  DayOfWeek.SAT,
  DayOfWeek.SUN,
];

function padTime(hhmm: string): string | undefined {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return undefined;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (h === 24 && min === 0) return '23:59';
  if (h < 0 || h > 23 || min < 0 || min > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function parseTimeRange(segment: string): OpeningIntervalDoc | undefined {
  const m = segment.trim().match(/^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/);
  if (!m) return undefined;
  const open = padTime(m[1]);
  const close = padTime(m[2]);
  if (!open || !close || open === close) return undefined;
  const openMin = Number(open.slice(0, 2)) * 60 + Number(open.slice(3));
  const closeMin = Number(close.slice(0, 2)) * 60 + Number(close.slice(3));
  if (closeMin < openMin) {
    return { open, close, overnight: true };
  }
  return { open, close };
}

function expandDaySpec(spec: string): DayOfWeek[] {
  const result = new Set<DayOfWeek>();
  for (const part of spec.toLowerCase().split(',')) {
    const trimmed = part.trim();
    const range = trimmed.match(/^(mo|tu|we|th|fr|sa|su)\s*-\s*(mo|tu|we|th|fr|sa|su)$/);
    if (range) {
      const start = OSM_DAY_INDEX[range[1]];
      const end = OSM_DAY_INDEX[range[2]];
      let i = start;
      for (let guard = 0; guard < 7; guard += 1) {
        result.add(ORDERED_DAYS[i]);
        if (i === end) break;
        i = (i + 1) % 7;
      }
    } else if (trimmed in OSM_DAY_INDEX) {
      result.add(ORDERED_DAYS[OSM_DAY_INDEX[trimmed]]);
    }
  }
  return [...result];
}

/** Parses common OSM/Geoapify opening_hours strings (24/7, 07:00-22:00, Mo-Fr 08:00-21:00; Sa-Su ...). */
export function parseOsmOpeningHours(raw?: string): OpeningDayDoc[] | undefined {
  if (!raw?.trim()) return undefined;
  const cleaned = raw.trim();
  if (/^24\/7$/i.test(cleaned)) {
    return ORDERED_DAYS.map(day => ({
      day,
      closed: false,
      intervals: [{ open: '00:00', close: '23:59' }],
    }));
  }

  const dayMap = new Map<DayOfWeek, { closed: boolean; intervals: OpeningIntervalDoc[] }>();
  const rules = cleaned.split(';').map(r => r.trim()).filter(Boolean);
  for (const rule of rules) {
    const simpleTime = parseTimeRange(rule);
    if (simpleTime) {
      for (const day of ORDERED_DAYS) {
        dayMap.set(day, { closed: false, intervals: [simpleTime] });
      }
      continue;
    }
    const dayAndRest = rule.match(/^([a-z,\-\s]+?)\s+(.+)$/i);
    if (!dayAndRest) continue;
    const days = expandDaySpec(dayAndRest[1]);
    if (days.length === 0) continue;
    const rest = dayAndRest[2].trim();
    if (/^(off|closed)$/i.test(rest)) {
      for (const d of days) dayMap.set(d, { closed: true, intervals: [] });
      continue;
    }
    const intervals = rest
      .split(',')
      .map(s => parseTimeRange(s))
      .filter((iv): iv is OpeningIntervalDoc => Boolean(iv))
      .slice(0, 3);
    if (intervals.length > 0) {
      for (const d of days) dayMap.set(d, { closed: false, intervals });
    }
  }

  if (dayMap.size === 0) return undefined;
  return ORDERED_DAYS.filter(d => dayMap.has(d)).map(day => ({
    day,
    ...dayMap.get(day)!,
  }));
}

export function extractAmenitiesFromTags(tags: Record<string, string | undefined>): string[] {
  const out = new Set<string>();
  const internet = (tags.internet_access ?? tags.wifi ?? '').toLowerCase();
  if (['wlan', 'yes', 'free', 'wifi'].includes(internet)) out.add('WIFI');
  const ac = (tags.air_conditioning ?? '').toLowerCase();
  if (ac === 'yes') out.add('AIR_CONDITIONER');
  const outdoor = (tags.outdoor_seating ?? '').toLowerCase();
  if (outdoor === 'yes') out.add('OUTDOOR');
  const wheel = (tags.wheelchair ?? '').toLowerCase();
  if (wheel === 'yes' || wheel === 'limited') out.add('WHEELCHAIR');
  const smoking = (tags.smoking ?? '').toLowerCase();
  if (smoking === 'no' || smoking === 'outside') out.add('NO_SMOKING');
  const socket = (tags.socket ?? tags.power_supply ?? tags['electricity'] ?? '').toLowerCase();
  if (socket && socket !== 'no') out.add('POWER_OUTLET');
  const parking = (tags.parking ?? tags.bicycle_parking ?? '').toLowerCase();
  if (parking && parking !== 'no') out.add('PARKING');
  return [...out];
}

const HARD_EXCLUDE_VENUES =
  /\b(tru so lam viec|tru so|ubnd|uy ban nhan dan|so ban nganh|toa an|vien kiem sat|chi cuc|bo chi huy|cong an|benh vien|hospital|phong kham|nha thuoc|cay xang)\b/;

const NON_STUDY_EXCLUDE =
  /\b(clinic|pharmacy|gas station|fuel|hotel|khach san|motel|nha nghi|supermarket|sieu thi|bank|ngan hang|atm|police|karaoke|bar|pub|nightclub|beer club|quan nhau|bia hoi|lau nuong)\b/;

/** Classifies raw external metadata into StudySpace category + subcategory; returns null if irrelevant for study. */
export function classifyStudyPlace(input: {
  name?: string;
  amenity?: string;
  office?: string;
  shop?: string;
  cuisine?: string;
  categories?: string[];
  description?: string;
  fallbackCategory?: PlaceCategory;
}): { category: PlaceCategory; subcategory?: string } | null {
  const joined = [
    input.name ?? '',
    input.amenity ?? '',
    input.office ?? '',
    input.shop ?? '',
    input.cuisine ?? '',
    ...(input.categories ?? []),
    input.description ?? '',
  ].join(' ');
  const norm = normalizeSearchText(joined);
  const nameNorm = normalizeSearchText(input.name ?? '');
  const amenity = (input.amenity ?? '').toLowerCase();
  const office = (input.office ?? '').toLowerCase();
  const shop = (input.shop ?? '').toLowerCase();
  const cuisine = (input.cuisine ?? '').toLowerCase();

  // Always exclude government offices, police, courts, hospitals even if mis-tagged upstream in OSM
  if (HARD_EXCLUDE_VENUES.test(nameNorm)) {
    return null;
  }

  // Exclude clearly non-study venues unless explicitly tagged as study/library/coworking
  if (
    !['cafe', 'library', 'coworking_space', 'study_centre'].includes(amenity) &&
    office !== 'coworking' &&
    shop !== 'books' &&
    shop !== 'coffee' &&
    shop !== 'tea' &&
    NON_STUDY_EXCLUDE.test(norm)
  ) {
    return null;
  }

  if (office === 'coworking' || amenity === 'coworking_space' || /cowork|co work|shared office|working space/.test(norm)) {
    return { category: PlaceCategory.COWORKING, subcategory: 'Coworking space' };
  }
  if (amenity === 'study_centre' || /tu hoc|phong hoc|study room|study hub|study space|khong gian hoc|reading room/.test(norm)) {
    return { category: PlaceCategory.STUDY_ROOM, subcategory: 'Không gian tự học' };
  }
  if (amenity === 'library' || /thu vien|library/.test(norm)) {
    return { category: PlaceCategory.LIBRARY, subcategory: 'Thư viện' };
  }
  if (shop === 'books' || /nha sach|hieu sach|bookstore|bookshop|tiem sach|fahasa|phuong nam book|nha nam/.test(norm)) {
    if (/ca phe|cafe|coffee/.test(norm)) {
      return { category: PlaceCategory.CAFE, subcategory: 'Cà phê sách' };
    }
    return { category: PlaceCategory.LIBRARY, subcategory: 'Nhà sách' };
  }
  if (
    /ca phe sach|cafe sach|book cafe|coffee book|\bbooks?\b.*\b(cafe|coffee|ca phe)\b|\b(cafe|coffee|ca phe)\b.*\bbooks?\b/.test(
      norm,
    )
  ) {
    return { category: PlaceCategory.CAFE, subcategory: 'Cà phê sách' };
  }
  if (/tra sua|bubble tea|milk tea|boba|gong cha|tocotoco|ding tea|koi the|phuc long|katina|mixue|the alley|bobapop|phe la|chago/.test(norm) || cuisine.includes('bubble_tea')) {
    return { category: PlaceCategory.CAFE, subcategory: 'Trà sữa' };
  }
  if (
    amenity === 'cafe' ||
    shop === 'coffee' ||
    shop === 'tea' ||
    /ca phe|cafe|coffee|espresso|roastery|highlands|starbucks|the coffee house|cong ca phe|aha cafe|trung nguyen|kafa|xofa|tranquil|tiem tra|tea house/.test(norm)
  ) {
    return { category: PlaceCategory.CAFE, subcategory: 'Quán cà phê' };
  }

  if (input.fallbackCategory) {
    const intent = detectStudyIntent(joined, input.fallbackCategory);
    return { category: input.fallbackCategory, subcategory: intent.subcategory };
  }
  return null;
}

/** Extracts street house number + normalized street name to prevent merging separate chain branches. */
export function extractStreetFingerprint(address?: string): {
  houseNumber?: string;
  streetNorm?: string;
} {
  if (!address?.trim()) return {};
  const firstSegment = address.split(',')[0]?.trim() ?? '';
  const norm = normalizeSearchText(firstSegment);
  if (!norm) return {};
  // Match leading house number like "123", "12a", "45/2", "so 12"
  const numMatch = norm.match(/^(?:so\s+)?(\d+[a-z]?(?:\/\d+[a-z]?)?)\s+(.+)$/);
  const cleanStreet = (s: string) =>
    s
      .replace(/^(duong|pho|ngo|hem|kien|kiet|ngach|quoc lo|tinh lo|dai lo)\s+/g, '')
      .trim();
  if (numMatch) {
    return {
      houseNumber: numMatch[1],
      streetNorm: cleanStreet(numMatch[2]),
    };
  }
  return { streetNorm: cleanStreet(norm) };
}

/** Token-level Jaccard + substring similarity score in [0, 1]. */
export function computeNameSimilarity(rawA: string, rawB: string): number {
  const a = normalizeSearchText(rawA);
  const b = normalizeSearchText(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.85;
  const setA = new Set(a.split(' ').filter(Boolean));
  const setB = new Set(b.split(' ').filter(Boolean));
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : Number((intersection / union).toFixed(2));
}

export type DedupEvaluation = {
  same: boolean;
  reason: 'EXTERNAL_ID' | 'COORDS_AND_NAME' | 'DIFFERENT_BRANCH' | 'DISTINCT';
  distanceMeters: number;
  similarityScore: number;
};

/**
 * Branch-safe duplicate classifier:
 * - Same (provider, externalId) => always same place.
 * - Distinct branches of the same brand (e.g. Highlands Coffee at 2 addresses or > 85m apart) => NEVER merged.
 * - Two different venues in the same mall (low name similarity) => NEVER merged.
 */
export function evaluateDuplicatePair(
  a: {
    provider?: PlaceOrigin;
    providerPlaceId?: string;
    name: string;
    addressText?: string;
    location: { lat: number; lng: number };
    phone?: string;
  },
  b: {
    provider?: PlaceOrigin;
    providerPlaceId?: string;
    sources?: PlaceSourceDoc[];
    name: string;
    addressText?: string;
    location: { lat: number; lng: number };
    phone?: string;
  },
): DedupEvaluation {
  const distanceMeters = haversineMeters(
    a.location.lat,
    a.location.lng,
    b.location.lat,
    b.location.lng,
  );
  const similarityScore = computeNameSimilarity(a.name, b.name);

  if (a.provider && a.providerPlaceId) {
    if (b.provider === a.provider && b.providerPlaceId === a.providerPlaceId) {
      return { same: true, reason: 'EXTERNAL_ID', distanceMeters, similarityScore: 1 };
    }
    if (
      b.sources?.some(
        s => s.provider === a.provider && s.providerPlaceId === a.providerPlaceId,
      )
    ) {
      return { same: true, reason: 'EXTERNAL_ID', distanceMeters, similarityScore: 1 };
    }
  }

  const fpA = extractStreetFingerprint(a.addressText);
  const fpB = extractStreetFingerprint(b.addressText);

  // Branch protection: if both have house numbers and they differ (and > 25m apart), these are different branches!
  if (
    fpA.houseNumber &&
    fpB.houseNumber &&
    fpA.houseNumber !== fpB.houseNumber &&
    distanceMeters > 25
  ) {
    return { same: false, reason: 'DIFFERENT_BRANCH', distanceMeters, similarityScore };
  }

  // Branch protection: if both have street names and they don't overlap (and > 35m apart), different branches!
  if (
    fpA.streetNorm &&
    fpB.streetNorm &&
    fpA.streetNorm.length >= 4 &&
    fpB.streetNorm.length >= 4 &&
    !fpA.streetNorm.includes(fpB.streetNorm) &&
    !fpB.streetNorm.includes(fpA.streetNorm) &&
    distanceMeters > 35
  ) {
    return { same: false, reason: 'DIFFERENT_BRANCH', distanceMeters, similarityScore };
  }

  // Same brand at two distant locations (> 85m) => different branch, do NOT merge!
  if (similarityScore >= 0.72 && distanceMeters > 85) {
    return { same: false, reason: 'DIFFERENT_BRANCH', distanceMeters, similarityScore };
  }

  // Very similar name + very close location (<= 75m) without street conflict => same place
  if (similarityScore >= 0.72 && distanceMeters <= 75) {
    return { same: true, reason: 'COORDS_AND_NAME', distanceMeters, similarityScore };
  }

  // Moderate similarity + very close (<= 45m) + same phone or same street => same place
  if (similarityScore >= 0.5 && distanceMeters <= 45) {
    const samePhone = Boolean(a.phone && b.phone && a.phone === b.phone);
    const sameStreet = Boolean(
      fpA.streetNorm &&
        fpB.streetNorm &&
        (fpA.streetNorm.includes(fpB.streetNorm) || fpB.streetNorm.includes(fpA.streetNorm)),
    );
    if (samePhone || sameStreet || distanceMeters <= 25) {
      return { same: true, reason: 'COORDS_AND_NAME', distanceMeters, similarityScore };
    }
  }

  return { same: false, reason: 'DISTINCT', distanceMeters, similarityScore };
}

/** Deduplicates candidates across providers using a fast spatial grid while enriching missing fields from merged matches. */
export function deduplicateAndEnrichCandidates(
  groups: NormalizedExternalPlace[][],
): { items: NormalizedExternalPlace[]; duplicatesCollapsed: number } {
  // Interleave across provider groups first so all sources are fairly represented
  const interleaved: NormalizedExternalPlace[] = [];
  const maxLen = groups.reduce((acc, g) => Math.max(acc, g.length), 0);
  for (let i = 0; i < maxLen; i += 1) {
    for (const g of groups) {
      if (g[i]) interleaved.push(g[i]);
    }
  }

  const kept: NormalizedExternalPlace[] = [];
  const byExternalId = new Map<string, NormalizedExternalPlace>();
  const spatialGrid = new Map<string, NormalizedExternalPlace[]>();
  const cellKey = (lat: number, lng: number) => `${Math.floor(lat * 200)}:${Math.floor(lng * 200)}`;
  let duplicatesCollapsed = 0;

  for (const candidate of interleaved) {
    if (!candidate.name || !isInVietnamBounds(candidate.location.lat, candidate.location.lng)) {
      continue;
    }

    const extKey = `${candidate.provider}:${candidate.providerPlaceId}`;
    let existing = byExternalId.get(extKey);

    if (!existing) {
      const cLat = Math.floor(candidate.location.lat * 200);
      const cLng = Math.floor(candidate.location.lng * 200);
      outer: for (let dLat = -1; dLat <= 1; dLat += 1) {
        for (let dLng = -1; dLng <= 1; dLng += 1) {
          const bucket = spatialGrid.get(`${cLat + dLat}:${cLng + dLng}`);
          if (!bucket) continue;
          for (const item of bucket) {
            if (evaluateDuplicatePair(candidate, item).same) {
              existing = item;
              break outer;
            }
          }
        }
      }
    }

    if (!existing) {
      kept.push(candidate);
      byExternalId.set(extKey, candidate);
      const key = cellKey(candidate.location.lat, candidate.location.lng);
      const bucket = spatialGrid.get(key);
      if (bucket) bucket.push(candidate);
      else spatialGrid.set(key, [candidate]);
      continue;
    }

    duplicatesCollapsed += 1;
    if (!existing.addressText && candidate.addressText) {
      existing.addressText = candidate.addressText;
      existing.addressLine1 = existing.addressLine1 ?? candidate.addressLine1;
    }
    if (!existing.phone && candidate.phone && candidate.bulkImportAllowed) {
      existing.phone = candidate.phone;
    }
    if (!existing.website && candidate.website && candidate.bulkImportAllowed) {
      existing.website = candidate.website;
    }
    if ((!existing.hours || existing.hours.length === 0) && candidate.hours && candidate.bulkImportAllowed) {
      existing.hours = candidate.hours;
      existing.openingHoursRaw = existing.openingHoursRaw ?? candidate.openingHoursRaw;
    }
    if (!existing.imageUrl && candidate.imageUrl && candidate.bulkImportAllowed) {
      existing.imageUrl = candidate.imageUrl;
    }
    if (!existing.subcategory && candidate.subcategory) {
      existing.subcategory = candidate.subcategory;
    }
    if (!existing.wikidataId && candidate.wikidataId) {
      existing.wikidataId = candidate.wikidataId;
    }
    if (candidate.amenities.length > 0 && candidate.bulkImportAllowed) {
      existing.amenities = [...new Set([...existing.amenities, ...candidate.amenities])];
    }
    if (!existing.provinceCode && candidate.provinceCode) {
      existing.provinceCode = candidate.provinceCode;
    }
    if (!existing.wardCode && candidate.wardCode) {
      existing.wardCode = candidate.wardCode;
    }
  }

  return { items: kept, duplicatesCollapsed };
}

function isFieldProtected(fieldStates: FieldStateDoc[] | undefined, field: string): boolean {
  if (!fieldStates || fieldStates.length === 0) return false;
  return fieldStates.some(
    fs =>
      (fs.locked || fs.verified === FieldVerifiedStatus.VERIFIED) &&
      (fs.path === field || fs.path.startsWith(`${field}.`) || field.startsWith(`${fs.path}.`)),
  );
}

/**
 * Computes a safe MongoDB $set patch when re-importing / updating an existing place:
 * - NEVER overwrites any field marked `locked: true` or `verified: 'VERIFIED'` in `fieldStates`.
 * - NEVER replaces a higher-trust admin value with lower-trust source data.
 * - Always fills missing metadata & merges the incoming source entry cleanly.
 */
export function buildSafeImportPatch(
  existing: Pick<
    PlaceEntity,
    | 'name'
    | 'category'
    | 'description'
    | 'address'
    | 'location'
    | 'phone'
    | 'website'
    | 'hours'
    | 'amenities'
    | 'fieldStates'
    | 'sources'
    | 'origin'
  >,
  incoming: {
    name?: string;
    category?: PlaceCategory;
    subcategory?: string;
    description?: string;
    addressLine1?: string;
    addressDisplay?: string;
    provinceCode?: string;
    wardCode?: string;
    location?: { lat: number; lng: number };
    phone?: string;
    website?: string;
    hours?: OpeningDayDoc[];
    amenities?: string[];
    source: PlaceSourceDoc;
  },
): { patch: Record<string, unknown>; changedFields: string[] } {
  const existingTrust = SOURCE_RELIABILITY[existing.origin] ?? 70;
  const incomingTrust = SOURCE_RELIABILITY[incoming.source.provider] ?? 70;
  const canUpgradeExistingValues =
    existing.origin !== PlaceOrigin.MANUAL && incomingTrust >= existingTrust;

  const patch: Record<string, unknown> = {};
  const changedFields: string[] = [];

  if (
    incoming.name &&
    incoming.name !== existing.name &&
    canUpgradeExistingValues &&
    !isFieldProtected(existing.fieldStates, 'name') &&
    existing.name.length < 4
  ) {
    patch.name = incoming.name;
    patch.nameNormalized = normalizeSearchText(incoming.name);
    changedFields.push('name');
  }

  if (
    incoming.phone &&
    !existing.phone &&
    !isFieldProtected(existing.fieldStates, 'phone')
  ) {
    patch.phone = incoming.phone;
    changedFields.push('phone');
  }

  if (
    incoming.website &&
    !existing.website &&
    !isFieldProtected(existing.fieldStates, 'website')
  ) {
    patch.website = incoming.website;
    changedFields.push('website');
  }

  if (
    incoming.description &&
    !existing.description &&
    !isFieldProtected(existing.fieldStates, 'description')
  ) {
    patch.description = incoming.description;
    changedFields.push('description');
  }

  if (
    incoming.hours &&
    incoming.hours.length > 0 &&
    (!existing.hours || existing.hours.length === 0) &&
    !isFieldProtected(existing.fieldStates, 'hours')
  ) {
    patch.hours = incoming.hours;
    changedFields.push('hours');
  }

  if (
    incoming.amenities &&
    incoming.amenities.length > 0 &&
    !isFieldProtected(existing.fieldStates, 'amenities')
  ) {
    const mergedAmenities = [...new Set([...(existing.amenities ?? []), ...incoming.amenities])];
    if (mergedAmenities.length > (existing.amenities ?? []).length) {
      patch.amenities = mergedAmenities;
      changedFields.push('amenities');
    }
  }

  if (!isFieldProtected(existing.fieldStates, 'address')) {
    const nextAddress = { ...existing.address };
    let addrChanged = false;
    if (!nextAddress.wardCode && incoming.wardCode) {
      nextAddress.wardCode = incoming.wardCode;
      addrChanged = true;
    }
    if (
      (!nextAddress.line1 || nextAddress.line1 === 'Đang cập nhật') &&
      incoming.addressLine1
    ) {
      nextAddress.line1 = incoming.addressLine1;
      addrChanged = true;
    }
    if (!nextAddress.displayText && incoming.addressDisplay) {
      nextAddress.displayText = incoming.addressDisplay;
      addrChanged = true;
    }
    if (addrChanged) {
      patch.address = nextAddress;
      changedFields.push('address');
    }
  }

  // Merge / refresh source record
  const nextSources: PlaceSourceDoc[] = [...(existing.sources ?? [])];
  const idx = nextSources.findIndex(
    s =>
      s.provider === incoming.source.provider &&
      s.providerPlaceId === incoming.source.providerPlaceId,
  );
  if (idx >= 0) {
    nextSources[idx] = { ...nextSources[idx], ...incoming.source, fetchedAt: new Date() };
  } else {
    nextSources.push({ ...incoming.source, fetchedAt: new Date() });
    changedFields.push('sources');
  }
  patch.sources = nextSources;

  // Refresh searchText whenever metadata changes
  if (changedFields.length > 0) {
    const finalAddress = (patch.address as PlaceEntity['address'] | undefined) ?? existing.address;
    const finalName = (patch.name as string | undefined) ?? existing.name;
    const finalAmenities = (patch.amenities as string[] | undefined) ?? existing.amenities;
    patch.searchText = buildPlaceSearchText({
      name: finalName,
      addressLine1: finalAddress?.line1,
      addressDisplay: finalAddress?.displayText,
      provinceCode: finalAddress?.provinceCode,
      category: existing.category,
      subcategory: incoming.subcategory,
      amenities: finalAmenities,
    });
  }

  return { patch, changedFields };
}
