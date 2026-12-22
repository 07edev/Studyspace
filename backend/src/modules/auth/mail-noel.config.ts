/**
 * Bật/tắt giao diện Noel cho EMAIL (mail OTP, mail mời quản trị). Cùng cách bật tắt với App
 * (`src/shared/theme/noel/noelConfig.ts`): đổi đúng 1 dòng `NOEL_MAIL_MODE`.
 *   'auto'      → tự động theo NOEL_MAIL_WINDOW (giá trị khi chạy thật)
 *   'force-on'  → ép gửi mail kiểu Noel
 *   'force-off' → luôn gửi mail kiểu thường
 *
 * Backend là gói riêng nên không import được file cấu hình của App: khi đổi khoảng ngày Noel bên App,
 * đổi luôn NOEL_MAIL_WINDOW ở đây cho khớp.
 */

export type NoelMailMode = 'auto' | 'force-on' | 'force-off';

/** Chế độ hiện tại. Chạy thật để 'auto'. */
export const NOEL_MAIL_MODE: NoelMailMode = 'auto';

export type NoelMoment = { day: number; month: number; hour: number; minute: number };

/** Giống NOEL_WINDOW của App: không gắn năm, tính cả phút kết thúc, có thể vắt qua năm mới. */
export const NOEL_MAIL_WINDOW: { start: NoelMoment; end: NoelMoment } = {
  start: { day: 15, month: 12, hour: 0, minute: 0 },
  end: { day: 26, month: 12, hour: 23, minute: 59 },
};

/** Máy chủ có thể chạy UTC; App tính theo giờ thiết bị người dùng (Việt Nam) nên mail tính theo giờ VN. */
export const NOEL_MAIL_TIMEZONE = 'Asia/Ho_Chi_Minh';

const toMinutes = (m: NoelMoment) => ((m.month * 32 + m.day) * 24 + m.hour) * 60 + m.minute;

function momentIn(now: Date, timeZone: string): NoelMoment {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      day: 'numeric',
      month: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map(p => [p.type, Number(p.value)]),
  );
  return { day: parts.day, month: parts.month, hour: parts.hour, minute: parts.minute };
}

export function isNoelMail(
  now: Date = new Date(),
  mode: NoelMailMode = NOEL_MAIL_MODE,
  window = NOEL_MAIL_WINDOW,
): boolean {
  if (mode === 'force-on') return true;
  if (mode === 'force-off') return false;
  const t = toMinutes(momentIn(now, NOEL_MAIL_TIMEZONE));
  const start = toMinutes(window.start);
  const end = toMinutes(window.end);
  return start <= end ? t >= start && t <= end : t >= start || t <= end;
}
