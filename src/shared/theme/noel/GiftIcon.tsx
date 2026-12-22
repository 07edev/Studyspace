import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

/** Hộp quà có nơ, dùng khi ông già Noel thả quà và trong modal thông điệp. */
export function GiftIcon({ box, ribbon, size = 18 }: { box: string; ribbon: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18">
      <Rect x={1.5} y={5} width={15} height={12} rx={1.5} fill={box} />
      <Rect x={0.5} y={3} width={17} height={4} rx={1.2} fill={box} />
      <Rect x={7.8} y={3} width={2.4} height={14} fill={ribbon} />
      <Path d="M9 3 C6 0 3.5 1.5 6 3 Z M9 3 C12 0 14.5 1.5 12 3 Z" fill={ribbon} />
    </Svg>
  );
}
