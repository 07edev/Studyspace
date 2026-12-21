import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import request from 'supertest';
import {
  DayOfWeek,
  PlaceCategory,
  PlaceOrigin,
  PlaceStatus,
  QuietLevel,
  StudySuitability,
} from '../src/modules/places/place.enums';
import { PlaceEntity } from '../src/modules/places/schemas/place.schema';
import { startEnv, type TestEnv } from './helpers';

const ME = { lat: 20.971, lng: 105.798 };
const near = `lat=${ME.lat}&lng=${ME.lng}`;
const BBOX = 'bbox=105.5,20.8,106.1,21.3';
const METERS_PER_DEG_LAT = 111_195;
const ATTR = '65f0000000000000000000aa';

const ALWAYS_OPEN = Object.values(DayOfWeek).flatMap(day => [
  {
    day,
    closed: false,
    intervals: [
      { open: '00:00', close: '12:00' },
      { open: '12:00', close: '00:00', overnight: true },
    ],
  },
]);

let env: TestEnv;

const place = (name: string, metersNorth: number, extra: Record<string, unknown> = {}) => ({
  name,
  nameNormalized: name.toLowerCase(),
  searchText: name.toLowerCase(),
  category: PlaceCategory.CAFE,
  address: { line1: 'x', provinceCode: '01', wardCode: '00643', countryCode: 'VN' },
  location: { type: 'Point', coordinates: [ME.lng, ME.lat + metersNorth / METERS_PER_DEG_LAT] },
  amenities: [],
  quietLevel: QuietLevel.UNKNOWN,
  studySuitability: StudySuitability.UNKNOWN,
  origin: PlaceOrigin.MANUAL,
  status: PlaceStatus.PUBLISHED,
  ...extra,
});

const get = async (path: string, status = 200) =>
  (await request(env.app.getHttpServer()).get(`/api/v1${path}`).expect(status)).body;
const names = async (qs: string): Promise<string[]> =>
  (await get(`/places?${qs}`)).data.items.map((p: { name: string }) => p.name);
const pins = async (qs: string): Promise<string[]> =>
  (await get(`/places/map?${BBOX}&${qs}`)).data.items.map((p: { name: string }) => p.name).sort();

beforeAll(async () => {
  env = await startEnv();
  const model = env.app.get<Model<PlaceEntity>>(getModelToken(PlaceEntity.name));
  await model.create([
    place('A', 100, {
      category: PlaceCategory.LIBRARY,
      quietLevel: QuietLevel.QUIET,
      studySuitability: StudySuitability.BOTH,
      ratingAverage: 3,
      ratingCount: 50,
    }),
    place('B', 4_950, {
      hours: ALWAYS_OPEN,
      studySuitability: StudySuitability.SOLO,
      price: { minVnd: 60_000, maxVnd: 90_000 },
      amenities: ['WIFI', 'POWER_OUTLET'],
      ratingAverage: 5,
      ratingCount: 2,
    }),
    place('C', 5_050, {
      studySuitability: StudySuitability.GROUP,
      price: { minVnd: 20_000, maxVnd: 40_000 },
      amenities: ['WIFI'],
      attributes: [{ definitionId: ATTR, value: 'Xuất sắc' }],
      ratingAverage: 4,
      ratingCount: 10,
    }),
    place('D', 11_100, {
      hours: ALWAYS_OPEN,
      address: { line1: 'x', provinceCode: '01', wardCode: '00602', countryCode: 'VN' },
    }),
    place('Hidden', 50, { status: PlaceStatus.DRAFT }),
  ] as never);
});

afterAll(() => env.close());

describe('Explore filters', () => {
  it('"Gần tôi" stops at the radius even when few places match, nearest first', async () => {
    expect(await names(`${near}&radiusMeters=5000&sort=DISTANCE`)).toEqual(['A', 'B']);
    expect(await pins(`${near}&radiusMeters=5000`)).toEqual(['A', 'B']);
    await get('/places?radiusMeters=5000', 422);
  });

  it('sorts by exactly what each option says', async () => {
    expect(await names(`${near}&sort=DISTANCE`)).toEqual(['A', 'B', 'C', 'D']);
    expect(await names(`${near}&sort=RECOMMENDED`)).toEqual(['B', 'D', 'A', 'C']);
    expect(await names(`${near}&sort=PRICE_ASC`)).toEqual(['C', 'B', 'A', 'D']);
    expect(await names('sort=RATING')).toEqual(['B', 'C', 'A', 'D']);
    expect(await names('sort=POPULAR')).toEqual(['A', 'C', 'B', 'D']);
  });

  it.each([
    ['openNow=true', ['B', 'D']],
    ['category=LIBRARY', ['A']],
    ['category=CAFE&openNow=true', ['B', 'D']],
    ['quietLevel=QUIET', ['A']],
    ['studySuitability=SOLO', ['A', 'B']],
    ['studySuitability=GROUP', ['A', 'C']],
    ['studySuitability=BOTH', ['A']],
    ['minPrice=50000', ['B']],
    ['maxPrice=50000', ['C']],
    ['minPrice=30000&maxPrice=70000', ['B', 'C']],
    ['amenities=WIFI,POWER_OUTLET', ['B']],
    [`attributeFilters=${encodeURIComponent(JSON.stringify({ [ATTR]: 'Xuất sắc' }))}`, ['C']],
    ['provinceCode=01&wardCode=00602', ['D']],
    [`${near}&radiusMeters=5000&openNow=true`, ['B']],
  ])('%s gives the same places in the list and on the map', async (qs, expected) => {
    expect((await names(qs)).sort()).toEqual(expected);
    expect(await pins(qs)).toEqual(expected);
  });

  it('pages through ranked results without repeats or gaps', async () => {
    const first = (await get(`/places?${near}&sort=DISTANCE&limit=3`)).data;
    expect(first.pagination).toMatchObject({ total: 4, hasNext: true });
    expect(await names(`${near}&sort=DISTANCE&limit=3&page=2`)).toEqual(['D']);
  });
});
