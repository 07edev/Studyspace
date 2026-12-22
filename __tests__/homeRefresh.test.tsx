import React from 'react';
import { AppState, Image, RefreshControl } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import StudySpaceApp from '../src/app/StudySpaceApp';
import { HomeScreen } from '../src/features/home/HomeScreen';
import { createApiClient } from '../src/shared/api/client';
import { SessionManager } from '../src/shared/auth/sessionManager';
import { createMemoryTokenStorage } from '../src/shared/auth/tokenStorage';
import { Button } from '../src/shared/ui/Button';

jest.setTimeout(30_000);

const place = {
  id: 'p1',
  name: 'Quán A',
  category: 'CAFE',
  address: { line1: 'Số 1' },
  amenities: [],
  ratingAverage: 0,
  ratingCount: 0,
  images: [] as unknown[],
};
const photo = { fileId: 'f1', url: '/api/v1/places/media/f1', sortOrder: 0, isCover: true };

let images: unknown[];
let tree: ReactTestRenderer.ReactTestRenderer;
let now: number;
let appStateListeners: ((state: string) => void)[];

const reply = (data: unknown) =>
  ({
    status: 200,
    ok: true,
    json: async () => ({ success: true, data, requestId: 'r' }),
    headers: { get: () => null },
  } as unknown as Response);
const flush = () => act(async () => void (await new Promise<void>(r => setTimeout(r, 30))));
const showsPhoto = () =>
  tree.root
    .findByType(HomeScreen)
    .findAllByType(Image)
    .some(i => String(i.props.source?.uri ?? '').endsWith('/places/media/f1'));
const focusTab = (name: string) =>
  act(async () => {
    tree.root
      .find(n => n.props.route?.name === name && typeof n.props.onPress === 'function')
      .props.onPress();
  });

beforeEach(async () => {
  images = [];
  now = Date.now();
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  appStateListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: never) => {
    appStateListeners.push(fn);
    return { remove: () => {} };
  }) as never);
  const page = { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0, hasNext: false } };
  const fetcher = async (url: string) =>
    url.includes('/home')
      ? reply({ categories: [], nearby: [{ ...place, images }], topRated: [], recentlyUpdated: [] })
      : reply(page);
  const session = new SessionManager(
    createApiClient({ baseUrl: 'https://api.test', fetcher: fetcher as never }),
    createMemoryTokenStorage(null),
  );
  await act(async () => {
    tree = ReactTestRenderer.create(<StudySpaceApp session={session} />);
  });
  await flush();
  await act(async () => {
    await tree.root.findAllByType(Button).find(b => b.props.title === 'Bắt đầu khám phá')!.props.onPress();
  });
  await flush();
  expect(showsPhoto()).toBe(false);
  images = [photo]; // an admin uploads a photo while the app is open
});
afterEach(async () => {
  await act(async () => tree.unmount());
  jest.restoreAllMocks();
});

test('pull to refresh shows a photo added in the admin site', async () => {
  await act(async () => {
    await tree.root.findByType(HomeScreen).findByType(RefreshControl).props.onRefresh();
  });
  await flush();
  expect(showsPhoto()).toBe(true);
});

test('coming back to the app reloads old data', async () => {
  now += 60_000;
  await act(async () => {
    appStateListeners.forEach(fn => fn('background'));
    appStateListeners.forEach(fn => fn('active'));
  });
  await flush();
  expect(showsPhoto()).toBe(true);
});

test('coming back to the Home tab reloads old data', async () => {
  await focusTab('Explore');
  await flush();
  now += 60_000;
  await focusTab('Home');
  await flush();
  expect(showsPhoto()).toBe(true);
});

test('"Tìm ngay" opens Explore with the keyword typed on Home', async () => {
  const input = tree.root.findByType(HomeScreen).findByProps({ testID: 'home-search-input' });
  await act(async () => input.props.onChangeText('  thư viện  '));
  await act(async () => {
    tree.root.findByType(HomeScreen).findAll(n => n.props.testID === 'home-search-go' && typeof n.props.onPress === 'function')[0].props.onPress();
  });
  await flush();
  const exploreInput = tree.root.find(
    n => n.props.placeholder === 'Tên quán, thư viện, tên đường…' && typeof n.props.onChangeText === 'function',
  );
  expect(exploreInput.props.value).toBe('thư viện');
});
