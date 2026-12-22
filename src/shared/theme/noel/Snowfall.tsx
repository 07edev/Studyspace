import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { NOEL_SNOW } from './noelConfig';
import { noelAccents } from './noelPalette';
import { useNoel } from './SeasonProvider';
import { useReduceMotion } from './useReduceMotion';

type Flake = {
  /** Vị trí ngang, 0–1 theo bề rộng màn hình. */
  x: number;
  size: number;
  duration: number;
  /** Điểm bắt đầu trong vòng rơi, để lúc mở app tuyết đã rải khắp màn hình. */
  phase: number;
  drift: number;
  opacity: number;
  crystal: boolean;
};

const between = (min: number, max: number) => min + Math.random() * (max - min);

const makeFlakes = (count: number): Flake[] =>
  Array.from({ length: count }, (_, i) => {
    const crystal = i % 4 === 0;
    return {
      x: Math.random(),
      size: crystal ? between(9, 13) : between(3, 6.5),
      duration: between(9000, 16000),
      phase: Math.random(),
      drift: between(8, 24),
      opacity: between(0.45, 0.85),
      crystal,
    };
  });

/**
 * Tuyết rơi nhẹ phủ toàn màn hình. Không nhận chạm (pointerEvents none), bị trình đọc màn hình bỏ qua,
 * chuyển động chạy trên luồng native (useNativeDriver) nên không chặn JS khi cuộn.
 */
export function Snowfall() {
  const active = useNoel();
  const reduceMotion = useReduceMotion();
  if (!active || !NOEL_SNOW.enabled || reduceMotion) return null;
  return <SnowLayer />;
}

function SnowLayer() {
  const { width, height } = useWindowDimensions();
  const flakes = useMemo(() => makeFlakes(NOEL_SNOW.flakeCount), []);
  return (
    <View
      style={styles.layer}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID="noel-snowfall"
    >
      {flakes.map((flake, i) => (
        <FallingFlake key={i} flake={flake} width={width} height={height} />
      ))}
    </View>
  );
}

function FallingFlake({ flake, width, height }: { flake: Flake; width: number; height: number }) {
  const progress = useRef(new Animated.Value(flake.phase)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    const fall = (duration: number) =>
      Animated.timing(progress, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      });
    // Rơi nốt phần còn lại của vòng đầu, sau đó lặp từ trên đỉnh.
    const first = fall(flake.duration * (1 - flake.phase));
    first.start(({ finished }) => {
      if (!finished) return;
      progress.setValue(0);
      loop = Animated.loop(fall(flake.duration));
      loop.start();
    });
    return () => {
      first.stop();
      loop?.stop();
    };
  }, [flake, progress]);

  const travel = flake.size * 2;
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-travel, height + travel],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, flake.drift, 0, -flake.drift, 0],
  });
  return (
    <Animated.View
      style={[
        styles.flake,
        { left: flake.x * width, opacity: flake.opacity, transform: [{ translateX }, { translateY }] },
      ]}
    >
      {flake.crystal ? (
        <Crystal size={flake.size} />
      ) : (
        <View
          style={[
            styles.dot,
            { width: flake.size, height: flake.size, borderRadius: flake.size / 2 },
          ]}
        />
      )}
    </Animated.View>
  );
}

// Bông tuyết sáu cánh, vẽ một lần cho mỗi bông; chỉ transform được tạo hiệu ứng.
function Crystal({ size }: { size: number }) {
  const c = size / 2;
  const r = size / 2 - 0.5;
  const arms = [0, 60, 120].map(deg => {
    const a = (deg * Math.PI) / 180;
    return { dx: Math.cos(a) * r, dy: Math.sin(a) * r };
  });
  return (
    <Svg width={size} height={size}>
      {arms.map(({ dx, dy }, i) => (
        <Line
          key={i}
          x1={c - dx}
          y1={c - dy}
          x2={c + dx}
          y2={c + dy}
          stroke={noelAccents.snowTint}
          strokeWidth={1.3}
          strokeLinecap="round"
        />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    pointerEvents: 'none',
    overflow: 'hidden',
  },
  flake: { position: 'absolute', top: 0 },
  dot: {
    backgroundColor: noelAccents.snow,
    borderWidth: 1,
    borderColor: noelAccents.snowTint,
  },
});
