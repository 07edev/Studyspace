/**
 * Bật/tắt giao diện sự kiện cho EMAIL (mail OTP, mail mời quản trị). Đồng bộ lịch với App:
 *   - Noel: 20/12 00:00 → hết 25/12 (23:59) giờ Việt Nam
 *   - Chúc mừng năm mới & Tết: 26/12 00:00 dương lịch → hết ngày Rằm tháng Giêng (15/01 âm lịch VN)
 *
 * Muốn ép giao diện khi test, đổi 1 dòng `MAIL_SEASON_MODE` bên dưới:
 *   'auto'       → tự động theo lịch Việt Nam (giá trị khi chạy thật)
 *   'force-noel' → ép gửi mail kiểu Noel
 *   'force-tet'  → ép gửi mail kiểu Chúc mừng năm mới & Tết
 *   'force-off'  → luôn gửi mail kiểu thường
 */

import { solarToLunar } from './lunar';
import type { MailTheme } from './mail-templates';

export type MailSeasonMode = 'auto' | 'force-noel' | 'force-tet' | 'force-off';

/** Chế độ hiện tại. Chạy thật để 'auto'. */
export const MAIL_SEASON_MODE: MailSeasonMode = 'auto';

export type NoelMailMode = 'auto' | 'force-on' | 'force-off';

/** Giữ tương thích ngược; chạy thật để 'auto'. */
export const NOEL_MAIL_MODE: NoelMailMode = 'auto';

export type NoelMoment = { day: number; month: number; hour: number; minute: number };

/** Giống NOEL_WINDOW của App: 20/12 00:00 → hết 25/12 23:59 giờ Việt Nam. */
export const NOEL_MAIL_WINDOW: { start: NoelMoment; end: NoelMoment } = {
  start: { day: 20, month: 12, hour: 0, minute: 0 },
  end: { day: 25, month: 12, hour: 23, minute: 59 },
};

/** Giống TET_WINDOW của App: 26/12 dương lịch → hết Rằm tháng Giêng (15/01 âm lịch). */
export const TET_MAIL_WINDOW = {
  startSolar: { day: 26, month: 12 },
  endLunar: { day: 15, month: 1 },
} as const;

/** Máy chủ có thể chạy UTC; App tính theo giờ thiết bị người dùng (Việt Nam) nên mail tính theo giờ VN. */
export const NOEL_MAIL_TIMEZONE = 'Asia/Ho_Chi_Minh';

const toMinutes = (m: NoelMoment) => ((m.month * 32 + m.day) * 24 + m.hour) * 60 + m.minute;

function momentIn(now: Date, timeZone: string): NoelMoment & { year: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      day: 'numeric',
      month: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map(p => [p.type, Number(p.value)]),
  );
  return {
    year: parts.year,
    day: parts.day,
    month: parts.month,
    hour: parts.hour,
    minute: parts.minute,
  };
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

export function isTetMail(now: Date = new Date()): boolean {
  const vn = momentIn(now, NOEL_MAIL_TIMEZONE);
  if (
    vn.month > TET_MAIL_WINDOW.startSolar.month ||
    (vn.month === TET_MAIL_WINDOW.startSolar.month && vn.day >= TET_MAIL_WINDOW.startSolar.day)
  ) {
    return true;
  }
  const lunar = solarToLunar(vn.day, vn.month, vn.year, 7);
  if (lunar.year < vn.year) return true;
  return (
    lunar.year === vn.year &&
    !lunar.isLeap &&
    lunar.month === TET_MAIL_WINDOW.endLunar.month &&
    lunar.day <= TET_MAIL_WINDOW.endLunar.day
  );
}

export function getMailTheme(
  now: Date = new Date(),
  seasonMode: MailSeasonMode = MAIL_SEASON_MODE,
  noelMode: NoelMailMode = NOEL_MAIL_MODE,
): MailTheme {
  if (seasonMode === 'force-noel') return 'noel';
  if (seasonMode === 'force-tet') return 'tet';
  if (seasonMode === 'force-off') return 'default';

  if (noelMode === 'force-on') return 'noel';
  if (noelMode === 'force-off') return 'default';

  if (isNoelMail(now, 'auto', NOEL_MAIL_WINDOW)) return 'noel';
  if (isTetMail(now)) return 'tet';
  return 'default';
}
