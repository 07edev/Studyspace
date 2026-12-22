import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { noelAccents } from './noelPalette';
import { useReduceMotion } from './useReduceMotion';

const BAND_H = 128;
const GIFT_W = 64;
/** Dự phòng nếu callback hoạt ảnh không chạy: chuỗi mở quà dài khoảng 1,5–2 giây. */
const REVEAL_FALLBACK_MS = 3000;
const CONFETTI_COLORS = [noelAccents.red, noelAccents.gold, '#2E8B57', '#2F6FA3', '#F28AB2', '#FFFFFF'];
const SPARKLES = [
  { left: 28, top: 26, size: 14, phase: 0 },
  { left: 78, top: 70, size: 9, phase: 0.33 },
  { right: 76, top: 22, size: 11, phase: 0.6 },
  { right: 30, top: 74, size: 15, phase: 0.15 },
];

type Piece = {
  dx: number;
  dy: number;
  rotate: string;
  shape: { width: number; height: number; borderRadius: number; backgroundColor: string };
};

// Pháo giấy tung từ hộp quà ra mọi hướng, hơi lệch lên trên.
const makeConfetti = (count: number): Piece[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (i % 2 ? 0.2 : -0.15);
    const distance = 70 + (i % 4) * 22;
    const round = i % 3 === 0;
    return {
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance * 0.8 - 26,
      rotate: `${(i % 2 ? 1 : -1) * (180 + i * 25)}deg`,
      // Mảnh tròn và mảnh chữ nhật xen kẽ.
      shape: {
        width: round ? 7 : 5,
        height: round ? 7 : 10,
        borderRadius: round ? 3.5 : 1.5,
        backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      },
    };
  });

/**
 * Modal "Quà từ ông già Noel" (ModalHost vẽ ở kiểu `bare`: không có thanh tiêu đề chung).
 * Chỉ có nút X, chỉ hiện sau khi thông điệp đã mở xong; không tự đóng, không đóng bằng chạm nền hay nút Back. Hiệu ứng: thẻ nảy lên, hộp quà rơi xuống rồi bật nắp, pháo giấy tung ra,
 * thông điệp trượt lên, sao lấp lánh và vòng sáng nhịp nhàng. Tắt hết khi bật "Giảm chuyển động".
 */
export function NoelGiftMessage({ message, onClose }: { message: string; onClose: () => void }) {
  const reduceMotion = useReduceMotion();
  const intro = useRef(new Animated.Value(0)).current;
  const drop = useRef(new Animated.Value(0)).current;
  const lid = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const text = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const twinkle = useRef(new Animated.Value(0)).current;
  const confetti = useMemo(() => makeConfetti(16), []);
  // Chỉ cho đóng khi thông điệp đã mở xong (hộp quà bật nắp và chữ hiện ra).
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const all = [intro, drop, lid, burst, text];
    if (reduceMotion) {
      all.forEach(v => v.setValue(1));
      burst.setValue(0); // không tung pháo giấy
      setRevealed(true);
      return;
    }
    const native = { useNativeDriver: true } as const;
    const opening = Animated.sequence([
      Animated.parallel([
        Animated.spring(intro, { toValue: 1, friction: 6, tension: 80, ...native }),
        Animated.spring(drop, { toValue: 1, friction: 5, tension: 60, delay: 120, ...native }),
      ]),
      Animated.timing(lid, { toValue: 1, duration: 320, easing: Easing.out(Easing.back(2)), ...native }),
      Animated.parallel([
        Animated.timing(burst, { toValue: 1, duration: 1300, easing: Easing.out(Easing.cubic), ...native }),
        Animated.timing(text, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), ...native }),
      ]),
    ]);
    const loops = Animated.parallel([
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), ...native }),
          Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), ...native }),
        ]),
      ),
      Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: 1800, easing: Easing.linear, ...native })),
    ]);
    setRevealed(false);
    // Thông điệp hiện xong (dù hoạt ảnh bị ngắt) thì mới hiện nút đóng.
    const revealTimer = setTimeout(() => setRevealed(true), REVEAL_FALLBACK_MS);
    opening.start(() => {
      clearTimeout(revealTimer);
      setRevealed(true);
    });
    loops.start();
    return () => {
      clearTimeout(revealTimer);
      opening.stop();
      loops.stop();
    };
  }, [reduceMotion, intro, drop, lid, burst, text, pulse, twinkle]);

  return (
    <Animated.View
      testID="noel-gift-message"
      style={[
        styles.card,
        {
          opacity: intro.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
          transform: [{ scale: intro.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }],
        },
      ]}
    >
      {/* Dải đầu: đỏ chuyển sắc, chấm tuyết, sao lấp lánh */}
      <View style={styles.band}>
        <Svg width="100%" height={BAND_H} style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 320 128">
          <Defs>
            <LinearGradient id="noelBand" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#D4343A" />
              <Stop offset="1" stopColor="#8E1B22" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={320} height={128} fill="url(#noelBand)" />
          {[
            [22, 18, 2], [64, 44, 1.6], [118, 14, 2.2], [170, 36, 1.4], [214, 12, 1.8],
            [262, 40, 2.1], [300, 16, 1.5], [40, 92, 1.7], [140, 100, 1.3], [250, 96, 1.9], [296, 110, 1.4],
          ].map(([cx, cy, r], i) => (
            <Circle key={i} cx={cx} cy={cy} r={r} fill="#FFFFFF" opacity={0.55} />
          ))}
          {/* Viền tuyết dưới dải */}
          <Path d="M0 118 Q10 110 20 118 Q30 126 40 118 Q50 110 60 118 Q70 126 80 118 Q90 110 100 118 Q110 126 120 118 Q130 110 140 118 Q150 126 160 118 Q170 110 180 118 Q190 126 200 118 Q210 110 220 118 Q230 126 240 118 Q250 110 260 118 Q270 126 280 118 Q290 110 300 118 Q310 126 320 118 V128 H0 Z" fill="#FFF8F2" />
        </Svg>
        {SPARKLES.map((sp, i) => {
          const shifted = Animated.modulo(Animated.add(twinkle, sp.phase), 1);
          return (
            <Animated.View
              key={i}
              style={[
                styles.sparkle,
                { left: sp.left, right: sp.right, top: sp.top },
                {
                  opacity: shifted.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 1, 0.25] }),
                  transform: [{ scale: shifted.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1.15, 0.6] }) }],
                },
              ]}
            >
              <Star size={sp.size} />
            </Animated.View>
          );
        })}
        <Text style={styles.kicker}>Giáng sinh an lành</Text>
        <Text style={styles.title}>Quà từ ông già Noel</Text>
        {revealed && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng"
            testID="noel-gift-close"
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.closePressed]}
          >
            <X size={20} color="#FFFFFF" strokeWidth={2.6} />
          </Pressable>
        )}
      </View>

      {/* Hộp quà nằm giữa ranh giới dải đầu và thân thẻ */}
      <View style={styles.giftSlot} accessible={false}>
        <Animated.View
          style={[
            styles.glow,
            {
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.42] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] }) }],
            },
          ]}
        />
        <View style={styles.giftCircle}>
          <Animated.View
            style={{
              transform: [
                { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-70, 0] }) },
                { scale: drop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
              ],
            }}
          >
            <Animated.View
              style={[
                styles.lid,
                {
                  transform: [
                    { translateY: lid.interpolate({ inputRange: [0, 1], outputRange: [0, -16] }) },
                    { translateX: lid.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) },
                    { rotate: lid.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-20deg'] }) },
                  ],
                },
              ]}
            >
              <GiftLid />
            </Animated.View>
            <GiftBody />
          </Animated.View>
        </View>
        {confetti.map((p, i) => (
          <Animated.View
            key={i}
            style={[
              styles.confetti,
              p.shape,
              {
                opacity: burst.interpolate({ inputRange: [0, 0.05, 0.75, 1], outputRange: [0, 1, 1, 0] }),
                transform: [
                  { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
                  // Bay ra rồi rơi xuống một chút như có trọng lực.
                  { translateY: burst.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, p.dy, p.dy + 28] }) },
                  { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ['0deg', p.rotate] }) },
                ],
              },
            ]}
          />
        ))}
      </View>

      <Animated.View
        style={[
          styles.body,
          {
            opacity: text,
            transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
          },
        ]}
      >
        <Text style={styles.message} accessibilityRole="text">
          {message}
        </Text>
        <View style={styles.signature}>
          <View style={styles.rule} />
          <Text style={styles.signatureText}>Ông già Noel</Text>
          <View style={styles.rule} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function Star({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" fill="#FFE7A3" />
    </Svg>
  );
}

function GiftLid() {
  return (
    <Svg width={GIFT_W + 8} height={30} viewBox="0 0 72 30">
      <Path d="M36 14 C26 0 14 4 22 14 Z M36 14 C46 0 58 4 50 14 Z" fill={noelAccents.gold} />
      <Circle cx={36} cy={14} r={3.4} fill="#C48A22" />
      <Rect x={0} y={13} width={72} height={15} rx={4} fill="#C62828" />
      <Rect x={31} y={13} width={10} height={15} fill={noelAccents.gold} />
    </Svg>
  );
}

function GiftBody() {
  return (
    <Svg width={GIFT_W + 8} height={44} viewBox="0 0 72 44">
      <Rect x={4} y={0} width={64} height={42} rx={5} fill={noelAccents.red} />
      <Rect x={4} y={0} width={64} height={7} fill="#00000022" />
      <Rect x={31} y={0} width={10} height={42} fill={noelAccents.gold} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFF8F2', overflow: 'hidden' },
  band: {
    height: BAND_H,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 22,
  },
  kicker: {
    color: '#FFE7A3',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  title: { color: '#FFFFFF', fontSize: 21, lineHeight: 28, fontWeight: '800', marginTop: 2 },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  closePressed: { backgroundColor: 'rgba(255, 255, 255, 0.35)' },
  sparkle: { position: 'absolute' },
  giftSlot: {
    height: 116,
    marginTop: -46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: '#FFC94D',
  },
  giftCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
    borderWidth: 3,
    borderColor: '#FBE3DE',
    shadowColor: '#8E1B22',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  lid: { zIndex: 1, marginBottom: -2 },
  confetti: { position: 'absolute' },
  body: { paddingHorizontal: 28, paddingTop: 10, paddingBottom: 28, alignItems: 'center' },
  message: { color: '#2A1714', fontSize: 18, lineHeight: 27, fontWeight: '600', textAlign: 'center' },
  signature: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18 },
  rule: { width: 28, height: 1.5, borderRadius: 1, backgroundColor: '#E8B4AD' },
  signatureText: { color: noelAccents.redText, fontSize: 13, fontWeight: '700', fontStyle: 'italic' },
});
