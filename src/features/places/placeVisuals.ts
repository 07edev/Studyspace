import type { ImageSourcePropType } from 'react-native';
import { BookOpen, Briefcase, Coffee, LampDesk, Sparkles } from 'lucide-react-native';
import { API_BASE_URL } from '../../shared/config';
import type { Place, PlaceCategory } from '../../shared/contracts/places';

const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

const CAFE_COVER = require('../../assets/places/cafe.jpg') as ImageSourcePropType;
const LIBRARY_COVER = require('../../assets/places/library.jpg') as ImageSourcePropType;
const COWORKING_COVER = require('../../assets/places/coworking.jpg') as ImageSourcePropType;
const STUDY_ROOM_COVER = require('../../assets/places/study_room.jpg') as ImageSourcePropType;
const OTHER_COVER = require('../../assets/places/other.jpg') as ImageSourcePropType;

export const CATEGORY_COVER_ASSET: Record<PlaceCategory, ImageSourcePropType> = {
  CAFE: CAFE_COVER,
  LIBRARY: LIBRARY_COVER,
  COWORKING: COWORKING_COVER,
  STUDY_ROOM: STUDY_ROOM_COVER,
  OTHER: OTHER_COVER,
};

export const CATEGORY_ICON = {
  CAFE: Coffee,
  LIBRARY: BookOpen,
  COWORKING: Briefcase,
  STUDY_ROOM: LampDesk,
  OTHER: Sparkles,
} as const;

export const AMENITY_LABEL: Record<string, string> = {
  WIFI: 'Wi-Fi',
  POWER_OUTLET: 'Ổ cắm',
  AIR_CONDITIONER: 'Điều hòa',
  OUTDOOR: 'Ngoài trời',
  PARKING: 'Gửi xe',
  WHEELCHAIR: 'Lối xe lăn',
  NO_SMOKING: 'Không khói thuốc',
  QUIET_ZONE: 'Khu yên tĩnh',
  MEETING_ROOM: 'Phòng họp nhóm',
  DRINKS: 'Đồ uống',
};

export const formatAmenityLabel = (code: string): string => AMENITY_LABEL[code] ?? code;

/** Resolves backend-relative media paths (e.g. `/api/v1/places/media/:id`) against the active API origin. */
export function resolveMediaUrl(url?: string): string | undefined {
  if (!url) {
    return undefined;
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return undefined;
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }
  return trimmed.startsWith('/') ? `${API_ORIGIN}${trimmed}` : `${API_ORIGIN}/${trimmed}`;
}

/** Returns the place's real uploaded cover image when available, or its editorial category cover artwork. */
export function resolvePlaceCoverSource(place: Pick<Place, 'images' | 'category'>): ImageSourcePropType {
  const realUrl = resolveMediaUrl(place.images.find(i => i.isCover)?.url ?? place.images[0]?.url);
  if (realUrl) {
    return { uri: realUrl };
  }
  return CATEGORY_COVER_ASSET[place.category] ?? OTHER_COVER;
}
