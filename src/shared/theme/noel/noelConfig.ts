/**
 * FILE CẤU HÌNH DUY NHẤT của giao diện sự kiện Noel (chỉ App).
 *
 * Bật/tắt chỉ bằng code, không có nút ngoài giao diện. Muốn test, đổi đúng 1 dòng `NOEL_MODE` bên dưới:
 *   'auto'      → tự động theo khoảng ngày giờ NOEL_WINDOW (giá trị khi chạy thật)
 *   'force-on'  → ép bật giao diện Noel
 *   'force-off' → ép tắt, luôn dùng giao diện gốc
 *
 * Khi tắt hoặc ngoài khoảng thời gian, App dùng nguyên vẹn bảng màu gốc trong `theme/tokens.ts`
 * và không vẽ bất kỳ hiệu ứng/trang trí Noel nào. Không có dữ liệu hay chức năng nào phụ thuộc vào đây.
 */

export type NoelMode = 'auto' | 'force-on' | 'force-off';

/** Chế độ hiện tại. Chạy thật để 'auto'. */
export const NOEL_MODE: NoelMode = 'auto';

export type NoelMoment = {
  /** Ngày trong tháng, 1–31. */
  day: number;
  /** Tháng, 1–12. */
  month: number;
  /** Giờ, 0–23. */
  hour: number;
  /** Phút, 0–59. */
  minute: number;
};

/**
 * Khoảng thời gian Noel theo giờ của thiết bị, không gắn năm nên năm nào cũng tự áp dụng lại.
 * Tính cả phút kết thúc (23:59 nghĩa là đến hết 23:59:59).
 * Khoảng vắt qua năm mới cũng được, ví dụ từ 20/12 đến 02/01.
 */
export const NOEL_WINDOW: { start: NoelMoment; end: NoelMoment } = {
  start: { day: 15, month: 12, hour: 0, minute: 0 },
  end: { day: 26, month: 12, hour: 23, minute: 59 },
};

/**
 * Bảng màu cả app khi Noel bật (nút, tab, link, icon, nền, viền):
 *   'red'  → đỏ Noel, nổi bật
 *   'pine' → xanh thông, nhẹ nhàng gần bảng gốc
 * Bảng màu áp dụng khi mở app (hoặc reload JS khi dev), không đổi giữa chừng.
 */
export const NOEL_PALETTE: 'red' | 'pine' = 'red';

/** Tuyết rơi. Tự tắt khi người dùng bật "Giảm chuyển động" trong cài đặt máy. */
export const NOEL_SNOW = {
  enabled: true,
  /** Số bông tuyết cùng lúc; giữ khoảng 15–30 để nhẹ máy. */
  flakeCount: 24,
} as const;

/** Trang trí điểm nhấn. */
export const NOEL_DECORATIONS = {
  /** Đổi logo trong app sang `src/assets/noel/logo-mark-noel.png` (Welcome, Trang chủ). */
  logoImage: true,
  /** Mũ Noel vẽ bằng SVG đội lên logo gốc; chỉ dùng khi `logoImage` là false. */
  logoHat: true,
  /** Thẻ lời chúc dưới thanh trên cùng của Trang chủ. */
  homeGreeting: true,
} as const;
