import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** true khi người dùng bật "Giảm chuyển động" trong cài đặt máy; hiệu ứng Noel khi đó đứng yên. */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(value => alive && setReduce(value))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}
