import React, { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { isNoelActive } from './season';

const NoelContext = createContext(false);

/** Noel có đang bật không (hiệu ứng, trang trí). Ngoài `SeasonProvider` luôn là false. */
export const useNoel = () => useContext(NoelContext);

/**
 * Kiểm tra thời gian lúc mở app và mỗi lần app quay lại từ nền. `now` chỉ để test.
 * Dùng `useMemo` (không lưu kết quả trong `useState`) để khi đổi `NOEL_MODE` lúc dev, Fast Refresh
 * tính lại ngay: Fast Refresh giữ nguyên state nhưng luôn chạy lại `useMemo`.
 */
export function SeasonProvider({
  children,
  now = () => new Date(),
}: PropsWithChildren<{ now?: () => Date }>) {
  const [checks, setChecks] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `checks` buộc kiểm tra lại giờ khi app quay lại.
  const active = useMemo(() => isNoelActive(now()), [now, checks]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') setChecks(c => c + 1);
    });
    return () => sub.remove();
  }, []);
  return <NoelContext.Provider value={active}>{children}</NoelContext.Provider>;
}
