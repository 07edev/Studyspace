import {
  NOEL_MODE,
  NOEL_WINDOW,
  type NoelMode,
  type NoelMoment,
} from './noelConfig';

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
