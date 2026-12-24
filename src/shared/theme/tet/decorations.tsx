import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useTet } from '../noel/SeasonProvider';
import { useReduceMotion } from '../noel/useReduceMotion';
import { TET_DECORATIONS } from './tetConfig';
import { tetAccents } from './tetPalette';

/** Bông hoa mai nhỏ gắn góc logo StudySpace khi giao diện Tết bật (chỉ dùng khi logoImage = false). */
export function LogoTetEmblem({ style }: { style?: StyleProp<ViewStyle> }) {
  const active = useTet();
  if (!active || !TET_DECORATIONS.logoEmblem || TET_DECORATIONS.logoImage) return null;
  return (
    <View style={[styles.emblem, style]} accessible={false} testID="tet-logo-emblem">
      <Svg width={22} height={22} viewBox="0 0 22 22">
        {[0, 72, 144, 216, 288].map(deg => {
          const rad = (deg * Math.PI) / 180;
          const cx = 11 + Math.cos(rad) * 5.2;
          const cy = 11 + Math.sin(rad) * 5.2;
          return (
            <Ellipse
              key={deg}
              cx={cx}
              cy={cy}
              rx={4.4}
              ry={3.2}
              fill={tetAccents.goldBright}
              stroke="#D97706"
              strokeWidth={0.5}
              transform={`rotate(${deg} ${cx} ${cy})`}
            />
          );
        })}
        <Circle cx={11} cy={11} r={2.8} fill={tetAccents.red} />
      </Svg>
    </View>
  );
}

/** Thẻ lời chúc năm mới trên Trang chủ. */
export function TetGreeting() {
  const active = useTet();
  if (!active || !TET_DECORATIONS.homeGreeting) return null;
  return (
    <View style={styles.greeting} accessibilityRole="text" testID="tet-greeting">
      <LanternGarland />
      <View style={styles.greetingBody}>
        <GreetingArt />
        <View style={styles.greetingText}>
          <Text style={styles.greetingTitle}>Chúc mừng năm mới!</Text>
          <Text style={styles.greetingSubtitle}>
            Chúc bạn một năm bình an, nhiều cảm hứng và học tập thật suôn sẻ.
          </Text>
        </View>
      </View>
    </View>
  );
}

const LANTERN_COLORS = [tetAccents.red, tetAccents.gold, tetAccents.peachDeep];
const LANTERN_COUNT = 9;
const TWINKLE_MS = 1800;
const DIM = 0.35;
const GROUP_OPACITY = [
  [1, DIM, DIM, 1],
  [DIM, 1, DIM, DIM],
  [DIM, DIM, 1, DIM],
];

function LanternGarland() {
  const reduceMotion = useReduceMotion();
  const twinkle = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(twinkle, {
        toValue: 1,
        duration: TWINKLE_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, twinkle]);

  const opacities = GROUP_OPACITY.map(outputRange =>
    reduceMotion ? 1 : twinkle.interpolate({ inputRange: [0, 1 / 3, 2 / 3, 1], outputRange }),
  );

  return (
    <View style={styles.garland} accessible={false} testID="tet-garland">
      <Svg width="100%" height={14} viewBox="0 0 180 14" preserveAspectRatio="none">
        <Path
          d="M0 3 Q10 9 20 3 T40 3 T60 3 T80 3 T100 3 T120 3 T140 3 T160 3 T180 3"
          stroke={tetAccents.gold}
          strokeWidth={1.1}
          fill="none"
          opacity={0.75}
        />
      </Svg>
      {Array.from({ length: LANTERN_COUNT }, (_, i) => {
        const group = i % LANTERN_COLORS.length;
        const color = LANTERN_COLORS[group];
        return (
          <View key={i} style={[styles.lanternSlot, { left: `${((10 + i * 20) / 180) * 100}%` }]}>
            <View style={styles.lanternCap} />
            <View style={styles.lanternGlowWrap}>
              <Animated.View
                style={[styles.lanternGlow, { backgroundColor: color, opacity: opacities[group] }]}
              />
            </View>
            <Animated.View
              style={[styles.lanternBulb, { backgroundColor: color, opacity: opacities[group] }]}
            />
          </View>
        );
      })}
    </View>
  );
}

// Đèn lồng đỏ vàng kết hợp nhành mai nhỏ.
function GreetingArt() {
  return (
    <Svg width={40} height={44} viewBox="0 0 40 44" accessible={false}>
      <Path d="M16 4 Q20 1 24 4" stroke={tetAccents.gold} strokeWidth={1.6} fill="none" />
      <Rect x={14} y={5} width={12} height={3.5} rx={1.5} fill={tetAccents.gold} />
      <Rect x={7} y={8} width={26} height={22} rx={11} fill={tetAccents.red} />
      <Path d="M15 8 Q12 19 15 30" stroke={tetAccents.goldBright} strokeWidth={1.1} fill="none" opacity={0.85} />
      <Path d="M25 8 Q28 19 25 30" stroke={tetAccents.goldBright} strokeWidth={1.1} fill="none" opacity={0.85} />
      <Circle cx={20} cy={19} r={4.5} fill={tetAccents.goldBright} />
      <Circle cx={20} cy={19} r={1.8} fill={tetAccents.red} />
      <Rect x={14} y={30} width={12} height={3.5} rx={1.5} fill={tetAccents.gold} />
      <Rect x={19} y={33.5} width={2} height={8.5} rx={1} fill={tetAccents.red} />
      <Rect x={16} y={33.5} width={1.4} height={6.5} rx={0.7} fill={tetAccents.goldBright} />
      <Rect x={22.6} y={33.5} width={1.4} height={6.5} rx={0.7} fill={tetAccents.goldBright} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  emblem: { position: 'absolute', top: -7, right: -7 },
  greeting: {
    backgroundColor: tetAccents.redSoft,
    borderRadius: 20,
    overflow: 'hidden',
    paddingBottom: 14,
  },
  garland: { height: 22, marginBottom: 2 },
  lanternSlot: { position: 'absolute', top: 4, width: 16, marginLeft: -8, alignItems: 'center' },
  lanternCap: { width: 5, height: 2.5, borderRadius: 1, backgroundColor: tetAccents.gold },
  lanternBulb: { width: 9, height: 10, borderRadius: 4.5 },
  lanternGlowWrap: { position: 'absolute', top: 1, opacity: 0.3 },
  lanternGlow: { width: 16, height: 16, borderRadius: 8 },
  greetingBody: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  greetingText: { flex: 1, gap: 2 },
  greetingTitle: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: tetAccents.redText },
  greetingSubtitle: { fontSize: 13, lineHeight: 19, color: '#3B241E' },
});
