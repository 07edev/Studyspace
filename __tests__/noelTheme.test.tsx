/**
 * @format
 */

import React from 'react';
import { AppState, Image, NativeModules, Platform, type AppStateStatus } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { getActiveSeason, isNoelActive, isTetActive } from '../src/shared/theme/noel/season';
import { resetLauncherIconSync } from '../src/shared/theme/noel/appIcon';
import { NOEL_GIFT_MESSAGES, NOEL_SANTA, NOEL_WINDOW } from '../src/shared/theme/noel/noelConfig';
import { pickGiftMessage } from '../src/shared/theme/noel/SantaFlyby';
import { NoelGiftMessage } from '../src/shared/theme/noel/GiftMessage';
import { ModalCoordinator, useModal } from '../src/navigation/ModalCoordinator';
import { Text } from 'react-native';
import { noelPalettes } from '../src/shared/theme/noel/noelPalette';
import { defaultColors } from '../src/shared/theme/tokens';
import { NoelGreeting, SantaFlyby, SeasonProvider, Snowfall } from '../src/shared/theme/noel';
import {
  BlossomFall,
  TetFlyby,
  TetGiftMessage,
  TetGreeting,
  pickTetWish,
  solarToLunar,
} from '../src/shared/theme/tet';
import { TET_FLYBY, TET_WISH_MESSAGES } from '../src/shared/theme/tet/tetConfig';
import { tetPalettes } from '../src/shared/theme/tet/tetPalette';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Brand } from '../src/shared/ui/Brand';

// jest.setup.js ép tắt sự kiện cho mọi test; file này dùng chế độ tự động để kiểm tra theo ngày giờ.
jest.mock('../src/shared/theme/noel/noelConfig', () => ({
  ...jest.requireActual('../src/shared/theme/noel/noelConfig'),
  SEASON_MODE: 'auto',
  NOEL_MODE: 'auto',
}));

// Chỉ đếm view gốc (bỏ qua component bọc ngoài có cùng testID).
const hosts = (tree: ReactTestRenderer.ReactTestRenderer, testID: string) =>
  tree.root.findAll(node => typeof node.type === 'string' && node.props.testID === testID);

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

describe('isNoelActive', () => {
  it('follows the configured day/month window in any year', () => {
    for (const year of [2026, 2027, 2031]) {
      expect(isNoelActive(at(year, 12, 20, 0, 0), 'auto')).toBe(true);
      expect(isNoelActive(at(year, 12, 25, 23, 59), 'auto')).toBe(true);
      expect(isNoelActive(at(year, 12, 19, 23, 59), 'auto')).toBe(false);
      expect(isNoelActive(at(year, 12, 26, 0, 0), 'auto')).toBe(false);
      expect(isNoelActive(at(year, 7, 1), 'auto')).toBe(false);
    }
  });

  it('honours force-on and force-off regardless of the date', () => {
    expect(isNoelActive(at(2026, 7, 1), 'force-on')).toBe(true);
    expect(isNoelActive(at(2026, 12, 24), 'force-off')).toBe(false);
  });

  it('supports a window that wraps into the new year', () => {
    const window = {
      start: { day: 20, month: 12, hour: 18, minute: 0 },
      end: { day: 2, month: 1, hour: 8, minute: 30 },
    };
    expect(isNoelActive(at(2026, 12, 20, 17, 59), 'auto', window)).toBe(false);
    expect(isNoelActive(at(2026, 12, 31), 'auto', window)).toBe(true);
    expect(isNoelActive(at(2027, 1, 2, 8, 30), 'auto', window)).toBe(true);
    expect(isNoelActive(at(2027, 1, 2, 8, 31), 'auto', window)).toBe(false);
  });

  it('defaults to 20/12 00:00 – 25/12 23:59', () => {
    expect(NOEL_WINDOW).toEqual({
      start: { day: 20, month: 12, hour: 0, minute: 0 },
      end: { day: 25, month: 12, hour: 23, minute: 59 },
    });
  });
});

describe('lunar calendar & Tet season', () => {
  it('converts Vietnamese Lunar New Year and Ram thang Gieng accurately across years', () => {
    // Mùng 1 Tết & Rằm tháng Giêng (15/01 âm lịch) các năm 2025–2030.
    const cases: [number, number, number, number, number, number][] = [
      [29, 1, 2025, 1, 1, 2025],
      [12, 2, 2025, 15, 1, 2025],
      [17, 2, 2026, 1, 1, 2026],
      [3, 3, 2026, 15, 1, 2026],
      [6, 2, 2027, 1, 1, 2027],
      [20, 2, 2027, 15, 1, 2027],
      [26, 1, 2028, 1, 1, 2028],
      [9, 2, 2028, 15, 1, 2028],
      [13, 2, 2029, 1, 1, 2029],
      [27, 2, 2029, 15, 1, 2029],
      // 2030: điểm Sóc rơi vào 23:xx giờ VN ngày 02/02 nên Mùng 1 Tết VN là 02/02/2030 (Rằm: 16/02/2030).
      [2, 2, 2030, 1, 1, 2030],
      [16, 2, 2030, 15, 1, 2030],
    ];
    for (const [dd, mm, yy, ld, lm, ly] of cases) {
      expect(solarToLunar(dd, mm, yy)).toEqual({ day: ld, month: lm, year: ly, isLeap: false });
    }
  });

  it('switches from Noel (20/12–25/12) to Tet (26/12 solar through 15/01 lunar) and then default', () => {
    // 2026 → 2027 (Rằm tháng Giêng 2027 là 20/02/2027)
    expect(getActiveSeason(at(2026, 12, 19, 23, 59), 'auto')).toBe('default');
    expect(getActiveSeason(at(2026, 12, 20, 0, 0), 'auto')).toBe('noel');
    expect(getActiveSeason(at(2026, 12, 25, 23, 59), 'auto')).toBe('noel');
    expect(getActiveSeason(at(2026, 12, 26, 0, 0), 'auto')).toBe('tet');
    expect(getActiveSeason(at(2026, 12, 31, 23, 59), 'auto')).toBe('tet');
    expect(getActiveSeason(at(2027, 1, 1, 0, 0), 'auto')).toBe('tet');
    expect(getActiveSeason(at(2027, 2, 6, 12, 0), 'auto')).toBe('tet');
    expect(getActiveSeason(at(2027, 2, 20, 23, 59), 'auto')).toBe('tet');
    expect(getActiveSeason(at(2027, 2, 21, 0, 0), 'auto')).toBe('default');

    // 2025 → 2026 (Rằm tháng Giêng 2026 là 03/03/2026)
    expect(isTetActive(at(2026, 3, 3, 23, 59))).toBe(true);
    expect(isTetActive(at(2026, 3, 4, 0, 0))).toBe(false);

    // Chế độ ép buộc
    expect(getActiveSeason(at(2026, 7, 1), 'force-noel')).toBe('noel');
    expect(getActiveSeason(at(2026, 7, 1), 'force-tet')).toBe('tet');
    expect(getActiveSeason(at(2026, 12, 26), 'force-off')).toBe('default');
  });
});

describe('palettes', () => {
  it('keeps the original palette and gives every seasonal palette the same keys', () => {
    expect(defaultColors.primary).toBe('#285C49');
    expect(defaultColors.background).toBe('#F7F8F3');
    for (const palette of [...Object.values(noelPalettes), ...Object.values(tetPalettes)]) {
      expect(Object.keys(palette).sort()).toEqual(Object.keys(defaultColors).sort());
    }
  });
});

describe('SeasonProvider', () => {
  let listener: ((state: AppStateStatus) => void) | undefined;
  beforeEach(() => {
    // Tuyết lặp vô hạn; giờ giả để vòng hoạt ảnh không chạy trong test.
    jest.useFakeTimers();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      listener = handler as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as never;
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const render = (now: () => Date) => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(
        <SeasonProvider now={now}>
          <NoelGreeting />
          <Snowfall />
          <TetGreeting />
          <BlossomFall />
        </SeasonProvider>,
      );
    });
    return tree;
  };

  it('shows Noel then Tet then default as time advances and app returns', () => {
    let current = at(2026, 12, 24);
    const tree = render(() => current);
    expect(hosts(tree, 'noel-greeting')).toHaveLength(1);
    expect(hosts(tree, 'noel-snowfall')).toHaveLength(1);
    expect(hosts(tree, 'tet-greeting')).toHaveLength(0);
    expect(hosts(tree, 'tet-blossoms')).toHaveLength(0);

    // Sang 26/12: chuyển sang Chúc mừng năm mới & Tết.
    current = at(2026, 12, 26, 0, 5);
    act(() => listener?.('background'));
    expect(hosts(tree, 'noel-greeting')).toHaveLength(1);
    act(() => listener?.('active'));
    expect(hosts(tree, 'noel-greeting')).toHaveLength(0);
    expect(hosts(tree, 'noel-snowfall')).toHaveLength(0);
    expect(hosts(tree, 'tet-greeting')).toHaveLength(1);
    expect(hosts(tree, 'tet-blossoms')).toHaveLength(1);

    // Qua Rằm tháng Giêng 2027 (21/02/2027): quay về giao diện gốc.
    current = at(2027, 2, 21, 9);
    act(() => listener?.('background'));
    act(() => listener?.('active'));
    expect(hosts(tree, 'tet-greeting')).toHaveLength(0);
    expect(hosts(tree, 'tet-blossoms')).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('swaps the in-app logo for Noel and Tet and back, without the SVG overlays', () => {
    const logoOf = (tree: ReactTestRenderer.ReactTestRenderer) =>
      tree.root.findByType(Image).props.source;
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(
        <SeasonProvider now={() => at(2026, 12, 24)}>
          <Brand />
        </SeasonProvider>,
      );
    });
    expect(logoOf(tree)).toBe(require('../src/assets/noel/logo-mark-noel.png'));
    expect(hosts(tree, 'noel-logo-hat')).toHaveLength(0);
    act(() => tree.unmount());
    act(() => {
      tree = ReactTestRenderer.create(
        <SeasonProvider now={() => at(2026, 12, 26)}>
          <Brand />
        </SeasonProvider>,
      );
    });
    expect(logoOf(tree)).toBe(require('../src/assets/tet/logo-mark-tet.png'));
    expect(hosts(tree, 'tet-logo-emblem')).toHaveLength(0);
    act(() => tree.unmount());
    act(() => {
      tree = ReactTestRenderer.create(
        <SeasonProvider now={() => at(2026, 11, 30)}>
          <Brand />
        </SeasonProvider>,
      );
    });
    expect(logoOf(tree)).toBe(require('../src/assets/logo-mark.png'));
    act(() => tree.unmount());
  });

  it('renders nothing outside the window', () => {
    const tree = render(() => at(2026, 11, 30));
    expect(tree.toJSON()).toBeNull();
    act(() => tree.unmount());
  });

  it('syncs Android launcher icon when the app moves to background', () => {
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const setSeasonIcon = jest.fn().mockResolvedValue(true);
    (NativeModules as Record<string, unknown>).AppIcon = { setSeasonIcon };
    resetLauncherIconSync();
    try {
      let current = at(2026, 12, 24);
      const tree = render(() => current);
      act(() => listener?.('background'));
      expect(setSeasonIcon).toHaveBeenLastCalledWith('noel');

      current = at(2026, 12, 26);
      act(() => listener?.('active'));
      act(() => listener?.('background'));
      expect(setSeasonIcon).toHaveBeenLastCalledWith('tet');

      current = at(2027, 2, 21);
      act(() => listener?.('active'));
      act(() => listener?.('background'));
      expect(setSeasonIcon).toHaveBeenLastCalledWith('default');
      act(() => tree.unmount());
    } finally {
      delete (NativeModules as Record<string, unknown>).AppIcon;
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      resetLauncherIconSync();
    }
  });
});

describe('Santa gift drop', () => {
  let appState: ((state: AppStateStatus) => void)[];
  let modal: ReturnType<typeof useModal>;
  const Probe = () => {
    modal = useModal();
    return null;
  };
  // Lượt bay đầu tiên: chờ sau khi vào app + nửa đường bay + thời gian quà rơi.
  const untilGiftOpens = (NOEL_SANTA.firstDelaySeconds + NOEL_SANTA.flightSeconds / 2) * 1000 + 2500;
  const giftRoute = () => (modal.state.active?.name === 'noel-gift' ? modal.state.active : undefined);

  beforeEach(() => {
    jest.useFakeTimers();
    appState = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      appState.push(handler as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as never;
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const render = () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(
        <SafeAreaProvider>
          <SeasonProvider now={() => at(2026, 12, 24)}>
            <ModalCoordinator>
              <Probe />
              <SantaFlyby />
            </ModalCoordinator>
          </SeasonProvider>
        </SafeAreaProvider>,
      );
    });
    return tree;
  };
  const leaveFor = (ms: number) => {
    act(() => appState.forEach(fn => fn('background')));
    act(() => jest.advanceTimersByTime(ms));
    act(() => appState.forEach(fn => fn('active')));
  };

  it('picks messages at random without repeating the previous one', () => {
    expect(NOEL_GIFT_MESSAGES.length).toBeGreaterThanOrEqual(20);
    expect(pickGiftMessage(['a', 'b', 'c'], () => 0.5)).toBe('b');
    expect(pickGiftMessage(['a', 'b', 'c'], () => 0.5)).not.toBe('b');
    expect(pickGiftMessage(['chỉ một'], () => 0)).toBe('chỉ một');
    expect(pickGiftMessage([], () => 0)).toBeUndefined();
  });

  it('drops one gift per visit and opens a message modal that stays until closed', () => {
    const tree = render();
    expect(hosts(tree, 'noel-santa')).toHaveLength(1);
    act(() => jest.advanceTimersByTime(untilGiftOpens));
    const route = giftRoute();
    expect(route && NOEL_GIFT_MESSAGES.includes(route.message)).toBe(true);

    // Không tự đóng, kể cả sau rất lâu.
    act(() => jest.advanceTimersByTime(60 * 60 * 1000));
    expect(giftRoute()).toBe(route);

    // Người dùng đóng: không thả thêm lần nào nữa trong lượt vào app này.
    act(() => modal.close());
    act(() => jest.advanceTimersByTime(60 * 60 * 1000));
    expect(modal.state.active).toBeNull();
    act(() => tree.unmount());
  });

  it('drops again only after the user really left the app', () => {
    const tree = render();
    act(() => jest.advanceTimersByTime(untilGiftOpens));
    act(() => modal.close());

    // Ra ngoài chốc lát (chọn ảnh, xin quyền…): không thả lại.
    leaveFor(10_000);
    act(() => jest.advanceTimersByTime(untilGiftOpens));
    expect(giftRoute()).toBeUndefined();

    // Rời app đủ lâu rồi vào lại: thả quà lần nữa.
    leaveFor((NOEL_SANTA.minAwaySeconds + 5) * 1000);
    act(() => jest.advanceTimersByTime(untilGiftOpens));
    expect(giftRoute()).toBeDefined();
    act(() => tree.unmount());
  });

  it('waits while another modal is open', () => {
    const tree = render();
    act(() => modal.open({ name: 'session-ended', reason: 'expired' }));
    act(() => jest.advanceTimersByTime(untilGiftOpens * 2));
    expect(modal.state.active?.name).toBe('session-ended');

    act(() => modal.close());
    act(() => jest.advanceTimersByTime(NOEL_SANTA.flightSeconds * 500 + 2500));
    expect(giftRoute()).toBeDefined();
    act(() => tree.unmount());
  });

  it('message modal shows the text and has only an X button to close, once the message is open', () => {
    const onClose = jest.fn();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(<NoelGiftMessage message="Chúc bạn học tốt!" onClose={onClose} />);
    });
    expect(tree.root.findAllByType(Text).some(t => t.props.children === 'Chúc bạn học tốt!')).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    // Chưa mở xong thông điệp thì chưa có nút đóng.
    expect(tree.root.findAll(n => n.props.testID === 'noel-gift-close')).toHaveLength(0);
    act(() => jest.advanceTimersByTime(3000));
    // Chỉ có đúng một nút bấm: nút X "Đóng".
    const pressables = tree.root.findAll(n => typeof n.props.onPress === 'function' && typeof n.type !== 'string');
    expect(new Set(pressables.map(n => n.props.accessibilityLabel))).toEqual(new Set(['Đóng']));
    act(() => tree.root.findAll(n => n.props.testID === 'noel-gift-close' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});

describe('Tet li xi drop', () => {
  let modal: ReturnType<typeof useModal>;
  const Probe = () => {
    modal = useModal();
    return null;
  };
  const untilLiXiOpens = (TET_FLYBY.firstDelaySeconds + TET_FLYBY.flightSeconds / 2) * 1000 + 2500;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }) as never);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('picks Tet wishes without repeating the previous one', () => {
    expect(TET_WISH_MESSAGES.length).toBeGreaterThanOrEqual(20);
    expect(pickTetWish(['x', 'y', 'z'], () => 0.5)).toBe('y');
    expect(pickTetWish(['x', 'y', 'z'], () => 0.5)).not.toBe('y');
  });

  it('drops one li xi during Tet window and reveals close button after opening', () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(
        <SafeAreaProvider>
          <SeasonProvider now={() => at(2026, 12, 26, 8, 0)}>
            <ModalCoordinator>
              <Probe />
              <TetFlyby />
            </ModalCoordinator>
          </SeasonProvider>
        </SafeAreaProvider>,
      );
    });
    expect(hosts(tree, 'tet-flyby')).toHaveLength(1);
    act(() => jest.advanceTimersByTime(untilLiXiOpens));
    const active = modal.state.active;
    expect(active?.name).toBe('tet-gift');
    if (active?.name === 'tet-gift') {
      expect(TET_WISH_MESSAGES.includes(active.message)).toBe(true);
    }
    act(() => tree.unmount());

    const onClose = jest.fn();
    act(() => {
      tree = ReactTestRenderer.create(<TetGiftMessage message="Chúc mừng năm mới!" onClose={onClose} />);
    });
    expect(tree.root.findAll(n => n.props.testID === 'tet-gift-close')).toHaveLength(0);
    act(() => jest.advanceTimersByTime(3000));
    act(() =>
      tree.root
        .findAll(n => n.props.testID === 'tet-gift-close' && typeof n.props.onPress === 'function')[0]
        .props.onPress(),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
