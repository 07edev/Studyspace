import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import { useTet } from '../noel/SeasonProvider';
import { useReduceMotion } from '../noel/useReduceMotion';
import { TET_BLOSSOMS } from './tetConfig';
import { tetAccents } from './tetPalette';

type BlossomKind = 'mai' | 'dao' | 'petal-gold' | 'petal-pink';

type Blossom = {
  x: number;
  size: number;
  duration: number;
  phase: number;
  drift: number;
  opacity: number;
  spin: string;
  kind: BlossomKind;
};

const between = (min: number, max: number) => min + Math.random() * (max - min);

const makeBlossoms = (count: number): Blossom[] =>
  Array.from({ length: count }, (_, i) => {
    const mod = i % 6;
    const kind: BlossomKind =
      mod === 0 ? 'mai' : mod === 3 ? 'dao' : mod % 2 === 0 ? 'petal-gold' : 'petal-pink';
    const isFlower = kind === 'mai' || kind === 'dao';
    return {
      x: Math.random(),
      size: isFlower ? between(12, 16) : between(6, 9),
      duration: between(9500, 16500),
      phase: Math.random(),
      drift: between(10, 28),
      opacity: between(0.5, 0.88),
      spin: `${i % 2 === 0 ? 1 : -1}${between(160, 320).toFixed(0)}deg`,
      kind,
    };
  });

/**
 * Hoa mai vàng và hoa đào hồng rơi nhẹ phủ toàn màn hình khi giao diện Tết bật.
 * Không nhận chạm, bỏ qua bởi trình đọc màn hình, chạy trên native driver.
 */
export function BlossomFall() {
  const active = useTet();
  const reduceMotion = useReduceMotion();
  if (!active || !TET_BLOSSOMS.enabled || reduceMotion) return null;
  return <BlossomLayer />;
}

function BlossomLayer() {
  const { width, height } = useWindowDimensions();
  const items = useMemo(() => makeBlossoms(TET_BLOSSOMS.petalCount), []);
  return (
    <View
      style={styles.layer}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID="tet-blossoms"
    >
      {items.map((item, i) => (
        <FallingBlossom key={i} item={item} width={width} height={height} />
      ))}
    </View>
  );
}

function FallingBlossom({
  item,
  width,
  height,
}: {
  item: Blossom;
  width: number;
  height: number;
}) {
  const progress = useRef(new Animated.Value(item.phase)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    const fall = (duration: number) =>
      Animated.timing(progress, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      });
    const first = fall(item.duration * (1 - item.phase));
    first.start(({ finished }) => {
      if (!finished) return;
      progress.setValue(0);
      loop = Animated.loop(fall(item.duration));
      loop.start();
    });
    return () => {
      first.stop();
      loop?.stop();
    };
  }, [item, progress]);

  const travel = item.size * 2;
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-travel, height + travel],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, item.drift, 0, -item.drift, 0],
  });
  const rotate = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', item.spin],
  });

  return (
    <Animated.View
      style={[
        styles.item,
        {
          left: item.x * width,
          opacity: item.opacity,
          transform: [{ translateX }, { translateY }, { rotate }],
        },
      ]}
    >
      {item.kind === 'mai' || item.kind === 'dao' ? (
        <FivePetalFlower
          size={item.size}
          petal={item.kind === 'mai' ? tetAccents.goldBright : tetAccents.peach}
          center={item.kind === 'mai' ? '#D97706' : tetAccents.goldBright}
        />
      ) : (
        <View
          style={{
            width: item.size,
            height: item.size * 0.65,
            borderRadius: item.size / 2,
            backgroundColor: item.kind === 'petal-gold' ? tetAccents.goldBright : tetAccents.peach,
          }}
        />
      )}
    </Animated.View>
  );
}

function FivePetalFlower({
  size,
  petal,
  center,
}: {
  size: number;
  petal: string;
  center: string;
}) {
  const c = size / 2;
  const dist = size * 0.24;
  const rx = size * 0.22;
  const ry = size * 0.16;
  return (
    <Svg width={size} height={size}>
      {[0, 72, 144, 216, 288].map(deg => {
        const rad = (deg * Math.PI) / 180;
        const cx = c + Math.cos(rad) * dist;
        const cy = c + Math.sin(rad) * dist;
        return (
          <Ellipse
            key={deg}
            cx={cx}
            cy={cy}
            rx={rx}
            ry={ry}
            fill={petal}
            transform={`rotate(${deg} ${cx} ${cy})`}
          />
        );
      })}
      <Circle cx={c} cy={c} r={size * 0.13} fill={center} />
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
  item: { position: 'absolute', top: 0 },
});
