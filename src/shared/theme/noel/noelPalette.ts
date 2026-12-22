import type { Palette } from '../tokens';

/**
 * Các bảng màu Noel: cùng các khóa với bảng gốc, chỉ khác giá trị, nên mọi nút, tab, link, icon,
 * thẻ, viền đều đổi theo mà không phải sửa màn hình nào. Chọn bảng bằng `NOEL_PALETTE` trong noelConfig.ts.
 */
export const noelPalettes: Record<'red' | 'pine', Palette> = {
  /**
   * Đỏ Noel: nút, tab đang chọn, link và icon chính màu đỏ; chữ xanh thông đậm, nền kem tuyết.
   * Tương phản (WCAG): chữ trắng trên primary 6.65:1, primary trên nền 6.19:1, primary trên
   * primarySoft 5.55:1, ink trên nền 13.8:1, muted trên nền 5.99:1, muted trên primarySoft 5.38:1.
   */
  red: {
    background: '#FBF6EF',
    surface: '#FFFFFF',
    ink: '#1F2A22',
    muted: '#6B5B57',
    primary: '#B3202A',
    primarySoft: '#FBE6E3',
    accent: '#F2C94C',
    border: '#F0DDD6',
    error: '#A53636',
    errorSoft: '#FFF0EE',
    overlay: 'rgba(40, 12, 14, 0.5)',
  },
  /**
   * Xanh thông: nhẹ nhàng, gần bảng gốc; màu đỏ/vàng chỉ ở trang trí.
   * Tương phản: chữ trắng trên primary 8.1:1, primary trên primarySoft 6.9:1, muted trên nền 5.3:1.
   */
  pine: {
    background: '#FBF7F0',
    surface: '#FFFFFF',
    ink: '#14291F',
    muted: '#5C6A62',
    primary: '#1E5A3F',
    primarySoft: '#E5EFE6',
    accent: '#F1D8A0',
    border: '#ECE2D6',
    error: '#A53636',
    errorSoft: '#FFF0EE',
    overlay: 'rgba(12, 30, 22, 0.5)',
  },
};

/** Màu riêng cho trang trí Noel. */
export const noelAccents = {
  red: '#B8322A',
  redSoft: '#FBEDEA',
  /** Chữ đỏ trên redSoft ≈ 6.5:1. */
  redText: '#9E2A23',
  gold: '#D9A63A',
  pine: '#1E5A3F',
  snow: '#FFFFFF',
  /** Tuyết hơi xanh băng để vẫn thấy trên nền sáng. */
  snowTint: '#A9C8DD',
} as const;
