/**
 * @format
 */

import React from 'react';
import { AppState, Image, type AppStateStatus } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { isNoelActive } from '../src/shared/theme/noel/season';
import { NOEL_WINDOW } from '../src/shared/theme/noel/noelConfig';
import { noelPalettes } from '../src/shared/theme/noel/noelPalette';
import { defaultColors } from '../src/shared/theme/tokens';
import { NoelGreeting, SeasonProvider, Snowfall } from '../src/shared/theme/noel';
import { Brand } from '../src/shared/ui/Brand';

// jest.setup.js ép tắt Noel cho mọi test; file này dùng chế độ tự động để kiểm tra theo ngày giờ.
jest.mock('../src/shared/theme/noel/noelConfig', () => ({
  ...jest.requireActual('../src/shared/theme/noel/noelConfig'),
  NOEL_MODE: 'auto',
}));

// Chỉ đếm view gốc (bỏ qua component bọc ngoài có cùng testID).
const hosts = (tree: ReactTestRenderer.ReactTestRenderer, testID: string) =>
  tree.root.findAll(node => typeof node.type === 'string' && node.props.testID === testID);

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

describe('isNoelActive', () => {
  it('follows the configured day/month window in any year', () => {
    for (const year of [2026, 2027, 2031]) {
      expect(isNoelActive(at(year, 12, 15, 0, 0), 'auto')).toBe(true);
      expect(isNoelActive(at(year, 12, 26, 23, 59), 'auto')).toBe(true);
      expect(isNoelActive(at(year, 12, 14, 23, 59), 'auto')).toBe(false);
      expect(isNoelActive(at(year, 12, 27, 0, 0), 'auto')).toBe(false);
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

  it('defaults to 15/12 00:00 – 26/12 23:59', () => {
    expect(NOEL_WINDOW).toEqual({
      start: { day: 15, month: 12, hour: 0, minute: 0 },
      end: { day: 26, month: 12, hour: 23, minute: 59 },
    });
  });
});

describe('palettes', () => {
  it('keeps the original palette and gives every Noel palette the same keys', () => {
    expect(defaultColors.primary).toBe('#285C49');
    expect(defaultColors.background).toBe('#F7F8F3');
    for (const palette of Object.values(noelPalettes)) {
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
        </SeasonProvider>,
      );
    });
    return tree;
  };

  it('shows decorations and snow inside the window and re-checks when the app returns', () => {
    let current = at(2026, 12, 24);
    const tree = render(() => current);
    expect(hosts(tree, 'noel-greeting')).toHaveLength(1);
    expect(hosts(tree, 'noel-snowfall')).toHaveLength(1);

    // App về nền qua 26/12 rồi mở lại: quay về giao diện gốc.
    current = at(2026, 12, 27, 9);
    act(() => listener?.('background'));
    expect(hosts(tree, 'noel-greeting')).toHaveLength(1);
    act(() => listener?.('active'));
    expect(hosts(tree, 'noel-greeting')).toHaveLength(0);
    expect(hosts(tree, 'noel-snowfall')).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('swaps the in-app logo for the Noel one and back, without the SVG hat', () => {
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
});
