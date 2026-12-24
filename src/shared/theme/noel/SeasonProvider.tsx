import React, { createContext, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { syncLauncherIcon } from './appIcon';
import { getActiveSeason, type Season } from './season';

const SeasonContext = createContext<Season>('default');

/** Mùa sự kiện đang bật ('default' | 'noel' | 'tet'). Ngoài `SeasonProvider` luôn là 'default'. */
export const useSeason = () => useContext(SeasonContext);

/** Noel có đang bật không (hiệu ứng, trang trí). */
export const useNoel = () => useSeason() === 'noel';

/** Chúc mừng năm mới & Tết có đang bật không (hiệu ứng, trang trí). */
export const useTet = () => useSeason() === 'tet';

/**
 * Kiểm tra thời gian lúc mở app và mỗi lần app quay lại từ nền. `now` chỉ để test.
 * Dùng `useMemo` (không lưu kết quả trong `useState`) để khi đổi `SEASON_MODE` lúc dev, Fast Refresh
 * tính lại ngay: Fast Refresh giữ nguyên state nhưng luôn chạy lại `useMemo`.
 */
export function SeasonProvider({
  children,
  now = () => new Date(),
}: PropsWithChildren<{ now?: () => Date }>) {
  const [checks, setChecks] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `checks` buộc kiểm tra lại giờ khi app quay lại.
  const season = useMemo(() => getActiveSeason(now()), [now, checks]);
  const seasonRef = useRef(season);
  seasonRef.current = season;

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') {
        syncLauncherIcon(seasonRef.current);
      } else if (state === 'active') {
        setChecks(c => c + 1);
      }
    });
    return () => sub.remove();
  }, []);
  return <SeasonContext.Provider value={season}>{children}</SeasonContext.Provider>;
}
