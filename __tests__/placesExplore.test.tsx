/**
 * @format
 */

import React from 'react';
import { Modal, NativeModules, PermissionsAndroid, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { resolveMediaUrl, resolvePlaceCoverSource } from '../src/features/places/placeVisuals';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import type { Place } from '../src/shared/contracts/places';
import { Button } from '../src/shared/ui/Button';

const ok = (data: unknown) =>
  ({
    status: 200,
    ok: true,
    json: async () => ({ success: true, data, requestId: 'req-1' }),
    headers: { get: () => null },
  } as unknown as Response);

const fail = (status: number, code: string, message: string) =>
  ({
    status,
    ok: false,
    json: async () => ({ success: false, error: { code, message }, requestId: 'req-err' }),
    headers: { get: () => null },
  } as unknown as Response);

const page = <T,>(items: T[]) => ({
  items,
  pagination: { page: 1, limit: 20, total: items.length, totalPages: 1, hasNext: false },
});

const samplePlace: Place = {
  id: '65f000000000000000000011',
  name: 'The Study Loft',
  category: 'CAFE',
  description: 'Không gian học tập yên tĩnh.',
  address: { line1: '88 Đồng Khởi', provinceCode: '79', countryCode: 'VN', displayText: '88 Đồng Khởi, Q1' },
  location: { lat: 10.7769, lng: 106.7009 },
  images: [{ fileId: 'f1', url: 'https://cdn.test/1.jpg', sortOrder: 0, isCover: true }],
  hours: [{ day: 'MON', closed: false, intervals: [{ open: '08:00', close: '22:00' }] }],
  amenities: ['WIFI', 'POWER_OUTLET'],
  quietLevel: 'QUIET',
  studySuitability: 'BOTH',
  origin: 'MANUAL',
  status: 'PUBLISHED',
  ratingAverage: 4.8,
  ratingCount: 15,
  isFavorite: false,
  openNow: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  version: 1,
};

const user = {
  id: 'u1',
  email: 'an@example.test',
  role: 'USER' as const,
  status: 'ACTIVE' as const,
  emailVerified: true,
  authProviders: ['PASSWORD'],
  profile: { displayName: 'An' },
  createdAt: '2026-01-01T00:00:00.000Z',
};

type Call = { method: string; path: string; body?: unknown };

function makeSession(
  matcher: (call: Call) => Response | undefined,
  storedToken: string | null = null,
) {
  const calls: Call[] = [];
  const fetcher = jest.fn(async (url: string, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? 'GET',
      path: url.replace('https://api.test', ''),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    if (call.path === '/auth/token/refresh') {
      return ok({ accessToken: 'a1', tokenType: 'Bearer', expiresInSeconds: 900, refreshToken: 'r2' });
    }
    if (call.path === '/auth/me' || call.path === '/users/me') {
      return ok(user);
    }
    const res = matcher(call);
    if (!res) {
      throw new Error(`unexpected request ${call.method} ${call.path}`);
    }
    return res;
  });
  const session = new SessionManager(
    createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
    createMemoryTokenStorage(storedToken),
  );
  return { session, calls };
}

let tree: ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const flush = async (times = 6) => {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};
const textOf = (node: ReactTestRenderer.ReactTestInstance) =>
  node
    .findAllByType(Text)
    .map(t => [t.props.children].flat().join(''))
    .join(' ');
const everything = () => textOf(tree.root);
const pressButton = async (title: string) => {
  const matches = tree.root.findAllByType(Button).filter(b => b.props.title === title);
  const target = matches[matches.length - 1];
  if (!target) {
    throw new Error(`no button "${title}"`);
  }
  await act(async () => {
    await target.props.onPress();
  });
};
const pressByLabel = async (label: string) => {
  const matches = tree.root.findAll(
    n => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === label,
  );
  const target = matches[matches.length - 1];
  if (!target) {
    throw new Error(`no pressable with accessibilityLabel "${label}"`);
  }
  await act(async () => {
    await target.props.onPress();
  });
};

afterEach(async () => {
  delete (NativeModules as Record<string, unknown>).DeviceMediaLocation;
  await act(async () => tree?.unmount());
});

const chip = (label: string) => tree.root.findAll(n => n.props.label === label && n.props.onPress)[0];

function exploreSession(first: (call: Call) => Response | undefined = () => undefined) {
  return makeSession(call => {
    const special = first(call);
    if (special) {
      return special;
    }
    if (call.path.startsWith('/home')) {
      return ok({ categories: [], nearby: [], topRated: [], recentlyUpdated: [] });
    }
    if (call.path.startsWith('/places/facets')) {
      return ok({ categories: [], amenities: [], customAttributes: [] });
    }
    if (call.path.startsWith('/locations/reverse')) {
      return ok({ location: { lat: 20.971, lng: 105.798 }, displayText: 'Yên Xá' });
    }
    return ok(page([]));
  });
}

async function openExplore(session: SessionManager) {
  await act(async () => {
    tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
  });
  await flush();
  await pressButton('Bắt đầu khám phá');
  const tab = tree.root.find(
    n => n.props.route?.name === 'Explore' && typeof n.props.onPress === 'function',
  );
  await act(async () => tab.props.onPress());
  await flush();
}

describe('Mobile Places & Explore (M9: USR-07, USR-08, U07-U14)', () => {
  test('guest browses Home (GET /home), opens Place Detail (U13), and hits AuthGate on Favorite', async () => {
    const { session } = makeSession(call => {
      if (call.path.startsWith('/home')) {
        return ok({
          categories: [{ id: 'c1', code: 'CAFE', name: 'Quán cà phê', active: true }],
          nearby: [samplePlace],
          topRated: [samplePlace],
          recentlyUpdated: [],
        });
      }
      if (call.path.startsWith('/taxonomies/place-categories')) {
        return ok(page([{ id: 'c1', code: 'CAFE', name: 'Quán cà phê', active: true }]));
      }
      if (call.path === `/places/${samplePlace.id}`) {
        return ok(samplePlace);
      }
      if (call.path === `/places/${samplePlace.id}/similar`) {
        return ok(page([]));
      }
      return undefined;
    });

    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
    });
    await pressButton('Bắt đầu khám phá');
    await flush();

    expect(everything()).toContain('The Study Loft');
    await pressByLabel(`Xem địa điểm ${samplePlace.name}`);
    await flush();

    expect(tree.root.findAllByType(Modal)).toHaveLength(1);
    expect(everything()).toContain('88 Đồng Khởi, Q1');
    expect(everything()).toContain('4.8 (15 đánh giá)');

    // Guest tapping Favorite triggers U19 AuthGate
    await pressButton('Yêu thích');
    expect(everything()).toContain('Đăng nhập để lưu địa điểm yêu thích');
  });

  test('switches Explore to Map mode, handles MAP_BOUNDS_TOO_LARGE, and opens U12 on WebView markerPress', async () => {
    let mapRequests = 0;
    const { session } = makeSession(call => {
      if (call.path.startsWith('/home')) {
        return ok({ categories: [], nearby: [], topRated: [], recentlyUpdated: [] });
      }
      if (call.path.startsWith('/taxonomies/place-categories')) {
        return ok(page([]));
      }
      if (call.path.startsWith('/places/map')) {
        mapRequests += 1;
        if (mapRequests === 1) {
          return fail(400, 'MAP_BOUNDS_TOO_LARGE', 'Vùng bản đồ quá lớn.');
        }
        return ok(
          page([
            {
              placeId: samplePlace.id,
              name: samplePlace.name,
              location: samplePlace.location,
              category: samplePlace.category,
            },
          ]),
        );
      }
      if (call.path.startsWith('/places?')) {
        return ok(page([samplePlace]));
      }
      if (call.path === `/places/${samplePlace.id}`) {
        return ok(samplePlace);
      }
      return undefined;
    });

    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
    });
    await pressButton('Bắt đầu khám phá');

    // Open Explore tab
    const exploreTab = tree.root.find(
      n => n.props.route?.name === 'Explore' && typeof n.props.onPress === 'function',
    );
    await act(async () => {
      exploreTab.props.onPress();
    });
    await flush();

    expect(everything()).toContain('The Study Loft');

    // Switch to Map mode -> 1st call returns MAP_BOUNDS_TOO_LARGE
    await pressByLabel('Chế độ bản đồ');
    await flush();
    expect(everything()).toContain('Vùng bản đồ đang quá rộng');

    // Simulate WebView zoom (boundsChange) -> 2nd call returns marker
    const webview = tree.root.findByProps({ testID: 'leaflet-webview' });
    await act(async () => {
      webview.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'boundsChange', bbox: '106.68,10.76,106.72,10.79' }) },
      });
    });
    await flush();
    expect(everything()).toContain('Hiển thị 1 địa điểm');

    // Simulate markerPress -> opens U12 quick card
    await act(async () => {
      webview.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'markerPress', placeId: samplePlace.id }) },
      });
    });
    await flush();
    expect(everything()).toContain('Thông tin nhanh');
    expect(everything()).toContain('Xem chi tiết');
  });

  test('signed-in user selects university/major (U07) and subjects (U08) from Profile edit', async () => {
    const patches: unknown[] = [];
    const { session } = makeSession(call => {
      if (call.path.startsWith('/home')) {
        return ok({ categories: [], nearby: [], topRated: [], recentlyUpdated: [] });
      }
      if (call.path.startsWith('/taxonomies/place-categories')) {
        return ok(page([]));
      }
      if (call.path.startsWith('/taxonomies/universities')) {
        return ok(page([{ id: 'uni-1', code: 'HCMUS', name: 'ĐH Khoa học Tự nhiên', active: true }]));
      }
      if (call.path.startsWith('/taxonomies/majors')) {
        return ok(page([{ id: 'maj-1', code: 'CS', name: 'Khoa học Máy tính', parentId: 'uni-1', active: true }]));
      }
      if (call.path.startsWith('/taxonomies/subjects')) {
        return ok(page([{ id: 'sub-1', code: 'DSA', name: 'Cấu trúc dữ liệu', active: true }]));
      }
      if (call.method === 'PATCH' && call.path === '/users/me/profile') {
        patches.push(call.body);
        return ok({ ...user, profile: { ...user.profile, ...(call.body as object) } });
      }
      return undefined;
    }, 'refresh-1');

    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
    });
    const profileTab = tree.root.find(
      n => n.props.route?.name === 'Profile' && typeof n.props.onPress === 'function',
    );
    await act(async () => {
      profileTab.props.onPress();
    });
    await pressButton('Chỉnh sửa hồ sơ');
    await pressButton('Chọn trường & ngành');
    await flush();

    // Pick university -> moves to majors -> pick major -> save
    await pressByLabel('ĐH Khoa học Tự nhiên');
    await flush();
    await pressByLabel('Khoa học Máy tính');
    await pressButton('Lưu trường & ngành');
    await flush();

    expect(patches[0]).toEqual({ universityId: 'uni-1', majorId: 'maj-1' });

    // Pick subjects (U08)
    await pressButton('Chọn môn quan tâm');
    await flush();
    const subjectRow = tree.root.findAll(
      n => typeof n.props.onPress === 'function' && textOf(n).includes('Cấu trúc dữ liệu'),
    ).pop()!;
    await act(async () => {
      subjectRow.props.onPress();
    });
    await pressButton('Lưu (1)');
    await flush();

    expect(patches[1]).toEqual({ subjectIds: ['sub-1'] });
  });

  test('resolves uploaded backend place media URLs and prefers cover image on mobile cards', () => {
    const resolved = resolveMediaUrl('/api/v1/places/media/65f000000000000000000099');
    expect(resolved).toMatch(/^https?:\/\/.+\/api\/v1\/places\/media\/65f000000000000000000099$/);
    expect(resolveMediaUrl('https://cdn.example.com/photo.jpg')).toBe('https://cdn.example.com/photo.jpg');

    const withCover = resolvePlaceCoverSource({
      category: 'CAFE',
      images: [
        { fileId: 'a'.repeat(24), url: '/api/v1/places/media/1', sortOrder: 0, isCover: false },
        { fileId: 'b'.repeat(24), url: '/api/v1/places/media/2', sortOrder: 1, isCover: true },
      ],
    });
    expect(withCover).toEqual({ uri: expect.stringMatching(/\/api\/v1\/places\/media\/2$/) });

    const fallback = resolvePlaceCoverSource({ category: 'LIBRARY', images: [] });
    expect(fallback).toBeDefined();
    expect(fallback).not.toHaveProperty('uri');
  });

  test('activates "Gần tôi" filter using realtime GPS, displays current address under Khám phá, and queries DISTANCE with lat/lng', async () => {
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.GRANTED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]: PermissionsAndroid.RESULTS.GRANTED,
    } as never);
    (NativeModules as Record<string, unknown>).DeviceMediaLocation = {
      getCurrentPosition: jest.fn(async () => ({ lat: 20.971, lng: 105.798, accuracy: 15 })),
    };

    const { session, calls } = makeSession(call => {
      if (call.path.startsWith('/home')) {
        return ok({ categories: [], nearby: [samplePlace], topRated: [], recentlyUpdated: [] });
      }
      if (call.path.startsWith('/taxonomies/place-categories')) {
        return ok(page([]));
      }
      if (call.path.startsWith('/locations/reverse')) {
        return ok({
          location: { lat: 20.971, lng: 105.798 },
          line1: '48A1 Yên Xá',
          provinceCode: '01',
          provinceName: 'Thành phố Hà Nội',
          wardCode: '00643',
          wardName: 'Phường Thanh Liệt',
          displayText: '48A1 Yên Xá, Phường Thanh Liệt, Thành phố Hà Nội',
        });
      }
      if (call.path.startsWith('/places?') || call.path.startsWith('/places/map')) {
        return ok(page([samplePlace]));
      }
      return undefined;
    });

    await act(async () => {
      tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
    });
    await flush();
    await pressButton('Bắt đầu khám phá');

    // Switch to Explore tab
    const exploreTab = tree.root.find(
      n => n.props.route?.name === 'Explore' && typeof n.props.onPress === 'function',
    );
    await act(async () => {
      exploreTab.props.onPress();
    });
    await flush();

    // Realtime GPS address should already be displayed under "Khám phá"
    expect(everything()).toContain('48A1 Yên Xá, Phường Thanh Liệt, Thành phố Hà Nội');

    // Tap "Gần tôi" chip -> switches to DISTANCE sort around user's real lat/lng
    await pressByLabel('Gần tôi');
    await flush();

    const nearMeCall = [...calls]
      .reverse()
      .find(c => c.path.startsWith('/places?') && c.path.includes('sort=DISTANCE'));
    expect(nearMeCall).toBeDefined();
    expect(nearMeCall?.path).toContain('lat=20.971');
    expect(nearMeCall?.path).toContain('lng=105.798');
    expect(nearMeCall?.path).toContain('radiusMeters=5000');

    // The map view applies the same filters as the list
    await pressByLabel('Đang mở');
    await pressByLabel('Chế độ bản đồ');
    await flush();
    const mapCall = calls.filter(c => c.path.startsWith('/places/map')).pop();
    expect(mapCall?.path).toContain('radiusMeters=5000');
    expect(mapCall?.path).toContain('openNow=true');
    await pressByLabel('Chế độ danh sách');

    // Turning it off removes the 5 km limit and the distance sort
    await pressByLabel('Gần tôi');
    await flush();
    const lastList = calls.filter(c => c.path.startsWith('/places?')).pop();
    expect(lastList?.path).not.toContain('radiusMeters');
    expect(lastList?.path).toContain('sort=RECOMMENDED');
  });

  test('"Gần tôi" tapped while the location is still loading is applied once it arrives, and says when nothing is within 5 km', async () => {
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.GRANTED,
      [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]: PermissionsAndroid.RESULTS.GRANTED,
    } as never);
    let arrive: (pos: unknown) => void = () => undefined;
    (NativeModules as Record<string, unknown>).DeviceMediaLocation = {
      getCurrentPosition: jest.fn(() => new Promise(resolve => { arrive = resolve; })),
    };
    const { session, calls } = exploreSession();
    await openExplore(session);

    let tap: Promise<void> | undefined;
    await act(async () => {
      tap = chip('Đang định vị…').props.onPress();
    });
    await act(async () => {
      arrive({ lat: 20.971, lng: 105.798, accuracy: 15 });
      await tap;
    });
    await flush();
    expect(calls.filter(c => c.path.startsWith('/places?')).pop()?.path).toContain('radiusMeters=5000');
    expect(everything()).toContain('Không có địa điểm phù hợp trong 5 km');
  });

  test('filter modal reads "50.000" as 50000, refuses a reversed price range and clears a chosen level', async () => {
    const { session, calls } = exploreSession();
    await openExplore(session);
    const lastList = () => calls.filter(c => c.path.startsWith('/places?')).pop()?.path ?? '';
    const type = async (label: string, text: string) => {
      const field = tree.root.findAll(n => n.props.label === label && n.props.onChangeText)[0];
      await act(async () => field.props.onChangeText(text));
    };

    await act(async () => chip('Bộ lọc').props.onPress());
    await flush();
    await type('Giá từ (VND)', '50.000');
    await type('Đến (VND)', '20.000');
    await pressByLabel('Độ yên tĩnh');
    await pressByLabel('Yên tĩnh');
    await pressButton('Áp dụng bộ lọc');
    expect(everything()).toContain('phải lớn hơn hoặc bằng');
    expect(lastList()).not.toContain('minPrice');

    await type('Đến (VND)', '100.000');
    await pressButton('Áp dụng bộ lọc');
    await flush();
    expect(lastList()).toContain('minPrice=50000');
    expect(lastList()).toContain('maxPrice=100000');
    expect(lastList()).toContain('quietLevel=QUIET');

    await act(async () => chip('Bộ lọc (2)').props.onPress());
    await flush();
    await pressByLabel('Độ yên tĩnh');
    await pressByLabel('Bất kỳ');
    await pressButton('Áp dụng bộ lọc');
    await flush();
    expect(lastList()).not.toContain('quietLevel');
  });

  test('search box and filters stay on screen while results load and when they fail', async () => {
    let answer: (res: Response) => void = () => undefined;
    const { session } = exploreSession(call =>
      call.path.includes('q=loft')
        ? (new Promise<Response>(resolve => { answer = resolve; }) as unknown as Response)
        : undefined,
    );
    await openExplore(session);
    const input = () => tree.root.findAll(n => n.props.accessibilityLabel === 'Tìm không gian học tập')[0];
    const before = input();
    await act(async () => before.props.onChangeText('loft'));
    await flush();
    // The very same input: remounting it would close the keyboard at every letter.
    expect(input()).toBe(before);
    expect(chip('Gần tôi')).toBeDefined();

    await act(async () => answer(fail(400, 'QUERY_INVALID', 'Bộ lọc không hợp lệ.')));
    await flush();
    expect(everything()).toContain('Bộ lọc không hợp lệ.');
    expect(input()).toBe(before);
  });
});
