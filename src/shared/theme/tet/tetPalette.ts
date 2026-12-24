import type { Palette } from '../tokens';

/**
 * Bảng màu Tết & Chúc mừng năm mới: cùng khóa với bảng gốc nên mọi nút, tab, link, icon, thẻ, viền
 * đổi đồng bộ mà không cần sửa màn hình nào. Chọn bằng `TET_PALETTE` trong tetConfig.ts.
 */
export const tetPalettes: Record<'red' | 'gold', Palette> = {
  /**
   * Đỏ son – Vàng mai: nút, tab đang chọn, link màu đỏ son Tết; nền kem ấm, viền vàng nhẹ.
   * Tương phản (WCAG): chữ trắng trên primary 5.9:1, primary trên nền 5.6:1, ink trên nền 15.2:1,
   * muted trên nền 6.1:1.
   */
  red: {
    background: '#FFF9F0',
    surface: '#FFFFFF',
    ink: '#2A1812',
    muted: '#73594F',
    primary: '#C41E24',
    primarySoft: '#FDECE6',
    accent: '#F5B82E',
    border: '#F2DFC8',
    error: '#9B2226',
    errorSoft: '#FFF0EE',
    overlay: 'rgba(42, 16, 12, 0.5)',
  },
  /**
   * Vàng ấm – Đỏ trầm: nhẹ nhàng hơn, giữ nét trang trọng ngày xuân.
   */
  gold: {
    background: '#FFFBF2',
    surface: '#FFFFFF',
    ink: '#2A1D12',
    muted: '#6E5D4F',
    primary: '#A83226',
    primarySoft: '#FBEEDB',
    accent: '#E8B339',
    border: '#EFE1C6',
    error: '#9B2226',
    errorSoft: '#FFF0EE',
    overlay: 'rgba(42, 24, 12, 0.5)',
  },
};

/** Màu riêng cho trang trí Tết (hoa mai, hoa đào, đèn lồng, bao lì xì). */
export const tetAccents = {
  red: '#C41E24',
  redDark: '#8F141A',
  redSoft: '#FDECE6',
  /** Chữ đỏ đậm trên nền kem/redSoft ≈ 7.2:1. */
  redText: '#9B181E',
  gold: '#E5A922',
  goldBright: '#F7C948',
  goldLight: '#FFE799',
  peach: '#F48FB1',
  peachDeep: '#E0648F',
  cream: '#FFF9F0',
} as const;
