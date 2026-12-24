import { NativeModules, Platform } from 'react-native';
import type { Season } from './season';

type AppIconNative = {
  setSeasonIcon?: (season: Season) => Promise<boolean>;
};

let lastRequested: Season | undefined;

/**
 * Đồng bộ icon ứng dụng ngoài màn hình chính (Android) theo mùa sự kiện.
 * Nên gọi khi app vừa xuống nền (`AppState === 'background'`) để launcher đổi icon mượt mà,
 * không làm gián đoạn lúc người dùng đang thao tác trong app.
 */
export function syncLauncherIcon(season: Season): void {
  if (Platform.OS !== 'android') return;
  const mod = (NativeModules as { AppIcon?: AppIconNative }).AppIcon;
  if (!mod?.setSeasonIcon) return;
  if (lastRequested === season) return;
  lastRequested = season;
  mod.setSeasonIcon(season).catch(() => {
    lastRequested = undefined;
  });
}

/** Chỉ dùng cho test để đặt lại trạng thái đã đồng bộ. */
export function resetLauncherIconSync(): void {
  lastRequested = undefined;
}
