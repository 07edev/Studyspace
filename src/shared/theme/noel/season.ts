import {
  NOEL_MODE,
  NOEL_WINDOW,
  SEASON_MODE,
  type NoelMode,
  type NoelMoment,
  type SeasonMode,
} from './noelConfig';
import { solarToLunar } from '../tet/lunar';
import { TET_WINDOW } from '../tet/tetConfig';

export type Season = 'default' | 'noel' | 'tet';

// Thứ tự trong năm theo phút; chỉ dùng để so sánh nên mọi tháng tính như 31 ngày.
const minuteOfYear = (m: NoelMoment) =>
  ((m.month * 31 + m.day) * 24 + m.hour) * 60 + m.minute;

/** Noel có đang bật tại thời điểm `date` (giờ thiết bị) hay không. */
export function isNoelActive(
  date: Date = new Date(),
  mode: NoelMode = NOEL_MODE,
  window: { start: NoelMoment; end: NoelMoment } = NOEL_WINDOW,
): boolean {
  if (mode === 'force-on') return true;
  if (mode === 'force-off') return false;
  const now = minuteOfYear({
    day: date.getDate(),
    month: date.getMonth() + 1,
    hour: date.getHours(),
    minute: date.getMinutes(),
  });
  const start = minuteOfYear(window.start);
  const end = minuteOfYear(window.end);
  // start > end: khoảng vắt qua năm mới (ví dụ 20/12 → 02/01).
  return start <= end ? now >= start && now <= end : now >= start || now <= end;
}

/**
 * Chúc mừng năm mới & Tết có đang bật tại thời điểm `date` (giờ thiết bị) hay không:
 * từ 00:00 ngày 26/12 dương lịch đến hết ngày Rằm tháng Giêng (15/01 âm lịch Việt Nam).
 */
export function isTetActive(date: Date = new Date()): boolean {
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();

  // Từ 26/12 dương lịch đến hết 31/12 dương lịch.
  if (
    month > TET_WINDOW.startSolar.month ||
    (month === TET_WINDOW.startSolar.month && day >= TET_WINDOW.startSolar.day)
  ) {
    return true;
  }

  // Từ 01/01 dương lịch trở đi: đổi sang âm lịch Việt Nam (UTC+7).
  const lunar = solarToLunar(day, month, year, 7);
  // Vẫn còn thuộc năm âm lịch cũ (tháng 11, 12 âm trước Mùng 1 Tết).
  if (lunar.year < year) return true;
  // Trong tháng Giêng năm âm lịch mới (không tính tháng nhuận), đến hết Rằm 15/01 âm lịch.
  if (
    lunar.year === year &&
    !lunar.isLeap &&
    lunar.month === TET_WINDOW.endLunar.month &&
    lunar.day <= TET_WINDOW.endLunar.day
  ) {
    return true;
  }
  return false;
}

/** Xác định mùa sự kiện đang bật tại thời điểm `date`. */
export function getActiveSeason(
  date: Date = new Date(),
  seasonMode: SeasonMode = SEASON_MODE,
  noelMode: NoelMode = NOEL_MODE,
): Season {
  if (seasonMode === 'force-noel') return 'noel';
  if (seasonMode === 'force-tet') return 'tet';
  if (seasonMode === 'force-off') return 'default';

  // Tương thích ngược nếu dev hoặc test chỉ chỉnh NOEL_MODE.
  if (noelMode === 'force-on') return 'noel';
  if (noelMode === 'force-off') return 'default';

  if (isNoelActive(date, 'auto', NOEL_WINDOW)) return 'noel';
  if (isTetActive(date)) return 'tet';
  return 'default';
}
