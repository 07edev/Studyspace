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
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { NOEL_DECORATIONS } from './noelConfig';
import { noelAccents } from './noelPalette';
import { useNoel, useSeason } from './SeasonProvider';
import { useReduceMotion } from './useReduceMotion';
import { TET_DECORATIONS } from '../tet/tetConfig';

/**
 * Trang trí điểm nhấn Noel. Mỗi thành phần tự trả về null khi Noel tắt, nên màn hình gốc chỉ cần
 * đặt sẵn một thẻ và không phải đổi bố cục.
 *
 * Chỗ gắn Lottie: đặt file .json vào `src/assets/noel/lottie/` (xem README ở đó) rồi thay phần
 * `<GreetingArt />` bên dưới bằng LottieView.
 */

/** Logo trong app: bản Noel hoặc Tết theo mùa nếu bật `logoImage`, ngoài ra là logo gốc. */
export function useLogoSource() {
  const season = useSeason();
  if (season === 'noel' && NOEL_DECORATIONS.logoImage) {
    return require('../../../assets/noel/logo-mark-noel.png');
  }
  if (season === 'tet' && TET_DECORATIONS.logoImage) {
    return require('../../../assets/tet/logo-mark-tet.png');
  }
  return require('../../../assets/logo-mark.png');
}

/** Mũ Noel nhỏ đội lệch trên logo; đặt trong khung logo có position relative. */
export function LogoSantaHat({ style }: { style?: StyleProp<ViewStyle> }) {
  const active = useNoel();
  if (!active || !NOEL_DECORATIONS.logoHat || NOEL_DECORATIONS.logoImage) return null;
  return (
    <View style={[styles.hat, style]} accessible={false} testID="noel-logo-hat">
      <Svg width={28} height={24} viewBox="0 0 28 24">
        <Path d="M4 18 C6 9 12 3 21 4 C18 7 17 11 18 17 Z" fill={noelAccents.red} />
        <Circle cx={22} cy={4.5} r={3.2} fill={noelAccents.snow} stroke="#E6E1DA" strokeWidth={0.6} />
        <Rect x={2} y={16} width={19} height={6} rx={3} fill={noelAccents.snow} stroke="#E6E1DA" strokeWidth={0.6} />
      </Svg>
    </View>
  );
}

/** Thẻ lời chúc nhỏ trên Trang chủ. */
export function NoelGreeting() {
  const active = useNoel();
  if (!active || !NOEL_DECORATIONS.homeGreeting) return null;
  return (
    <View style={styles.greeting} accessibilityRole="text" testID="noel-greeting">
      <Garland />
      <View style={styles.greetingBody}>
        <GreetingArt />
        <View style={styles.greetingText}>
          <Text style={styles.greetingTitle}>Giáng sinh an lành!</Text>
          <Text style={styles.greetingSubtitle}>
            Chúc bạn một mùa học tập ấm áp và nhiều cảm hứng.
          </Text>
        </View>
      </View>
    </View>
  );
}

const BULBS = [noelAccents.red, noelAccents.gold, noelAccents.pine];
const BULB_COUNT = 9;
/** Một vòng nhấp nháy (ms): ba nhóm màu lần lượt sáng lên. */
const TWINKLE_MS = 1800;
const DIM = 0.3;
// Mỗi nhóm sáng nhất ở một phần ba của vòng.
const GROUP_OPACITY = [
  [1, DIM, DIM, 1],
  [DIM, 1, DIM, DIM],
  [DIM, DIM, 1, DIM],
];

/**
 * Dây đèn nhấp nháy. Bóng đèn là View (không phải SVG) để opacity chạy bằng native driver,
 * không tốn JS khi cuộn. Đứng yên khi máy bật "Giảm chuyển động".
 */
function Garland() {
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
    <View style={styles.garland} accessible={false} testID="noel-garland">
      <Svg width="100%" height={14} viewBox="0 0 180 14" preserveAspectRatio="none">
        <Path
          d="M0 3 Q10 9 20 3 T40 3 T60 3 T80 3 T100 3 T120 3 T140 3 T160 3 T180 3"
          stroke={noelAccents.pine}
          strokeWidth={1}
          fill="none"
          opacity={0.5}
        />
      </Svg>
      {Array.from({ length: BULB_COUNT }, (_, i) => {
        const group = i % BULBS.length;
        const color = BULBS[group];
        return (
          // Bóng đèn treo ở chỗ dây võng xuống: x = 10 + 20i trên 180.
          <View key={i} style={[styles.bulbSlot, { left: `${((10 + i * 20) / 180) * 100}%` }]}>
            <View style={styles.bulbCap} />
            <View style={styles.bulbGlowWrap}>
              <Animated.View style={[styles.bulbGlow, { backgroundColor: color, opacity: opacities[group] }]} />
            </View>
            <Animated.View style={[styles.bulb, { backgroundColor: color, opacity: opacities[group] }]} />
          </View>
        );
      })}
    </View>
  );
}

// Cây thông nhỏ; thay bằng LottieView nếu có file trong assets/noel/lottie.
function GreetingArt() {
  return (
    <Svg width={40} height={44} viewBox="0 0 40 44" accessible={false}>
      <Path d="M20 3 L31 18 H25 L34 30 H6 L15 18 H9 Z" fill={noelAccents.pine} />
      <Rect x={17} y={30} width={6} height={7} rx={1} fill="#8A5A3B" />
      <Path d="M20 0 L21.4 3.2 L24.8 3.4 L22.2 5.6 L23 9 L20 7.2 L17 9 L17.8 5.6 L15.2 3.4 L18.6 3.2 Z" fill={noelAccents.gold} />
      <Circle cx={16} cy={22} r={1.7} fill={noelAccents.red} />
      <Circle cx={24} cy={26} r={1.7} fill={noelAccents.gold} />
      <Circle cx={21} cy={15} r={1.5} fill={noelAccents.snow} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  hat: { position: 'absolute', top: -13, right: -9, transform: [{ rotate: '18deg' }] },
  greeting: {
    backgroundColor: noelAccents.redSoft,
    borderRadius: 20,
    overflow: 'hidden',
    paddingBottom: 14,
  },
  garland: { height: 22, marginBottom: 2 },
  bulbSlot: { position: 'absolute', top: 4, width: 16, marginLeft: -8, alignItems: 'center' },
  bulbCap: { width: 4, height: 3, borderRadius: 1, backgroundColor: '#5E6B63' },
  bulb: { width: 8, height: 11, borderRadius: 4 },
  // Quầng sáng sau bóng đèn, cùng nhịp với bóng.
  bulbGlowWrap: { position: 'absolute', top: 1, opacity: 0.28 },
  bulbGlow: { width: 16, height: 16, borderRadius: 8 },
  greetingBody: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  greetingText: { flex: 1, gap: 2 },
  greetingTitle: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: noelAccents.redText },
  greetingSubtitle: { fontSize: 13, lineHeight: 19, color: '#3B2A27' },
});
