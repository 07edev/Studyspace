import { normalizeSearchText } from '../../../common/utils/text-normalize';
import { PlaceCategory } from '../place.enums';

export type VnProvinceGeo = {
  code: string;
  name: string;
  lat: number;
  lng: number;
  /** Approximate search radius in meters for province-level POI scans. */
  defaultRadiusMeters: number;
  /** Legacy (pre-2025) province names, common abbreviations, and colloquial aliases. */
  aliases: string[];
};

export const VN_BOUNDS = {
  minLat: 8.0,
  maxLat: 23.5,
  minLng: 102.0,
  maxLng: 110.0,
};

export const isInVietnamBounds = (lat: number, lng: number): boolean =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= VN_BOUNDS.minLat &&
  lat <= VN_BOUNDS.maxLat &&
  lng >= VN_BOUNDS.minLng &&
  lng <= VN_BOUNDS.maxLng;

/** Official 2025 Vietnam 34 provinces/cities + legacy pre-merger aliases. */
export const VN_PROVINCES_GEO: VnProvinceGeo[] = [
  { code: '01', name: 'Thành phố Hà Nội', lat: 21.0285, lng: 105.8542, defaultRadiusMeters: 10000, aliases: ['ha noi', 'hanoi', 'hn', 'ha tay'] },
  { code: '04', name: 'Tỉnh Cao Bằng', lat: 22.6657, lng: 106.2579, defaultRadiusMeters: 8000, aliases: ['cao bang'] },
  { code: '08', name: 'Tỉnh Tuyên Quang', lat: 21.8236, lng: 105.2142, defaultRadiusMeters: 8000, aliases: ['tuyen quang', 'ha giang'] },
  { code: '11', name: 'Tỉnh Điện Biên', lat: 21.386, lng: 103.023, defaultRadiusMeters: 8000, aliases: ['dien bien', 'dien bien phu'] },
  { code: '12', name: 'Tỉnh Lai Châu', lat: 22.3964, lng: 103.4582, defaultRadiusMeters: 8000, aliases: ['lai chau'] },
  { code: '14', name: 'Tỉnh Sơn La', lat: 21.3256, lng: 103.9188, defaultRadiusMeters: 8000, aliases: ['son la'] },
  { code: '15', name: 'Tỉnh Lào Cai', lat: 22.4856, lng: 103.9707, defaultRadiusMeters: 8000, aliases: ['lao cai', 'yen bai', 'sa pa', 'sapa'] },
  { code: '19', name: 'Tỉnh Thái Nguyên', lat: 21.5942, lng: 105.8482, defaultRadiusMeters: 8000, aliases: ['thai nguyen', 'bac kan'] },
  { code: '20', name: 'Tỉnh Lạng Sơn', lat: 21.8537, lng: 106.7615, defaultRadiusMeters: 8000, aliases: ['lang son'] },
  { code: '22', name: 'Tỉnh Quảng Ninh', lat: 20.9599, lng: 107.0425, defaultRadiusMeters: 9000, aliases: ['quang ninh', 'ha long', 'halong'] },
  { code: '24', name: 'Tỉnh Bắc Ninh', lat: 21.1861, lng: 106.0763, defaultRadiusMeters: 8000, aliases: ['bac ninh', 'bac giang'] },
  { code: '25', name: 'Tỉnh Phú Thọ', lat: 21.3227, lng: 105.402, defaultRadiusMeters: 8000, aliases: ['phu tho', 'vinh phuc', 'hoa binh', 'viet tri'] },
  { code: '31', name: 'Thành phố Hải Phòng', lat: 20.8449, lng: 106.6881, defaultRadiusMeters: 9000, aliases: ['hai phong', 'haiphong', 'hp', 'hai duong'] },
  { code: '33', name: 'Tỉnh Hưng Yên', lat: 20.6464, lng: 106.0511, defaultRadiusMeters: 8000, aliases: ['hung yen', 'thai binh'] },
  { code: '37', name: 'Tỉnh Ninh Bình', lat: 20.2506, lng: 105.9745, defaultRadiusMeters: 8000, aliases: ['ninh binh', 'ha nam', 'nam dinh'] },
  { code: '38', name: 'Tỉnh Thanh Hóa', lat: 19.8067, lng: 105.7852, defaultRadiusMeters: 8000, aliases: ['thanh hoa'] },
  { code: '40', name: 'Tỉnh Nghệ An', lat: 18.6796, lng: 105.6813, defaultRadiusMeters: 8000, aliases: ['nghe an', 'tp vinh', 'vinh'] },
  { code: '42', name: 'Tỉnh Hà Tĩnh', lat: 18.3428, lng: 105.9057, defaultRadiusMeters: 8000, aliases: ['ha tinh'] },
  { code: '44', name: 'Tỉnh Quảng Trị', lat: 16.8163, lng: 107.1003, defaultRadiusMeters: 8000, aliases: ['quang tri', 'quang binh', 'dong hoi'] },
  { code: '46', name: 'Thành phố Huế', lat: 16.4637, lng: 107.5909, defaultRadiusMeters: 8000, aliases: ['hue', 'thua thien hue', 'thua thien-hue'] },
  { code: '48', name: 'Thành phố Đà Nẵng', lat: 16.0544, lng: 108.2022, defaultRadiusMeters: 9000, aliases: ['da nang', 'danang', 'dn', 'quang nam', 'hoi an', 'tam ky'] },
  { code: '51', name: 'Tỉnh Quảng Ngãi', lat: 15.1214, lng: 108.8044, defaultRadiusMeters: 8000, aliases: ['quang ngai', 'kon tum'] },
  { code: '52', name: 'Tỉnh Gia Lai', lat: 13.9833, lng: 108.0, defaultRadiusMeters: 8000, aliases: ['gia lai', 'binh dinh', 'quy nhon', 'pleiku'] },
  { code: '56', name: 'Tỉnh Khánh Hòa', lat: 12.2388, lng: 109.1967, defaultRadiusMeters: 8000, aliases: ['khanh hoa', 'nha trang', 'ninh thuan', 'phan rang'] },
  { code: '66', name: 'Tỉnh Đắk Lắk', lat: 12.6667, lng: 108.05, defaultRadiusMeters: 8000, aliases: ['dak lak', 'buon ma thuot', 'phu yen', 'tuy hoa'] },
  { code: '68', name: 'Tỉnh Lâm Đồng', lat: 11.9404, lng: 108.4583, defaultRadiusMeters: 8000, aliases: ['lam dong', 'da lat', 'dalat', 'dak nong', 'binh thuan', 'phan thiet'] },
  { code: '75', name: 'Tỉnh Đồng Nai', lat: 10.9574, lng: 106.8427, defaultRadiusMeters: 9000, aliases: ['dong nai', 'bien hoa', 'binh phuoc'] },
  { code: '79', name: 'Thành phố Hồ Chí Minh', lat: 10.7769, lng: 106.7009, defaultRadiusMeters: 10000, aliases: ['ho chi minh', 'ho chi minh city', 'hcm', 'tphcm', 'tp hcm', 'sai gon', 'saigon', 'sg', 'binh duong', 'thu dau mot', 'ba ria vung tau', 'vung tau', 'thu duc'] },
  { code: '80', name: 'Tỉnh Tây Ninh', lat: 11.3352, lng: 106.1099, defaultRadiusMeters: 8000, aliases: ['tay ninh', 'long an', 'tan an'] },
  { code: '82', name: 'Tỉnh Đồng Tháp', lat: 10.4596, lng: 105.6325, defaultRadiusMeters: 8000, aliases: ['dong thap', 'tien giang', 'my tho', 'cao lanh'] },
  { code: '86', name: 'Tỉnh Vĩnh Long', lat: 10.2537, lng: 105.9722, defaultRadiusMeters: 8000, aliases: ['vinh long', 'ben tre', 'tra vinh'] },
  { code: '91', name: 'Tỉnh An Giang', lat: 10.3864, lng: 105.4352, defaultRadiusMeters: 8000, aliases: ['an giang', 'kien giang', 'rach gia', 'phu quoc', 'long xuyen'] },
  { code: '92', name: 'Thành phố Cần Thơ', lat: 10.0452, lng: 105.7469, defaultRadiusMeters: 8000, aliases: ['can tho', 'cantho', 'hau giang', 'soc trang'] },
  { code: '96', name: 'Tỉnh Cà Mau', lat: 9.1768, lng: 105.1524, defaultRadiusMeters: 8000, aliases: ['ca mau', 'bac lieu'] },
];

export type LegacyAreaCenter = {
  name: string;
  provinceCode: string;
  lat: number;
  lng: number;
  aliases: string[];
};

/** Well-known legacy urban districts & study hubs so searches like "Cầu Giấy", "Quận 1", "Hải Châu" resolve accurately. */
export const VN_LEGACY_AREA_CENTERS: LegacyAreaCenter[] = [
  { name: 'Hoàn Kiếm, Hà Nội', provinceCode: '01', lat: 21.0285, lng: 105.8542, aliases: ['hoan kiem', 'quan hoan kiem'] },
  { name: 'Ba Đình, Hà Nội', provinceCode: '01', lat: 21.0338, lng: 105.8142, aliases: ['ba dinh', 'quan ba dinh'] },
  { name: 'Đống Đa, Hà Nội', provinceCode: '01', lat: 21.0181, lng: 105.8292, aliases: ['dong da', 'quan dong da'] },
  { name: 'Cầu Giấy, Hà Nội', provinceCode: '01', lat: 21.0362, lng: 105.7906, aliases: ['cau giay', 'quan cau giay'] },
  { name: 'Hai Bà Trưng, Hà Nội', provinceCode: '01', lat: 21.0091, lng: 105.8576, aliases: ['hai ba trung', 'quan hai ba trung', 'bach khoa'] },
  { name: 'Thanh Xuân, Hà Nội', provinceCode: '01', lat: 20.9949, lng: 105.8099, aliases: ['thanh xuan', 'quan thanh xuan'] },
  { name: 'Tây Hồ, Hà Nội', provinceCode: '01', lat: 21.0686, lng: 105.8235, aliases: ['tay ho', 'quan tay ho'] },
  { name: 'Hà Đông, Hà Nội', provinceCode: '01', lat: 20.9718, lng: 105.7788, aliases: ['ha dong', 'quan ha dong'] },
  { name: 'Nam Từ Liêm, Hà Nội', provinceCode: '01', lat: 21.0147, lng: 105.7623, aliases: ['nam tu liem', 'my dinh'] },
  { name: 'Quận 1, TP.HCM', provinceCode: '79', lat: 10.7757, lng: 106.7004, aliases: ['quan 1', 'q1', 'ben nghe'] },
  { name: 'Quận 3, TP.HCM', provinceCode: '79', lat: 10.7844, lng: 106.6844, aliases: ['quan 3', 'q3'] },
  { name: 'Quận 5, TP.HCM', provinceCode: '79', lat: 10.754, lng: 106.6634, aliases: ['quan 5', 'q5'] },
  { name: 'Quận 7, TP.HCM', provinceCode: '79', lat: 10.734, lng: 106.7218, aliases: ['quan 7', 'q7', 'phu my hung'] },
  { name: 'Quận 10, TP.HCM', provinceCode: '79', lat: 10.7746, lng: 106.6679, aliases: ['quan 10', 'q10'] },
  { name: 'Bình Thạnh, TP.HCM', provinceCode: '79', lat: 10.8038, lng: 106.7091, aliases: ['binh thanh', 'quan binh thanh'] },
  { name: 'Phú Nhuận, TP.HCM', provinceCode: '79', lat: 10.7992, lng: 106.6803, aliases: ['phu nhuan', 'quan phu nhuan'] },
  { name: 'Tân Bình, TP.HCM', provinceCode: '79', lat: 10.8015, lng: 106.6526, aliases: ['tan binh', 'quan tan binh'] },
  { name: 'Gò Vấp, TP.HCM', provinceCode: '79', lat: 10.8387, lng: 106.6653, aliases: ['go vap', 'quan go vap'] },
  { name: 'Thủ Đức, TP.HCM', provinceCode: '79', lat: 10.8494, lng: 106.7718, aliases: ['thu duc', 'tp thu duc', 'lang dai hoc'] },
  { name: 'Hải Châu, Đà Nẵng', provinceCode: '48', lat: 16.0678, lng: 108.2208, aliases: ['hai chau', 'quan hai chau'] },
  { name: 'Sơn Trà, Đà Nẵng', provinceCode: '48', lat: 16.0862, lng: 108.2397, aliases: ['son tra', 'quan son tra'] },
  { name: 'Ngũ Hành Sơn, Đà Nẵng', provinceCode: '48', lat: 16.0176, lng: 108.2481, aliases: ['ngu hanh son', 'quan ngu hanh son'] },
  { name: 'Thanh Khê, Đà Nẵng', provinceCode: '48', lat: 16.0644, lng: 108.1873, aliases: ['thanh khe', 'quan thanh khe'] },
  { name: 'Ninh Kiều, Cần Thơ', provinceCode: '92', lat: 10.0342, lng: 105.7876, aliases: ['ninh kieu', 'quan ninh kieu'] },
];

const PROVINCE_PREFIXES = ['thanh pho', 'tp', 'tinh'];

export function stripVnPrefix(raw: string, prefixes: string[]): string {
  let norm = normalizeSearchText(raw);
  for (const prefix of prefixes) {
    if (norm.startsWith(`${prefix} `)) {
      norm = norm.slice(prefix.length + 1).trim();
    }
  }
  return norm;
}

export function findProvinceByCode(code?: string): VnProvinceGeo | undefined {
  if (!code) return undefined;
  const padded = code.trim().padStart(2, '0');
  return VN_PROVINCES_GEO.find(p => p.code === padded);
}

/** Resolves either current 2025 province name/code OR legacy province/district alias to province info. */
export function resolveProvinceFromText(raw?: string): VnProvinceGeo | undefined {
  if (!raw?.trim()) return undefined;
  const trimmed = raw.trim();
  if (/^\d{1,2}$/.test(trimmed)) {
    return findProvinceByCode(trimmed);
  }
  const norm = stripVnPrefix(trimmed, PROVINCE_PREFIXES);
  if (!norm) return undefined;

  for (const p of VN_PROVINCES_GEO) {
    const pNorm = stripVnPrefix(p.name, PROVINCE_PREFIXES);
    if (pNorm === norm || p.aliases.includes(norm)) return p;
  }
  for (const p of VN_PROVINCES_GEO) {
    const pNorm = stripVnPrefix(p.name, PROVINCE_PREFIXES);
    if (norm.includes(pNorm) || p.aliases.some(a => a.length >= 4 && norm.includes(a))) {
      return p;
    }
  }
  for (const area of VN_LEGACY_AREA_CENTERS) {
    if (area.aliases.some(a => norm === a || norm.includes(a))) {
      return findProvinceByCode(area.provinceCode);
    }
  }
  return undefined;
}

export function findLegacyAreaInQuery(raw?: string): LegacyAreaCenter | undefined {
  if (!raw?.trim()) return undefined;
  const norm = normalizeSearchText(raw);
  if (!norm) return undefined;
  return VN_LEGACY_AREA_CENTERS.find(area =>
    area.aliases.some(a => a.length >= 3 && (norm === a || norm.includes(a))),
  );
}

/** Nearest province center fallback when coordinates are inside Vietnam but reverse admin text is missing. */
export function nearestProvinceByCoords(lat: number, lng: number): VnProvinceGeo {
  let best = VN_PROVINCES_GEO[0];
  let bestDistSq = Infinity;
  for (const p of VN_PROVINCES_GEO) {
    const dLat = p.lat - lat;
    const dLng = p.lng - lng;
    const dSq = dLat * dLat + dLng * dLng;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
    }
  }
  return best;
}

/** Study-space Vietnamese keyword/synonym classifier supporting accented & non-accented queries. */
export type StudyKeywordIntent = {
  category?: PlaceCategory;
  subcategory?: string;
  osmQueries: string[];
  geoapifyCategories: string[];
};

const SUBCATEGORY_RULES: {
  pattern: RegExp;
  category: PlaceCategory;
  subcategory: string;
  osmQueries: string[];
  geoapifyCategories: string[];
}[] = [
  {
    pattern: /tra sua|bubble tea|milk tea|boba/,
    category: PlaceCategory.CAFE,
    subcategory: 'Trà sữa',
    osmQueries: ['trà sữa', 'bubble tea'],
    geoapifyCategories: ['catering.cafe.tea', 'catering.cafe'],
  },
  {
    pattern: /ca phe sach|cafe sach|book cafe|coffee book|sach cafe/,
    category: PlaceCategory.CAFE,
    subcategory: 'Cà phê sách',
    osmQueries: ['cà phê sách', 'book cafe'],
    geoapifyCategories: ['catering.cafe', 'commercial.books'],
  },
  {
    pattern: /nha sach|hieu sach|bookstore|bookshop|tiem sach/,
    category: PlaceCategory.LIBRARY,
    subcategory: 'Nhà sách',
    osmQueries: ['nhà sách', 'bookstore'],
    geoapifyCategories: ['commercial.books', 'education.library'],
  },
  {
    pattern: /thu vien|library|phong doc/,
    category: PlaceCategory.LIBRARY,
    subcategory: 'Thư viện',
    osmQueries: ['thư viện', 'library'],
    geoapifyCategories: ['education.library'],
  },
  {
    pattern: /cowork|co work|van phong chia se|shared office|working space/,
    category: PlaceCategory.COWORKING,
    subcategory: 'Coworking space',
    osmQueries: ['coworking', 'working space'],
    geoapifyCategories: ['office.coworking'],
  },
  {
    pattern: /tu hoc|phong hoc|study room|study hub|study space|khong gian hoc/,
    category: PlaceCategory.STUDY_ROOM,
    subcategory: 'Không gian tự học',
    osmQueries: ['không gian tự học', 'study space', 'phòng tự học'],
    geoapifyCategories: ['education.library', 'office.coworking', 'catering.cafe'],
  },
  {
    pattern: /ca phe|cafe|coffee|espresso|roastery|tea house|tiem tra/,
    category: PlaceCategory.CAFE,
    subcategory: 'Quán cà phê',
    osmQueries: ['cafe', 'coffee'],
    geoapifyCategories: ['catering.cafe', 'catering.cafe.coffee_shop', 'catering.cafe.tea'],
  },
];

export function detectStudyIntent(rawText?: string, explicitCategory?: PlaceCategory): StudyKeywordIntent {
  const norm = normalizeSearchText(rawText ?? '');
  for (const rule of SUBCATEGORY_RULES) {
    if (norm && rule.pattern.test(norm)) {
      return {
        category: explicitCategory ?? rule.category,
        subcategory: rule.subcategory,
        osmQueries: rule.osmQueries,
        geoapifyCategories: rule.geoapifyCategories,
      };
    }
  }
  switch (explicitCategory) {
    case PlaceCategory.CAFE:
      return {
        category: PlaceCategory.CAFE,
        subcategory: 'Quán cà phê / Trà sữa',
        osmQueries: ['cafe', 'coffee', 'trà sữa'],
        geoapifyCategories: ['catering.cafe', 'catering.cafe.coffee_shop', 'catering.cafe.tea'],
      };
    case PlaceCategory.LIBRARY:
      return {
        category: PlaceCategory.LIBRARY,
        subcategory: 'Thư viện / Nhà sách',
        osmQueries: ['thư viện', 'nhà sách'],
        geoapifyCategories: ['education.library', 'commercial.books'],
      };
    case PlaceCategory.COWORKING:
      return {
        category: PlaceCategory.COWORKING,
        subcategory: 'Coworking space',
        osmQueries: ['coworking'],
        geoapifyCategories: ['office.coworking'],
      };
    case PlaceCategory.STUDY_ROOM:
      return {
        category: PlaceCategory.STUDY_ROOM,
        subcategory: 'Không gian tự học',
        osmQueries: ['study', 'phòng học', 'thư viện'],
        geoapifyCategories: ['education.library', 'office.coworking', 'catering.cafe'],
      };
    default:
      return {
        category: explicitCategory,
        osmQueries: ['cafe', 'library', 'coworking', 'bookstore'],
        geoapifyCategories: [
          'catering.cafe',
          'catering.cafe.coffee_shop',
          'catering.cafe.tea',
          'education.library',
          'office.coworking',
          'commercial.books',
        ],
      };
  }
}

/** Builds normalized search text including old/new administrative aliases for fast accent-insensitive DB queries. */
export function buildPlaceSearchText(input: {
  name: string;
  addressLine1?: string;
  addressDisplay?: string;
  provinceCode?: string;
  category?: PlaceCategory;
  subcategory?: string;
  amenities?: string[];
}): string {
  const parts: string[] = [
    input.name,
    input.addressLine1 ?? '',
    input.addressDisplay ?? '',
    input.subcategory ?? '',
  ];
  const province = findProvinceByCode(input.provinceCode);
  if (province) {
    parts.push(province.name, ...province.aliases);
  }
  if (input.category === PlaceCategory.CAFE) parts.push('ca phe cafe coffee tra sua');
  if (input.category === PlaceCategory.LIBRARY) parts.push('thu vien library nha sach bookstore');
  if (input.category === PlaceCategory.COWORKING) parts.push('coworking space van phong chia se');
  if (input.category === PlaceCategory.STUDY_ROOM) parts.push('phong tu hoc khong gian hoc tap study room');
  if (input.amenities && input.amenities.length > 0) {
    parts.push(...input.amenities);
  }
  const uniqueTokens = new Set(
    normalizeSearchText(parts.join(' '))
      .split(' ')
      .filter(Boolean),
  );
  return [...uniqueTokens].join(' ');
}
