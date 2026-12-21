import type { PublicAuthor } from './api';
import type { GeoPoint } from './auth';

export type { GeoPoint };

// Shared TV2 (Places & Explore) DTO contracts following G1 REST API Spec section 4 & 7.5.
// Imported by both Mobile App (`src/`) and Web Admin (`web-admin/` via `@contracts/places`).

export type PlaceCategory = 'CAFE' | 'LIBRARY' | 'COWORKING' | 'STUDY_ROOM' | 'OTHER';
export type PlaceOrigin =
  | 'MANUAL'
  | 'OSM'
  | 'WIKIDATA'
  | 'GOOGLE_PLACES'
  | 'GEOAPIFY'
  | 'GOONG'
  | 'OVERTURE'
  | 'FOURSQUARE_OS'
  | 'MIXED'
  | 'USER_SUGGESTION';
export type PlaceSearchProvider =
  | 'OVERPASS'
  | 'PHOTON'
  | 'OSM'
  | 'WIKIDATA'
  | 'GOOGLE_PLACES'
  | 'GEOAPIFY'
  | 'GOONG';
export type OpenDataSource = 'OVERTURE' | 'FOURSQUARE_OS' | 'GEOFABRIK' | 'OSM_OVERPASS';
export type PlaceStatus = 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'DELETED';
export type QuietLevel = 'VERY_QUIET' | 'QUIET' | 'MODERATE' | 'NOISY' | 'UNKNOWN';
export type StudySuitability = 'SOLO' | 'GROUP' | 'BOTH' | 'UNKNOWN';
export type DayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export type AttributeType =
  | 'TEXT'
  | 'NUMBER'
  | 'BOOLEAN'
  | 'SINGLE_SELECT'
  | 'MULTI_SELECT';
export type FieldVerifiedStatus = 'UNVERIFIED' | 'VERIFIED' | 'DISPUTED';
export type ReviewStatus = 'PUBLISHED' | 'HIDDEN' | 'DELETED';
export type SuggestionType = 'CREATE' | 'UPDATE';
export type SuggestionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type TaxonomyItem = {
  id: string;
  code: string;
  name: string;
  parentId?: string;
  active: boolean;
};

export type Address = {
  line1: string;
  wardCode?: string;
  districtCode?: string;
  provinceCode: string;
  countryCode: 'VN';
  displayText?: string;
};

export type OpeningInterval = {
  open: string; // HH:mm
  close: string; // HH:mm
  overnight?: boolean;
};

export type OpeningDay = {
  day: DayOfWeek;
  closed: boolean;
  intervals: OpeningInterval[];
};

export type PriceRange = {
  minVnd: number;
  maxVnd: number;
  note?: string;
  currency: 'VND';
};

export type ImageRef = {
  fileId: string;
  url?: string;
  alt?: string;
  sortOrder: number;
  isCover: boolean;
};

export type UploadedPlaceImage = {
  fileId: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  originalName?: string;
  alt?: string;
};

export type PlaceSource = {
  provider: PlaceOrigin;
  providerPlaceId: string;
  sourceUrl?: string;
  fetchedAt?: string;
  licenseNote?: string;
  storedFields?: string[];
};

export type FieldState = {
  path: string;
  verified: FieldVerifiedStatus;
  locked: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  note?: string;
};

export type AttributeDefinition = {
  id: string;
  key: string;
  label: string;
  type: AttributeType;
  options?: string[];
  unit?: string;
  required: boolean;
  filterable: boolean;
  active: boolean;
  category?: PlaceCategory;
  createdAt?: string;
};

export type AttributeDefinitionWrite = {
  key: string;
  label: string;
  type: AttributeType;
  options?: string[];
  unit?: string;
  required: boolean;
  filterable: boolean;
  active: boolean;
  category?: PlaceCategory;
};

export type AttributePrimitiveValue = string | number | boolean | string[];

export type AttributeValue = {
  definitionId: string;
  value: AttributePrimitiveValue;
};

export type FieldDecision = {
  path: string;
  action?: 'LOCK' | 'UNLOCK';
  verified?: FieldVerifiedStatus;
  reason: string;
};

export type Place = {
  id: string;
  name: string;
  category: PlaceCategory;
  description?: string;
  address: Address;
  location: GeoPoint;
  phone?: string;
  website?: string;
  images: ImageRef[];
  hours: OpeningDay[];
  price?: PriceRange;
  amenities: string[];
  quietLevel: QuietLevel;
  studySuitability: StudySuitability;
  attributes?: AttributeValue[];
  // Admin-only fields (omitted on public redacted endpoints)
  fieldStates?: FieldState[];
  sources?: PlaceSource[];
  origin: PlaceOrigin;
  status: PlaceStatus;
  ratingAverage: number;
  ratingCount: number;
  reviewCount?: number;
  isFavorite?: boolean;
  distanceMeters?: number;
  openNow?: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt?: string;
};

export type PlaceUpsert = {
  name: string;
  category: PlaceCategory;
  description?: string;
  address: Address;
  location: GeoPoint;
  phone?: string;
  website?: string;
  imageFileIds?: string[];
  coverFileId?: string;
  hours?: OpeningDay[];
  price?: PriceRange;
  amenities?: string[];
  quietLevel?: QuietLevel;
  studySuitability?: StudySuitability;
  attributes?: AttributeValue[];
  origin: PlaceOrigin;
  importCandidateToken?: string;
  sourceLinkId?: string;
  status?: PlaceStatus;
  duplicateOverrideReason?: string;
};

export type PlacePatch = {
  name?: string;
  category?: PlaceCategory;
  description?: string | null;
  address?: Address;
  location?: GeoPoint;
  phone?: string | null;
  website?: string | null;
  imageFileIds?: string[];
  coverFileId?: string | null;
  hours?: OpeningDay[];
  price?: PriceRange | null;
  amenities?: string[];
  quietLevel?: QuietLevel;
  studySuitability?: StudySuitability;
  attributes?: AttributeValue[];
  version: number;
};

export type PlaceStatusPatch = {
  status: 'PUBLISHED' | 'HIDDEN' | 'DELETED';
  reason: string;
};

export type PlaceCandidate = {
  candidateToken: string;
  provider: PlaceOrigin;
  sourceEngine?: PlaceSearchProvider;
  providerPlaceId?: string;
  name: string;
  addressText?: string;
  location: GeoPoint;
  category?: PlaceCategory;
  subcategory?: string;
  phone?: string;
  website?: string;
  openingHoursRaw?: string;
  hours?: OpeningDay[];
  amenities?: string[];
  imageUrl?: string;
  provinceCode?: string;
  wardCode?: string;
  distanceMeters?: number;
  existingPlaceId?: string;
  duplicateScore?: number;
  bulkImportAllowed?: boolean;
  expiresAt: string;
  licenseNotice?: string;
};

export type ProviderHealthStatus =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'OPEN'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'UNCONFIGURED';

export type ProviderHealthItem = {
  provider: PlaceSearchProvider;
  label: string;
  configured: boolean;
  cacheable: boolean;
  bulkImportAllowed: boolean;
  status: ProviderHealthStatus;
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  lastLatencyMs?: number;
  lastStatus?: number;
  lastError?: string;
  diagnosticHint?: string;
  openUntil?: string;
  licenseNotice: string;
};

export type BatchImportItemInput = {
  candidateToken: string;
  name: string;
  category?: PlaceCategory;
  addressText?: string;
  provinceCode?: string;
  wardCode?: string;
  location: GeoPoint;
  phone?: string;
  website?: string;
  hours?: OpeningDay[];
  amenities?: string[];
  description?: string;
};

export type BatchImportRequest = {
  items: BatchImportItemInput[];
  defaultStatus?: 'DRAFT' | 'PUBLISHED';
  updateExisting?: boolean;
};

export type BatchImportItemOutcome = {
  name: string;
  provider?: PlaceOrigin;
  status: 'CREATED' | 'UPDATED' | 'DUPLICATE' | 'FAILED';
  placeId?: string;
  message?: string;
};

export type BatchImportResult = {
  jobId: string;
  total: number;
  created: number;
  updated: number;
  duplicates: number;
  failed: number;
  results: BatchImportItemOutcome[];
};

export type OpenDataImportRequest = {
  source: OpenDataSource;
  filePath?: string;
  url?: string;
  provinceCode?: string;
  wardCode?: string;
  category?: PlaceCategory;
  radiusMeters?: number;
  defaultStatus?: 'DRAFT' | 'PUBLISHED';
  updateExisting?: boolean;
  maxRecords?: number;
};

export type ImportJob = {
  id: string;
  source: OpenDataSource | 'BATCH_CANDIDATES';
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

export type PlaceSourceStats = {
  total: number;
  byOrigin: { origin: PlaceOrigin; count: number }[];
  byProvince: { provinceCode: string; provinceName?: string; count: number }[];
  byCategory: { category: PlaceCategory; count: number }[];
  byStatus: { status: PlaceStatus; count: number }[];
};

export type DuplicateCheck = {
  name: string;
  location: GeoPoint;
  address?: Address;
  excludePlaceId?: string;
};

export type DuplicateMatch = {
  placeId: string;
  name: string;
  addressText?: string;
  category: PlaceCategory;
  status: PlaceStatus;
  distanceMeters: number;
  similarityScore: number;
};

export type DuplicateResult = {
  possibleDuplicates: DuplicateMatch[];
  requiresReview: boolean;
};

export type GeocodedLocation = {
  location: GeoPoint;
  line1?: string;
  provinceCode?: string;
  provinceName?: string;
  wardCode?: string;
  wardName?: string;
  displayText?: string;
};

export type PlaceMapFeature = {
  placeId: string;
  name: string;
  location: GeoPoint;
  category: PlaceCategory;
  ratingAverage?: number;
  coverUrl?: string;
};

export type FacetItem = {
  value: string;
  label: string;
  count: number;
};

export type PlaceFacets = {
  categories: FacetItem[];
  amenities: FacetItem[];
  customAttributes: AttributeDefinition[];
};

export type Homepage = {
  categories: TaxonomyItem[];
  nearby: Place[];
  topRated: Place[];
  recentlyUpdated: Place[];
};

export type PlaceHistoryDiff = {
  field: string;
  before?: unknown;
  after?: unknown;
  source?: string;
};

export type PlaceHistory = {
  id: string;
  placeId: string;
  actorId: string;
  changedAt: string;
  diff: PlaceHistoryDiff[];
};

export type BooleanResult = {
  value: boolean;
};

export type Review = {
  id: string;
  placeId: string;
  placeName?: string;
  author: PublicAuthor;
  rating: number;
  content?: string;
  images?: ImageRef[];
  status: ReviewStatus;
  createdAt: string;
  updatedAt?: string;
};

export type ReviewWrite = {
  rating: number;
  content?: string;
  imageFileIds?: string[];
};

export type ContentModerate = {
  action: 'HIDE' | 'RESTORE';
  reason: string;
};

export type SuggestionChange = {
  fieldPath: string;
  oldValue?: unknown;
  newValue: unknown;
  reason: string;
};

export type Suggestion = {
  id: string;
  type: SuggestionType;
  placeId?: string;
  placeName?: string;
  proposedPlace?: PlaceUpsert;
  proposedImages?: ImageRef[];
  changes?: SuggestionChange[];
  evidenceFileIds?: string[];
  status: SuggestionStatus;
  submittedBy: PublicAuthor;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt?: string;
  version: number;
};

export type SuggestionCreate = {
  type: SuggestionType;
  placeId?: string;
  proposedPlace?: PlaceUpsert;
  changes?: SuggestionChange[];
  evidenceFileIds?: string[];
};

export type ModerationDecision = {
  action: 'APPROVE' | 'REJECT';
  reason?: string;
  expectedVersion: number;
};
