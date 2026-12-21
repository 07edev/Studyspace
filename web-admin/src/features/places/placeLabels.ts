import type {
  Address,
  AttributeType,
  DayOfWeek,
  FieldVerifiedStatus,
  GeoPoint,
  OpenDataSource,
  OpeningDay,
  PlaceCategory,
  PlaceOrigin,
  PlaceSearchProvider,
  PlaceStatus,
  PriceRange,
  ProviderHealthStatus,
  QuietLevel,
  ReviewStatus,
  StudySuitability,
  SuggestionStatus,
  SuggestionType,
} from '@contracts/places';

export const PLACE_CATEGORY_LABEL: Record<PlaceCategory, string> = {
  CAFE: 'Quán cà phê',
  LIBRARY: 'Thư viện',
  COWORKING: 'Coworking space',
  STUDY_ROOM: 'Phòng học',
  OTHER: 'Khác',
};
export const PLACE_CATEGORY_OPTIONS = (Object.entries(PLACE_CATEGORY_LABEL) as [PlaceCategory, string][]).map(
  ([value, label]) => ({ value, label }),
);

export const PLACE_ORIGIN_LABEL: Record<PlaceOrigin, string> = {
  MANUAL: 'Nhập thủ công',
  OSM: 'OpenStreetMap',
  WIKIDATA: 'Wikidata',
  GOOGLE_PLACES: 'Google Places',
  GEOAPIFY: 'Geoapify',
  GOONG: 'Goong VN',
  OVERTURE: 'Overture Maps',
  FOURSQUARE_OS: 'Foursquare OS',
  MIXED: 'Tổng hợp',
  USER_SUGGESTION: 'Đề xuất người dùng',
};
export const PLACE_ORIGIN_OPTIONS = (Object.entries(PLACE_ORIGIN_LABEL) as [PlaceOrigin, string][]).map(
  ([value, label]) => ({ value, label }),
);

export const PROVIDER_ENGINE_LABEL: Record<PlaceSearchProvider, string> = {
  OVERPASS: 'OSM Overpass',
  PHOTON: 'Photon OSM',
  OSM: 'OSM Nominatim',
  WIKIDATA: 'Wikidata',
  GEOAPIFY: 'Geoapify',
  GOONG: 'Goong VN',
  GOOGLE_PLACES: 'Google Places (New)',
};

export const PROVIDER_HEALTH_LABEL: Record<ProviderHealthStatus, string> = {
  HEALTHY: 'Hoạt động',
  DEGRADED: 'Suy giảm',
  OPEN: 'Tạm ngắt',
  PERMISSION_DENIED: 'Lỗi quyền 403',
  RATE_LIMITED: 'Giới hạn 429',
  UNCONFIGURED: 'Chưa cấu hình',
};

export const PROVIDER_HEALTH_TONE: Record<
  ProviderHealthStatus,
  'success' | 'warning' | 'danger' | 'neutral' | 'info'
> = {
  HEALTHY: 'success',
  DEGRADED: 'warning',
  OPEN: 'danger',
  PERMISSION_DENIED: 'danger',
  RATE_LIMITED: 'warning',
  UNCONFIGURED: 'neutral',
};

export const OPEN_DATA_SOURCE_LABEL: Record<OpenDataSource, string> = {
  OSM_OVERPASS: 'OpenStreetMap Overpass (quét trực tiếp theo Tỉnh/Phường)',
  OVERTURE: 'Overture Maps Places (GeoJSONSeq / NDJSON)',
  FOURSQUARE_OS: 'Foursquare Open Source Places (CSV / NDJSON)',
  GEOFABRIK: 'Geofabrik Vietnam OSM (GeoJSONSeq / NDJSON)',
};

export const OPEN_DATA_SOURCE_OPTIONS = (
  Object.entries(OPEN_DATA_SOURCE_LABEL) as [OpenDataSource, string][]
).map(([value, label]) => ({ value, label }));

export const PLACE_STATUS_LABEL: Record<PlaceStatus, string> = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đang hiển thị',
  HIDDEN: 'Đã ẩn',
  DELETED: 'Đã xóa',
};
export const PLACE_STATUS_TONE: Record<PlaceStatus, 'info' | 'success' | 'warning' | 'danger' | 'neutral'> = {
  DRAFT: 'neutral',
  PUBLISHED: 'success',
  HIDDEN: 'warning',
  DELETED: 'danger',
};
export const PLACE_STATUS_OPTIONS = (Object.entries(PLACE_STATUS_LABEL) as [PlaceStatus, string][]).map(
  ([value, label]) => ({ value, label }),
);

export const QUIET_LEVEL_LABEL: Record<QuietLevel, string> = {
  VERY_QUIET: 'Rất yên tĩnh',
  QUIET: 'Yên tĩnh',
  MODERATE: 'Vừa phải',
  NOISY: 'Ồn ào',
  UNKNOWN: 'Chưa rõ',
};
export const QUIET_LEVEL_OPTIONS = (Object.entries(QUIET_LEVEL_LABEL) as [QuietLevel, string][]).map(
  ([value, label]) => ({ value, label }),
);

export const STUDY_SUITABILITY_LABEL: Record<StudySuitability, string> = {
  SOLO: 'Học một mình',
  GROUP: 'Học nhóm',
  BOTH: 'Cả hai',
  UNKNOWN: 'Chưa rõ',
};
export const STUDY_SUITABILITY_OPTIONS = (Object.entries(STUDY_SUITABILITY_LABEL) as [StudySuitability, string][]).map(
  ([value, label]) => ({ value, label }),
);

export const DAY_OF_WEEK_ORDER: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
export const DAY_OF_WEEK_LABEL: Record<DayOfWeek, string> = {
  MON: 'Thứ 2',
  TUE: 'Thứ 3',
  WED: 'Thứ 4',
  THU: 'Thứ 5',
  FRI: 'Thứ 6',
  SAT: 'Thứ 7',
  SUN: 'Chủ nhật',
};

export const FIELD_VERIFIED_LABEL: Record<FieldVerifiedStatus, string> = {
  UNVERIFIED: 'Chưa xác minh',
  VERIFIED: 'Đã xác minh',
  DISPUTED: 'Cần đối chiếu',
};
export const FIELD_VERIFIED_TONE: Record<FieldVerifiedStatus, 'neutral' | 'success' | 'warning'> = {
  UNVERIFIED: 'neutral',
  VERIFIED: 'success',
  DISPUTED: 'warning',
};

export const ATTRIBUTE_TYPE_LABEL: Record<AttributeType, string> = {
  TEXT: 'Văn bản',
  NUMBER: 'Số',
  BOOLEAN: 'Có / Không',
  SINGLE_SELECT: 'Chọn một',
  MULTI_SELECT: 'Chọn nhiều',
};
export const ATTRIBUTE_TYPE_OPTIONS = (Object.entries(ATTRIBUTE_TYPE_LABEL) as [AttributeType, string][]).map(
  ([value, label]) => ({ value, label }),
);

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  PUBLISHED: 'Đang hiển thị',
  HIDDEN: 'Đã ẩn',
  DELETED: 'Đã xóa',
};
export const REVIEW_STATUS_TONE: Record<ReviewStatus, 'success' | 'warning' | 'danger'> = {
  PUBLISHED: 'success',
  HIDDEN: 'warning',
  DELETED: 'danger',
};

export const SUGGESTION_TYPE_LABEL: Record<SuggestionType, string> = {
  CREATE: 'Thêm địa điểm mới',
  UPDATE: 'Cập nhật thông tin',
};
export const SUGGESTION_STATUS_LABEL: Record<SuggestionStatus, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
};
export const SUGGESTION_STATUS_TONE: Record<SuggestionStatus, 'warning' | 'success' | 'danger'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};

export const PLACE_FIELD_LABEL: Record<string, string> = {
  name: 'Tên địa điểm',
  category: 'Danh mục',
  description: 'Mô tả',
  address: 'Địa chỉ',
  'address.line1': 'Số nhà, đường',
  'address.wardCode': 'Phường / Xã',
  'address.provinceCode': 'Tỉnh / Thành phố',
  location: 'Tọa độ',
  phone: 'Số điện thoại',
  website: 'Website',
  images: 'Hình ảnh',
  hours: 'Giờ mở cửa',
  price: 'Khoảng giá',
  amenities: 'Tiện ích',
  quietLevel: 'Độ yên tĩnh',
  studySuitability: 'Phù hợp học tập',
  attributes: 'Thuộc tính bổ sung',
  status: 'Trạng thái',
};

export const GOVERNED_FIELD_PATHS = [
  'name',
  'category',
  'address',
  'location',
  'hours',
  'price',
  'amenities',
  'phone',
  'website',
  'quietLevel',
  'studySuitability',
  'description',
  'images',
  'attributes',
] as const;

export const placeFieldLabel = (path: string) => PLACE_FIELD_LABEL[path] ?? path;

export const formatAddress = (address?: Address) =>
  address?.displayText || [address?.line1, address?.wardCode, address?.provinceCode].filter(Boolean).join(', ') || '—';

export const formatCoords = (loc?: GeoPoint) =>
  loc ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}` : '—';

export const formatPriceRange = (price?: PriceRange) => {
  if (!price) return 'Chưa cập nhật';
  const fmt = new Intl.NumberFormat('vi-VN');
  const range = `${fmt.format(price.minVnd)} – ${fmt.format(price.maxVnd)} đ`;
  return price.note ? `${range} (${price.note})` : range;
};

export const defaultOpeningHours = (): OpeningDay[] =>
  DAY_OF_WEEK_ORDER.map(day => ({
    day,
    closed: false,
    intervals: [{ open: '08:00', close: '22:00', overnight: false }],
  }));

export const summarizeHours = (hours?: OpeningDay[]): string => {
  if (!hours || hours.length === 0) return 'Chưa thiết lập giờ mở cửa';
  const openDays = hours.filter(h => !h.closed && h.intervals.length > 0);
  if (openDays.length === 0) return 'Đóng cửa tất cả các ngày';
  const sample = openDays[0].intervals[0];
  return `${openDays.length}/7 ngày mở cửa (vd: ${sample.open}–${sample.close}${sample.overnight ? ' +1 ngày' : ''})`;
};

// Center coordinates of official Vietnam provinces/cities (matching provinces.open-api.vn v2 codes).
export const VN_PROVINCE_CENTERS: Record<string, GeoPoint> = {
  '01': { lat: 21.0285, lng: 105.8542 }, // Thành phố Hà Nội
  '04': { lat: 22.6657, lng: 106.2579 }, // Tỉnh Cao Bằng
  '08': { lat: 21.8236, lng: 105.2142 }, // Tỉnh Tuyên Quang
  '11': { lat: 21.386, lng: 103.023 }, // Tỉnh Điện Biên
  '12': { lat: 22.3964, lng: 103.4582 }, // Tỉnh Lai Châu
  '14': { lat: 21.3256, lng: 103.9188 }, // Tỉnh Sơn La
  '15': { lat: 22.4856, lng: 103.9707 }, // Tỉnh Lào Cai
  '19': { lat: 21.5942, lng: 105.8482 }, // Tỉnh Thái Nguyên
  '20': { lat: 21.8537, lng: 106.7615 }, // Tỉnh Lạng Sơn
  '22': { lat: 20.9599, lng: 107.0425 }, // Quảng Ninh
  '24': { lat: 21.1861, lng: 106.0763 }, // Bắc Ninh
  '25': { lat: 21.3227, lng: 105.402 }, // Tỉnh Phú Thọ
  '31': { lat: 20.8449, lng: 106.6881 }, // Thành phố Hải Phòng
  '33': { lat: 20.6464, lng: 106.0511 }, // Tỉnh Hưng Yên
  '37': { lat: 20.2506, lng: 105.9745 }, // Tỉnh Ninh Bình
  '38': { lat: 19.8067, lng: 105.7852 }, // Tỉnh Thanh Hóa
  '40': { lat: 18.6796, lng: 105.6813 }, // Tỉnh Nghệ An
  '42': { lat: 18.3428, lng: 105.9057 }, // Tỉnh Hà Tĩnh
  '44': { lat: 16.8163, lng: 107.1003 }, // Tỉnh Quảng Trị
  '46': { lat: 16.4637, lng: 107.5909 }, // Thành phố Huế
  '48': { lat: 16.0544, lng: 108.2022 }, // Thành phố Đà Nẵng
  '51': { lat: 15.1214, lng: 108.8044 }, // Tỉnh Quảng Ngãi
  '52': { lat: 13.9833, lng: 108.0 }, // Tỉnh Gia Lai
  '56': { lat: 12.2388, lng: 109.1967 }, // Tỉnh Khánh Hòa
  '66': { lat: 12.6667, lng: 108.05 }, // Tỉnh Đắk Lắk
  '68': { lat: 11.9404, lng: 108.4583 }, // Tỉnh Lâm Đồng
  '75': { lat: 10.9574, lng: 106.8427 }, // Đồng Nai
  '79': { lat: 10.7769, lng: 106.7009 }, // Thành phố Hồ Chí Minh
  '80': { lat: 11.3352, lng: 106.1099 }, // Tỉnh Tây Ninh
  '82': { lat: 10.4596, lng: 105.6325 }, // Tỉnh Đồng Tháp
  '86': { lat: 10.2537, lng: 105.9722 }, // Tỉnh Vĩnh Long
  '91': { lat: 10.3864, lng: 105.4352 }, // Tỉnh An Giang
  '92': { lat: 10.0452, lng: 105.7469 }, // Thành phố Cần Thơ
  '96': { lat: 9.1768, lng: 105.1524 }, // Tỉnh Cà Mau
};
