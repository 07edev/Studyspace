import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useReduceMotion } from '../noel/useReduceMotion';
import { tetAccents } from './tetPalette';

const BAND_H = 128;
const REVEAL_FALLBACK_MS = 3000;
const CONFETTI_COLORS = [
  tetAccents.red,
  tetAccents.goldBright,
  tetAccents.peach,
  '#F59E0B',
  '#FF6B6B',
  '#FFF2B2',
];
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

const makeConfetti = (count: number): Piece[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (i % 2 ? 0.2 : -0.15);
    const distance = 70 + (i % 4) * 22;
    const round = i % 3 === 0;
    return {
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance * 0.8 - 26,
      rotate: `${(i % 2 ? 1 : -1) * (180 + i * 25)}deg`,
      shape: {
        width: round ? 7 : 5,
        height: round ? 7 : 10,
        borderRadius: round ? 3.5 : 1.5,
        backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      },
    };
  });

/**
 * Modal "Lì xì đầu năm" (ModalHost vẽ ở kiểu `bare`, `dismissible: false`).
 * Nút X chỉ hiện sau khi bao lì xì mở xong và lời chúc hiện ra.
 */
export function TetGiftMessage({ message, onClose }: { message: string; onClose: () => void }) {
  const reduceMotion = useReduceMotion();
  const intro = useRef(new Animated.Value(0)).current;
  const drop = useRef(new Animated.Value(0)).current;
  const flap = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const text = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const twinkle = useRef(new Animated.Value(0)).current;
  const confetti = useMemo(() => makeConfetti(16), []);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const all = [intro, drop, flap, burst, text];
    if (reduceMotion) {
      all.forEach(v => v.setValue(1));
      burst.setValue(0);
      setRevealed(true);
      return;
    }
    const native = { useNativeDriver: true } as const;
    const opening = Animated.sequence([
      Animated.parallel([
        Animated.spring(intro, { toValue: 1, friction: 6, tension: 80, ...native }),
        Animated.spring(drop, { toValue: 1, friction: 5, tension: 60, delay: 120, ...native }),
      ]),
      Animated.timing(flap, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.back(2)),
        ...native,
      }),
      Animated.parallel([
        Animated.timing(burst, {
          toValue: 1,
          duration: 1300,
          easing: Easing.out(Easing.cubic),
          ...native,
        }),
        Animated.timing(text, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.quad),
          ...native,
        }),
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
  }, [reduceMotion, intro, drop, flap, burst, text, pulse, twinkle]);

  return (
    <Animated.View
      testID="tet-gift-message"
      style={[
        styles.card,
        {
          opacity: intro.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
          transform: [{ scale: intro.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }],
        },
      ]}
    >
      <View style={styles.band}>
        <Svg
          width="100%"
          height={BAND_H}
          style={StyleSheet.absoluteFill}
          preserveAspectRatio="none"
          viewBox="0 0 320 128"
        >
          <Defs>
            <LinearGradient id="tetBand" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#D62828" />
              <Stop offset="1" stopColor="#8F141A" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={320} height={128} fill="url(#tetBand)" />
          {[
            [24, 20, 2.2],
            [68, 44, 1.8],
            [118, 16, 2],
            [176, 36, 1.6],
            [220, 14, 2],
            [268, 42, 2.2],
            [298, 18, 1.7],
            [42, 92, 1.8],
            [252, 94, 2],
          ].map(([cx, cy, r], i) => (
            <Circle key={i} cx={cx} cy={cy} r={r} fill={tetAccents.goldLight} opacity={0.55} />
          ))}
          {/* Viền sóng mây kem dưới dải */}
          <Path
            d="M0 118 Q16 108 32 118 Q48 128 64 118 Q80 108 96 118 Q112 128 128 118 Q144 108 160 118 Q176 128 192 118 Q208 108 224 118 Q240 128 256 118 Q272 108 288 118 Q304 128 320 118 V128 H0 Z"
            fill={tetAccents.cream}
          />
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
                  transform: [
                    { scale: shifted.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1.15, 0.6] }) },
                  ],
                },
              ]}
            >
              <GoldStar size={sp.size} />
            </Animated.View>
          );
        })}
        <Text style={styles.kicker}>Chúc mừng năm mới</Text>
        <Text style={styles.title}>Lì xì đầu năm</Text>
        {revealed && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng"
            testID="tet-gift-close"
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.closePressed]}
          >
            <X size={20} color="#FFFFFF" strokeWidth={2.6} />
          </Pressable>
        )}
      </View>

      <View style={styles.envelopeSlot} accessible={false}>
        <Animated.View
          style={[
            styles.glow,
            {
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.44] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] }) }],
            },
          ]}
        />
        <View style={styles.envelopeCircle}>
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
                styles.flap,
                {
                  transform: [
                    { translateY: flap.interpolate({ inputRange: [0, 1], outputRange: [0, -12] }) },
                    { rotate: flap.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-14deg'] }) },
                  ],
                },
              ]}
            >
              <EnvelopeFlap />
            </Animated.View>
            <EnvelopeBody />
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
          <Text style={styles.signatureText}>StudySpace chúc mừng năm mới</Text>
          <View style={styles.rule} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function GoldStar({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" fill={tetAccents.goldLight} />
    </Svg>
  );
}

function EnvelopeFlap() {
  return (
    <Svg width={56} height={22} viewBox="0 0 56 22">
      <Path d="M4 18 Q28 2 52 18 L52 21 H4 Z" fill="#D62828" stroke={tetAccents.goldBright} strokeWidth={1.6} />
      <Circle cx={28} cy={14} r={4} fill={tetAccents.goldBright} />
    </Svg>
  );
}

function EnvelopeBody() {
  return (
    <Svg width={56} height={54} viewBox="0 0 56 54">
      <Rect
        x={4}
        y={0}
        width={48}
        height={52}
        rx={7}
        fill={tetAccents.red}
        stroke={tetAccents.goldBright}
        strokeWidth={1.8}
      />
      <Path d="M4 10 Q28 24 52 10" stroke={tetAccents.goldBright} strokeWidth={1.5} fill="none" />
      <Circle cx={28} cy={29} r={10} fill={tetAccents.goldBright} />
      <Rect x={24.5} y={25.5} width={7} height={7} rx={1} fill={tetAccents.red} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: tetAccents.cream, overflow: 'hidden' },
  band: {
    height: BAND_H,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 22,
  },
  kicker: {
    color: tetAccents.goldLight,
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
  envelopeSlot: {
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
    backgroundColor: tetAccents.goldBright,
  },
  envelopeCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    borderWidth: 3,
    borderColor: '#FCE3B6',
    shadowColor: '#8F141A',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  flap: { zIndex: 1, marginBottom: -8 },
  confetti: { position: 'absolute' },
  body: { paddingHorizontal: 28, paddingTop: 10, paddingBottom: 28, alignItems: 'center' },
  message: { color: '#2A1812', fontSize: 18, lineHeight: 27, fontWeight: '600', textAlign: 'center' },
  signature: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18 },
  rule: { width: 22, height: 1.5, borderRadius: 1, backgroundColor: '#E8B49A' },
  signatureText: { color: tetAccents.redText, fontSize: 13, fontWeight: '700', fontStyle: 'italic' },
});
