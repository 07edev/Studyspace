import { NOEL_PALETTE } from './noel/noelConfig';
import { noelPalettes } from './noel/noelPalette';
import { isNoelActive } from './noel/season';

/** Bảng màu gốc của App. Không sửa khi làm giao diện sự kiện; bảng sự kiện nằm trong `theme/<sự kiện>/`. */
export const defaultColors = {
  background: '#F7F8F3',
  surface: '#FFFFFF',
  ink: '#182E28',
  muted: '#66766E',
  primary: '#285C49',
  primarySoft: '#E8F0E9',
  accent: '#D7EF9A',
  border: '#E3E8DF',
  error: '#A53636',
  errorSoft: '#FFF0EE',
  overlay: 'rgba(13, 31, 24, 0.48)',
} as const;

export type Palette = { readonly [K in keyof typeof defaultColors]: string };

/**
 * Bảng màu Noel có được dùng trong lần mở app này không. Các màn hình đọc `colors` khi nạp module,
 * nên bảng màu chỉ đổi ở lần mở app sau; hiệu ứng và trang trí thì theo `useNoel()` (kiểm tra lại
 * mỗi khi quay lại app).
 */
export const noelPaletteActive = isNoelActive();

export const colors: Palette = noelPaletteActive ? noelPalettes[NOEL_PALETTE] : defaultColors;
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;
export const radii = { sm: 12, md: 20, lg: 28, pill: 999 } as const;
