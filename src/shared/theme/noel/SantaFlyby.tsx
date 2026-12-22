import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Line, Path, Rect } from 'react-native-svg';
import { useModal } from '../../../navigation/ModalCoordinator';
import { GiftIcon } from './GiftIcon';
import { NOEL_GIFT_MESSAGES, NOEL_SANTA } from './noelConfig';
import { noelAccents } from './noelPalette';
import { useNoel } from './SeasonProvider';
import { useReduceMotion } from './useReduceMotion';

const SANTA_W = 132;
const SANTA_H = 58;
/** Vị trí bao quà trên xe, tính từ mép trái hình. */
const SACK_X = 26;
const GIFT_SIZE = 18;
const GIFT_FALL_MS = 2400;
/** Quà được thả ở giữa đường bay, tức giữa màn hình. */
const DROP_AT = 0.5;

let lastMessageIndex = -1;

/** Chọn ngẫu nhiên một thông điệp, không trùng câu vừa hiện (trừ khi danh sách chỉ có 1 câu). */
export function pickGiftMessage(
  messages: readonly string[] = NOEL_GIFT_MESSAGES,
  random: () => number = Math.random,
): string | undefined {
  if (messages.length === 0) return undefined;
  let index = Math.floor(random() * messages.length) % messages.length;
  if (messages.length > 1 && index === lastMessageIndex) {
    index = (index + 1) % messages.length;
  }
  lastMessageIndex = index;
  return messages[index];
}

/**
 * Ông già Noel bay ngang phía trên màn hình và thả 1 hộp quà, mỗi lần vào app một lần (mở app, hoặc quay
 * lại sau khi rời app ít nhất NOEL_SANTA.minAwaySeconds). Quà rơi xuống thì mở modal `noel-gift`.
 * Phải nằm trong ModalCoordinator. Lớp bay không nhận chạm; chuyển động chạy native driver.
 */
export function SantaFlyby() {
  const active = useNoel();
  const reduceMotion = useReduceMotion();
  if (!active || !NOEL_SANTA.enabled || reduceMotion) return null;
  return <SantaLayer />;
}

function SantaLayer() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { state, open } = useModal();
  const modalOpen = state.active !== null;
  const flight = useRef(new Animated.Value(0)).current;
  const gift = useRef(new Animated.Value(0)).current;

  // Trạng thái lượt thả quà, giữ trong ref để hẹn giờ và AppState luôn đọc giá trị mới nhất.
  const modalOpenRef = useRef(modalOpen);
  modalOpenRef.current = modalOpen;
  const openRef = useRef(open);
  openRef.current = open;
  const busy = useRef(false); // đang bay hoặc quà đang rơi
  const wantFlight = useRef(false); // đến lượt bay nhưng đang có modal khác
  const pendingMessage = useRef<string | undefined>(undefined); // quà đã rơi nhưng đang có modal khác
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  const showMessage = useCallback((message: string) => {
    if (modalOpenRef.current) {
      pendingMessage.current = message;
    } else {
      pendingMessage.current = undefined;
      openRef.current({ name: 'noel-gift', message });
    }
  }, []);

  const fly = useCallback(() => {
    if (busy.current || pendingMessage.current) return;
    // Lớp bay nằm dưới modal native: đang có modal thì để dành tới khi đóng.
    if (modalOpenRef.current) {
      wantFlight.current = true;
      return;
    }
    wantFlight.current = false;
    busy.current = true;
    const flightMs = NOEL_SANTA.flightSeconds * 1000;
    flight.setValue(0);
    gift.setValue(0);
    Animated.parallel([
      Animated.timing(flight, { toValue: 1, duration: flightMs, easing: Easing.linear, useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(DROP_AT * flightMs),
        Animated.timing(gift, {
          toValue: 1,
          duration: GIFT_FALL_MS,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
    // Hẹn giờ bằng JS (không dựa vào callback hoạt ảnh) để quà luôn mở đúng lúc.
    later(() => {
      const message = pickGiftMessage();
      if (message) showMessage(message);
    }, DROP_AT * flightMs + GIFT_FALL_MS);
    later(() => {
      busy.current = false;
    }, flightMs);
  }, [flight, gift, showMessage]);

  // Mỗi lần vào app: mở app thì bay sau firstDelaySeconds; quay lại sau khi rời đủ lâu thì bay lần nữa.
  useEffect(() => {
    const pending = timers.current;
    later(fly, NOEL_SANTA.firstDelaySeconds * 1000);
    let leftAt: number | undefined;
    const sub = AppState.addEventListener('change', next => {
      if (next === 'background') {
        leftAt = Date.now();
      } else if (next === 'active' && leftAt !== undefined) {
        const away = Date.now() - leftAt;
        leftAt = undefined;
        if (NOEL_SANTA.replayOnReturn && away >= NOEL_SANTA.minAwaySeconds * 1000) {
          later(fly, NOEL_SANTA.firstDelaySeconds * 1000);
        }
      }
    });
    return () => {
      sub.remove();
      pending.forEach(clearTimeout);
      flight.stopAnimation();
      gift.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fly]);

  // Modal khác vừa đóng: mở quà đã rơi, hoặc bay lượt đang chờ.
  useEffect(() => {
    if (modalOpen) return;
    if (pendingMessage.current) {
      showMessage(pendingMessage.current);
    } else if (wantFlight.current) {
      fly();
    }
  }, [modalOpen, showMessage, fly]);

  const top = insets.top + 56;
  const travel = width + SANTA_W * 2;
  const giftTop = top + SANTA_H - 14;
  const fallY = height * 0.36;
  // Bắt đầu và kết thúc ngoài màn hình, nên lúc nghỉ không thấy gì.
  const santaX = flight.interpolate({ inputRange: [0, 1], outputRange: [-SANTA_W, width + SANTA_W] });
  const santaY = flight.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [6, -6, 4, -8, 6],
  });

  return (
    <View
      style={styles.layer}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID="noel-santa"
    >
      <Animated.View
        style={[
          styles.gift,
          {
            top: giftTop,
            left: -SANTA_W + DROP_AT * travel + SACK_X - GIFT_SIZE / 2,
            opacity: gift.interpolate({ inputRange: [0, 0.01, 0.85, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateY: gift.interpolate({ inputRange: [0, 1], outputRange: [0, fallY] }) },
              { translateX: gift.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 10, 0] }) },
              { rotate: gift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-180deg'] }) },
              // Phồng lên lúc chạm đích, như được mở ra, rồi modal thông điệp hiện.
              { scale: gift.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 1.8] }) },
            ],
          },
        ]}
      >
        <GiftIcon box={noelAccents.red} ribbon={noelAccents.gold} size={GIFT_SIZE} />
      </Animated.View>
      <Animated.View
        style={[styles.santa, { top, transform: [{ translateX: santaX }, { translateY: santaY }] }]}
      >
        <SantaSleigh />
      </Animated.View>
    </View>
  );
}

// Xe trượt, ông già Noel và một chú tuần lộc mũi đỏ, bay sang phải.
function SantaSleigh() {
  return (
    <Svg width={SANTA_W} height={SANTA_H} viewBox="0 0 132 58">
      {/* Dây cương */}
      <Path d="M66 30 Q82 24 98 27" stroke={noelAccents.gold} strokeWidth={1.4} fill="none" />
      {/* Tuần lộc */}
      <Line x1={98} y1={34} x2={94} y2={46} stroke="#6B4226" strokeWidth={2.2} strokeLinecap="round" />
      <Line x1={103} y1={35} x2={106} y2={46} stroke="#6B4226" strokeWidth={2.2} strokeLinecap="round" />
      <Line x1={113} y1={34} x2={110} y2={46} stroke="#6B4226" strokeWidth={2.2} strokeLinecap="round" />
      <Line x1={117} y1={33} x2={121} y2={44} stroke="#6B4226" strokeWidth={2.2} strokeLinecap="round" />
      <Ellipse cx={107} cy={30} rx={13} ry={6.5} fill="#8A5A3B" />
      <Path d="M116 27 L121 17 L126 19 L120 30 Z" fill="#8A5A3B" />
      <Ellipse cx={124.5} cy={17} rx={5} ry={3.6} fill="#8A5A3B" />
      <Path d="M121 13 L118 6 M119.5 9 L115.5 8 M124 13 L126 5 M125.2 8.5 L129 7" stroke="#6B4226" strokeWidth={1.4} strokeLinecap="round" />
      <Circle cx={129.2} cy={17.6} r={2} fill="#E53935" />
      <Circle cx={124} cy={15.6} r={0.8} fill="#2B1B10" />
      {/* Bao quà */}
      <Ellipse cx={26} cy={26} rx={10} ry={9} fill="#9C6B3F" />
      <Path d="M21 18 Q26 14 31 18" stroke="#6B4226" strokeWidth={1.4} fill="none" />
      {/* Ông già Noel */}
      <Circle cx={44} cy={27} r={10} fill={noelAccents.red} />
      <Circle cx={46} cy={13.5} r={5.5} fill="#F5C9A5" />
      <Ellipse cx={47} cy={19.5} rx={5.2} ry={4.2} fill={noelAccents.snow} />
      <Circle cx={48.4} cy={13.2} r={0.9} fill="#2B1B10" />
      <Circle cx={50} cy={15.6} r={1.2} fill="#E8968A" />
      <Path d="M40.5 9.5 Q46 1.5 52 8.5 L56 4.5 L52.5 10.5 Z" fill={noelAccents.red} />
      <Rect x={40} y={8.4} width={12.5} height={2.8} rx={1.4} fill={noelAccents.snow} />
      <Circle cx={56.4} cy={4.4} r={2} fill={noelAccents.snow} />
      <Rect x={36} y={26} width={16} height={2.6} fill="#2B1B10" />
      {/* Xe trượt */}
      <Path d="M12 30 H66 Q70 30 69 36 L66 42 H16 Q10 42 12 30 Z" fill="#B3202A" />
      <Path d="M16 36 H64" stroke={noelAccents.gold} strokeWidth={1.4} />
      <Path d="M10 49 H66 Q74 49 74 43" stroke={noelAccents.gold} strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <Line x1={22} y1={42} x2={20} y2={49} stroke={noelAccents.gold} strokeWidth={1.8} />
      <Line x1={58} y1={42} x2={60} y2={49} stroke={noelAccents.gold} strokeWidth={1.8} />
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
  santa: { position: 'absolute', left: 0 },
  gift: { position: 'absolute' },
});
