import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useModal } from '../../../navigation/ModalCoordinator';
import { useTet } from '../noel/SeasonProvider';
import { useReduceMotion } from '../noel/useReduceMotion';
import { TET_FLYBY, TET_WISH_MESSAGES } from './tetConfig';
import { tetAccents } from './tetPalette';

const LANTERN_W = 86;
const LANTERN_H = 58;
const LIXI_W = 18;
const LIXI_H = 24;
const LIXI_FALL_MS = 2400;
const DROP_AT = 0.5;

let lastWishIndex = -1;

/** Chọn ngẫu nhiên một lời chúc đầu năm, không trùng câu vừa hiện (trừ khi danh sách chỉ có 1 câu). */
export function pickTetWish(
  messages: readonly string[] = TET_WISH_MESSAGES,
  random: () => number = Math.random,
): string | undefined {
  if (messages.length === 0) return undefined;
  let index = Math.floor(random() * messages.length) % messages.length;
  if (messages.length > 1 && index === lastWishIndex) {
    index = (index + 1) % messages.length;
  }
  lastWishIndex = index;
  return messages[index];
}

/**
 * Đèn lồng đỏ vàng bay ngang phía trên màn hình và thả 1 phong bao lì xì, mỗi lần vào app một lần.
 * Bao lì xì rơi xuống thì mở modal `tet-gift`. Phải nằm trong ModalCoordinator.
 */
export function TetFlyby() {
  const active = useTet();
  const reduceMotion = useReduceMotion();
  if (!active || !TET_FLYBY.enabled || reduceMotion) return null;
  return <TetFlybyLayer />;
}

function TetFlybyLayer() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { state, open } = useModal();
  const modalOpen = state.active !== null;
  const flight = useRef(new Animated.Value(0)).current;
  const lixi = useRef(new Animated.Value(0)).current;

  const modalOpenRef = useRef(modalOpen);
  modalOpenRef.current = modalOpen;
  const openRef = useRef(open);
  openRef.current = open;
  const busy = useRef(false);
  const wantFlight = useRef(false);
  const pendingMessage = useRef<string | undefined>(undefined);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  const showMessage = useCallback((message: string) => {
    if (modalOpenRef.current) {
      pendingMessage.current = message;
    } else {
      pendingMessage.current = undefined;
      openRef.current({ name: 'tet-gift', message });
    }
  }, []);

  const fly = useCallback(() => {
    if (busy.current || pendingMessage.current) return;
    if (modalOpenRef.current) {
      wantFlight.current = true;
      return;
    }
    wantFlight.current = false;
    busy.current = true;
    const flightMs = TET_FLYBY.flightSeconds * 1000;
    flight.setValue(0);
    lixi.setValue(0);
    Animated.parallel([
      Animated.timing(flight, {
        toValue: 1,
        duration: flightMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(DROP_AT * flightMs),
        Animated.timing(lixi, {
          toValue: 1,
          duration: LIXI_FALL_MS,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
    later(() => {
      const message = pickTetWish();
      if (message) showMessage(message);
    }, DROP_AT * flightMs + LIXI_FALL_MS);
    later(() => {
      busy.current = false;
    }, flightMs);
  }, [flight, lixi, showMessage]);

  useEffect(() => {
    const pending = timers.current;
    later(fly, TET_FLYBY.firstDelaySeconds * 1000);
    let leftAt: number | undefined;
    const sub = AppState.addEventListener('change', next => {
      if (next === 'background') {
        leftAt = Date.now();
      } else if (next === 'active' && leftAt !== undefined) {
        const away = Date.now() - leftAt;
        leftAt = undefined;
        if (TET_FLYBY.replayOnReturn && away >= TET_FLYBY.minAwaySeconds * 1000) {
          later(fly, TET_FLYBY.firstDelaySeconds * 1000);
        }
      }
    });
    return () => {
      sub.remove();
      pending.forEach(clearTimeout);
      flight.stopAnimation();
      lixi.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fly]);

  useEffect(() => {
    if (modalOpen) return;
    if (pendingMessage.current) {
      showMessage(pendingMessage.current);
    } else if (wantFlight.current) {
      fly();
    }
  }, [modalOpen, showMessage, fly]);

  const top = insets.top + 56;
  const travel = width + LANTERN_W * 2;
  const lixiTop = top + LANTERN_H - 12;
  const fallY = height * 0.36;
  const lanternX = flight.interpolate({ inputRange: [0, 1], outputRange: [-LANTERN_W, width + LANTERN_W] });
  const lanternY = flight.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [6, -6, 4, -8, 6],
  });

  return (
    <View
      style={styles.layer}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID="tet-flyby"
    >
      <Animated.View
        style={[
          styles.lixi,
          {
            top: lixiTop,
            left: -LANTERN_W + DROP_AT * travel + LANTERN_W / 2 - LIXI_W / 2,
            opacity: lixi.interpolate({ inputRange: [0, 0.01, 0.85, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateY: lixi.interpolate({ inputRange: [0, 1], outputRange: [0, fallY] }) },
              { translateX: lixi.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 12, 0] }) },
              { rotate: lixi.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '200deg'] }) },
              { scale: lixi.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 1.8] }) },
            ],
          },
        ]}
      >
        <MiniLiXi />
      </Animated.View>
      <Animated.View
        style={[styles.lantern, { top, transform: [{ translateX: lanternX }, { translateY: lanternY }] }]}
      >
        <FlyingLantern />
      </Animated.View>
    </View>
  );
}

function MiniLiXi() {
  return (
    <Svg width={LIXI_W} height={LIXI_H} viewBox="0 0 18 24">
      <Rect x={1} y={1} width={16} height={22} rx={3} fill={tetAccents.red} stroke={tetAccents.goldBright} strokeWidth={1.2} />
      <Path d="M1 5 Q9 11 17 5" stroke={tetAccents.goldBright} strokeWidth={1.2} fill="none" />
      <Circle cx={9} cy={12} r={2.6} fill={tetAccents.goldBright} />
    </Svg>
  );
}

function FlyingLantern() {
  return (
    <Svg width={LANTERN_W} height={LANTERN_H} viewBox="0 0 86 58">
      {/* Dải mây vàng theo sau */}
      <Path
        d="M6 26 Q14 20 22 26 Q28 31 35 26"
        stroke={tetAccents.goldBright}
        strokeWidth={2}
        strokeLinecap="round"
        fill="none"
        opacity={0.75}
      />
      <Path
        d="M12 34 Q20 30 28 34"
        stroke={tetAccents.goldLight}
        strokeWidth={1.5}
        strokeLinecap="round"
        fill="none"
        opacity={0.7}
      />
      {/* Quai treo */}
      <Path d="M53 6 Q58 2 63 6" stroke={tetAccents.gold} strokeWidth={1.8} fill="none" />
      {/* Nắp trên */}
      <Rect x={50} y={7} width={16} height={4} rx={1.5} fill={tetAccents.gold} />
      {/* Thân đèn lồng */}
      <Rect x={40} y={11} width={36} height={28} rx={14} fill={tetAccents.red} />
      <Path d="M51 11 Q47 25 51 39" stroke={tetAccents.goldBright} strokeWidth={1.3} fill="none" opacity={0.85} />
      <Path d="M65 11 Q69 25 65 39" stroke={tetAccents.goldBright} strokeWidth={1.3} fill="none" opacity={0.85} />
      <Circle cx={58} cy={25} r={5.5} fill={tetAccents.goldBright} />
      <Circle cx={58} cy={25} r={2.4} fill={tetAccents.red} />
      {/* Nắp dưới và tua rua */}
      <Rect x={50} y={39} width={16} height={4} rx={1.5} fill={tetAccents.gold} />
      <Line x1={55} y1={43} x2={53} y2={54} stroke={tetAccents.goldBright} strokeWidth={1.6} strokeLinecap="round" />
      <Line x1={58} y1={43} x2={58} y2={56} stroke={tetAccents.red} strokeWidth={1.8} strokeLinecap="round" />
      <Line x1={61} y1={43} x2={63} y2={54} stroke={tetAccents.goldBright} strokeWidth={1.6} strokeLinecap="round" />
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
  lantern: { position: 'absolute', left: 0 },
  lixi: { position: 'absolute' },
});
