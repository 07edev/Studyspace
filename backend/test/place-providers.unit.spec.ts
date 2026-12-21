import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../src/config/configuration';
import {
  parseFoursquareOsRecord,
  parseGeofabrikOsmRecord,
  parseOvertureRecord,
  streamOpenDataRecords,
} from '../src/modules/places/import/open-data-parsers';
import {
  FieldVerifiedStatus,
  PlaceCategory,
  PlaceOrigin,
} from '../src/modules/places/place.enums';
import { CandidateTokenService } from '../src/modules/places/providers/candidate-token.service';
import { nameSimilarityScore } from '../src/modules/places/providers/duplicate-check.service';
import {
  buildSafeImportPatch,
  classifyStudyPlace,
  deduplicateAndEnrichCandidates,
  evaluateDuplicatePair,
  parseOsmOpeningHours,
} from '../src/modules/places/providers/place-normalizer';
import { PlaceProvidersService } from '../src/modules/places/providers/place-providers.service';
import {
  findLegacyAreaInQuery,
  resolveProvinceFromText,
} from '../src/modules/places/providers/vn-admin-aliases';

const baseConfig = (over: Partial<AppConfig> = {}): AppConfig => ({
  nodeEnv: 'test',
  port: 3000,
  mongoUri: 'mongodb://127.0.0.1:27017/test',
  jwtAccessSecret: 'a-very-long-test-secret-for-hmac-signing-123456',
  jwtAccessTtlSeconds: 900,
  refreshTtlDays: 30,
  otpTtlSeconds: 300,
  otpMaxAttempts: 5,
  otpCooldownSeconds: 60,
  googleClientIds: [],
  disableRateLimit: true,
  corsOrigins: [],
  placeProviders: {
    osmOverpassUrl: 'https://overpass-primary.test/api/interpreter',
    osmOverpassMirrors: ['https://overpass-mirror.test/api/interpreter'],
    osmNominatimUrl: 'https://nominatim.test',
    photonApiUrl: 'https://photon.test',
    osmUserAgent: 'StudySpaceTest/1.0',
    wikidataApiUrl: 'https://wikidata.test/w/api.php',
    candidateTokenTtlSeconds: 60,
    providerTimeoutMs: 2000,
    providerMaxConcurrency: 4,
    providerCacheTtlMs: 300_000,
  },
  ...over,
});

describe('CandidateTokenService', () => {
  it('issues and verifies HMAC-signed candidate tokens and rejects tampering or expiry', () => {
    const svc = new CandidateTokenService(baseConfig());
    const { token, expiresAt } = svc.issue({
      provider: PlaceOrigin.OSM,
      providerPlaceId: 'node/999',
      name: 'Quán Cà Phê Học Tập',
      lat: 10.77,
      lng: 106.7,
      licenseNote: '© OpenStreetMap contributors (ODbL 1.0)',
      storedFields: ['name', 'location'],
    });
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    const source = svc.verify(token);
    expect(source.provider).toBe(PlaceOrigin.OSM);
    expect(source.providerPlaceId).toBe('node/999');

    expect(() => svc.verify(`${token}x`)).toThrow(/không hợp lệ/);

    const expiredSvc = new CandidateTokenService(
      baseConfig({
        placeProviders: {
          ...baseConfig().placeProviders!,
          candidateTokenTtlSeconds: -5,
        },
      }),
    );
    const expired = expiredSvc.issue({
      provider: PlaceOrigin.WIKIDATA,
      providerPlaceId: 'Q123',
      name: 'Thư viện',
      lat: 10.77,
      lng: 106.7,
      licenseNote: 'CC0',
      storedFields: ['name'],
    });
    expect(() => expiredSvc.verify(expired.token)).toThrow(/hết hạn/);
  });
});

describe('Normalization, VN aliases, branch-safe dedup & verified-field protection', () => {
  it('matches Vietnamese names ignoring accents and punctuation', () => {
    expect(nameSimilarityScore('Thư viện Tổng hợp', 'thu vien tong hop')).toBe(1);
    expect(nameSimilarityScore('Highlands Coffee Bách Khoa', 'Highlands Coffee')).toBeGreaterThanOrEqual(0.8);
    expect(nameSimilarityScore('Quán Cà Phê Xanh', 'Thư viện Quốc gia')).toBeLessThan(0.2);
  });

  it('resolves current 2025 VN provinces and legacy pre-merger names/districts', () => {
    expect(resolveProvinceFromText('Sài Gòn')?.code).toBe('79');
    expect(resolveProvinceFromText('Bình Dương')?.code).toBe('79');
    expect(resolveProvinceFromText('Quảng Nam')?.code).toBe('48');
    expect(resolveProvinceFromText('Thừa Thiên Huế')?.code).toBe('46');
    expect(findLegacyAreaInQuery('cafe Cầu Giấy')?.provinceCode).toBe('01');
    expect(findLegacyAreaInQuery('tra sua Quan 1')?.provinceCode).toBe('79');
  });

  it('classifies VN study categories (cafe, trà sữa, cà phê sách, nhà sách, thư viện, coworking, tự học)', () => {
    expect(classifyStudyPlace({ name: 'Trà Sữa Gong Cha' })).toEqual({
      category: PlaceCategory.CAFE,
      subcategory: 'Trà sữa',
    });
    expect(classifyStudyPlace({ name: 'Tranquil Books & Coffee', amenity: 'cafe' })).toEqual({
      category: PlaceCategory.CAFE,
      subcategory: 'Cà phê sách',
    });
    expect(classifyStudyPlace({ name: 'Nhà sách Fahasa', shop: 'books' })).toEqual({
      category: PlaceCategory.LIBRARY,
      subcategory: 'Nhà sách',
    });
    expect(classifyStudyPlace({ name: 'Toong Coworking Space', office: 'coworking' })).toEqual({
      category: PlaceCategory.COWORKING,
      subcategory: 'Coworking space',
    });
    expect(classifyStudyPlace({ name: 'Phòng Tự Học Study Hub' })).toEqual({
      category: PlaceCategory.STUDY_ROOM,
      subcategory: 'Không gian tự học',
    });
    expect(classifyStudyPlace({ name: 'Bệnh viện Bạch Mai' })).toBeNull();
    expect(
      classifyStudyPlace({
        name: 'trụ sở làm việc các sở, ban, ngành tỉnh Cao Bằng',
        office: 'coworking',
      }),
    ).toBeNull();
  });

  it('parses OSM opening_hours strings into OpeningDayDoc[] including overnight', () => {
    const parsed = parseOsmOpeningHours('Mo-Fr 07:30-22:00; Sa-Su 08:00-02:00');
    expect(parsed).toHaveLength(7);
    expect(parsed?.[0]).toEqual({
      day: 'MON',
      closed: false,
      intervals: [{ open: '07:30', close: '22:00' }],
    });
    expect(parsed?.[5]).toEqual({
      day: 'SAT',
      closed: false,
      intervals: [{ open: '08:00', close: '02:00', overnight: true }],
    });
  });

  it('does NOT merge distinct branches of the same chain, but DOES merge same physical venue across providers', () => {
    // Two different Highlands Coffee branches (~300m apart, different street addresses)
    const diffBranch = evaluateDuplicatePair(
      {
        provider: PlaceOrigin.OSM,
        providerPlaceId: 'node/1',
        name: 'Highlands Coffee',
        addressText: '12 Lê Lợi, Phường Bến Nghé, TP.HCM',
        location: { lat: 10.773, lng: 106.701 },
      },
      {
        provider: PlaceOrigin.OVERTURE,
        providerPlaceId: 'ov-2',
        name: 'Highlands Coffee',
        addressText: '98 Nguyễn Huệ, Phường Bến Nghé, TP.HCM',
        location: { lat: 10.7755, lng: 106.703 },
      },
    );
    expect(diffBranch.same).toBe(false);
    expect(diffBranch.reason).toBe('DIFFERENT_BRANCH');

    // Same venue from OSM & Geoapify (~18m apart, same street)
    const sameSpot = evaluateDuplicatePair(
      {
        provider: PlaceOrigin.OSM,
        providerPlaceId: 'node/10',
        name: 'Xofa Café & Bistro',
        addressText: '14 Tống Duy Tân, Hà Nội',
        location: { lat: 21.0298, lng: 105.8442 },
      },
      {
        provider: PlaceOrigin.GEOAPIFY,
        providerPlaceId: 'geo-10',
        name: 'Xofa Cafe',
        addressText: '14 Phố Tống Duy Tân, Hoàn Kiếm, Hà Nội',
        location: { lat: 21.0299, lng: 105.8443 },
      },
    );
    expect(sameSpot.same).toBe(true);
    expect(sameSpot.reason).toBe('COORDS_AND_NAME');
  });

  it('protects admin-verified and locked fields from being overwritten on re-import', () => {
    const { patch, changedFields } = buildSafeImportPatch(
      {
        name: 'Tranquil Books & Coffee',
        category: PlaceCategory.CAFE,
        description: 'Mô tả admin đã xác minh',
        address: { line1: '5 Nguyễn Quang Bích', provinceCode: '01', countryCode: 'VN' },
        location: { type: 'Point', coordinates: [105.8453, 21.0305] },
        phone: undefined,
        website: 'https://official.example.vn',
        hours: [],
        amenities: ['WIFI'],
        fieldStates: [
          { path: 'name', verified: FieldVerifiedStatus.VERIFIED, locked: true },
          { path: 'phone', verified: FieldVerifiedStatus.VERIFIED, locked: false },
          { path: 'website', verified: FieldVerifiedStatus.VERIFIED, locked: true },
        ],
        sources: [{ provider: PlaceOrigin.OSM, providerPlaceId: 'node/1' }],
        origin: PlaceOrigin.OSM,
      },
      {
        name: 'Wrong Scraped Name',
        phone: '+84901234567', // phone is VERIFIED -> must NOT be overwritten
        website: 'https://untrusted.example.com', // LOCKED -> must NOT be overwritten
        hours: [{ day: 'MON' as never, closed: false, intervals: [{ open: '08:00', close: '22:00' }] }], // unlocked & missing -> filled!
        amenities: ['AIR_CONDITIONER'], // unlocked -> merged!
        source: { provider: PlaceOrigin.OVERTURE, providerPlaceId: 'ov-1', licenseNote: 'CDLA' },
      },
    );

    expect(patch.name).toBeUndefined();
    expect(patch.phone).toBeUndefined();
    expect(patch.website).toBeUndefined();
    expect(patch.hours).toHaveLength(1);
    expect(patch.amenities).toEqual(['WIFI', 'AIR_CONDITIONER']);
    expect(changedFields).toContain('hours');
    expect(changedFields).toContain('amenities');
    expect(changedFields).toContain('sources');
  });
});

describe('Streaming open-data parsers (Overture, Foursquare OS, Geofabrik)', () => {
  it('parses Overture GeoJSON, Foursquare CSV, and Geofabrik GeoJSONSeq via constant-RAM stream', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'studyspace-opendata-'));
    try {
      const ovFile = join(dir, 'overture.geojsonseq');
      writeFileSync(
        ovFile,
        [
          '\x1e' +
            JSON.stringify({
              type: 'Feature',
              id: 'ov-hn-1',
              geometry: { type: 'Point', coordinates: [105.8453, 21.0305] },
              properties: {
                names: { primary: 'Tranquil Books & Coffee' },
                categories: { primary: 'coffee_shop' },
                addresses: [{ freeform: '5 Nguyễn Quang Bích', locality: 'Hà Nội', country: 'VN' }],
                phones: ['024 3938 8888'],
                websites: ['tranquil.vn'],
              },
            }),
          '\x1e' +
            JSON.stringify({
              type: 'Feature',
              id: 'ov-us-1',
              geometry: { type: 'Point', coordinates: [-73.98, 40.75] }, // Outside Vietnam -> filtered out
              properties: { names: { primary: 'NYC Coffee' }, categories: { primary: 'coffee_shop' } },
            }),
        ].join('\n'),
      );

      const ovParsed = [];
      for await (const row of streamOpenDataRecords({ filePath: ovFile })) {
        const p = parseOvertureRecord(row);
        if (p) ovParsed.push(p);
      }
      expect(ovParsed).toHaveLength(1);
      expect(ovParsed[0]).toMatchObject({
        provider: PlaceOrigin.OVERTURE,
        providerPlaceId: 'ov-hn-1',
        category: PlaceCategory.CAFE,
        provinceCode: '01',
        phone: '+842439388888',
        website: 'https://tranquil.vn/',
      });

      const fsqFile = join(dir, 'foursquare.csv');
      writeFileSync(
        fsqFile,
        [
          'fsq_place_id,name,latitude,longitude,address,locality,region,country,tel,website,fsq_category_labels',
          'fsq-hcm-1,"Work Saigon Coworking",10.7852,106.6881,"267/2 Điện Biên Phủ","Hồ Chí Minh","TP.HCM",VN,0909123456,worksaigon.com,"Business > Coworking Space"',
          'fsq-closed,"Closed Cafe",10.7852,106.6881,"1 Lê Lợi","Hồ Chí Minh","TP.HCM",VN,,,Coffee Shop',
        ].join('\n'),
      );

      const fsqParsed = [];
      for await (const row of streamOpenDataRecords({ filePath: fsqFile })) {
        const p = parseFoursquareOsRecord(row);
        if (p) fsqParsed.push(p);
      }
      expect(fsqParsed.length).toBeGreaterThanOrEqual(1);
      expect(fsqParsed[0]).toMatchObject({
        provider: PlaceOrigin.FOURSQUARE_OS,
        providerPlaceId: 'fsq-hcm-1',
        category: PlaceCategory.COWORKING,
        provinceCode: '79',
      });

      const geoParsed = parseGeofabrikOsmRecord({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [108.2208, 16.0678] },
        properties: {
          '@type': 'node',
          '@id': '999888',
          name: 'Thư viện Khoa học Tổng hợp Đà Nẵng',
          amenity: 'library',
          'addr:street': 'Bạch Đằng',
          'addr:city': 'Đà Nẵng',
          opening_hours: 'Mo-Su 07:30-21:00',
          internet_access: 'wlan',
        },
      });
      expect(geoParsed).toMatchObject({
        provider: PlaceOrigin.OSM,
        providerPlaceId: 'node/999888',
        category: PlaceCategory.LIBRARY,
        provinceCode: '48',
        amenities: ['WIFI'],
      });
      expect(geoParsed?.hours).toHaveLength(7);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('PlaceProvidersService (multi-provider resilience, failover, 403/429/timeout)', () => {
  it('combines OSM and Wikidata results, skips unconfigured providers, and signs tokens', async () => {
    const cfg = baseConfig();
    const tokens = new CandidateTokenService(cfg);
    const svc = new PlaceProvidersService(cfg, tokens);

    svc.setFetcher(
      vi.fn(async (url: string) => {
        if (url.startsWith('https://nominatim.test')) {
          return new Response(
            JSON.stringify([
              {
                osm_type: 'node',
                osm_id: 101,
                name: 'Cà Phê Học Bài',
                display_name: 'Cà Phê Học Bài, Quận 1, TP.HCM',
                type: 'cafe',
                lat: '10.775',
                lon: '106.701',
              },
            ]),
            { status: 200 },
          );
        }
        if (url.includes('wbsearchentities')) {
          return new Response(
            JSON.stringify({
              search: [{ id: 'Q42', label: 'Thư viện Khoa học Tổng hợp', description: 'Thư viện tại TP.HCM' }],
            }),
            { status: 200 },
          );
        }
        if (url.includes('wbgetentities')) {
          return new Response(
            JSON.stringify({
              entities: {
                Q42: {
                  claims: {
                    P625: [{ mainsnak: { datavalue: { value: { latitude: 10.777, longitude: 106.697 } } } }],
                  },
                },
              },
            }),
            { status: 200 },
          );
        }
        return new Response('[]', { status: 404 });
      }),
    );

    const page = await svc.searchCandidates({ q: 'thư viện' });
    expect(page.items).toHaveLength(2);
    expect(page.items.map(i => i.provider)).toEqual([PlaceOrigin.OSM, PlaceOrigin.WIKIDATA]);
    expect(JSON.stringify(page)).not.toContain('GOOGLE_PLACES_API_KEY');
    const verified = tokens.verify(page.items[0].candidateToken);
    expect(verified.providerPlaceId).toBe('node/101');
  });

  it('fails over across Overpass mirrors, integrates Photon, Geoapify & Goong, and isolates Google 403', async () => {
    const cfg = baseConfig({
      placeProviders: {
        ...baseConfig().placeProviders!,
        googlePlacesApiKey: 'fake-google-key',
        geoapifyApiKey: 'fake-geoapify-key',
        goongApiKey: 'fake-goong-key',
      },
    });
    const svc = new PlaceProvidersService(cfg, new CandidateTokenService(cfg));

    svc.setFetcher(
      vi.fn(async (url: string) => {
        if (url.startsWith('https://overpass-primary.test')) {
          return new Response('Bad Gateway', { status: 502 });
        }
        if (url.startsWith('https://overpass-mirror.test')) {
          return new Response(
            JSON.stringify({
              elements: [
                {
                  type: 'node',
                  id: 701,
                  lat: 21.0305,
                  lon: 105.8453,
                  tags: {
                    name: 'Tranquil Books & Coffee',
                    amenity: 'cafe',
                    'addr:housenumber': '5',
                    'addr:street': 'Nguyễn Quang Bích',
                    'addr:city': 'Hà Nội',
                    opening_hours: 'Mo-Su 08:00-22:30',
                    internet_access: 'wlan',
                    air_conditioning: 'yes',
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('https://photon.test')) {
          return new Response(
            JSON.stringify({
              features: [
                {
                  geometry: { coordinates: [105.851, 21.025] },
                  properties: {
                    osm_type: 'N',
                    osm_id: 702,
                    osm_key: 'amenity',
                    osm_value: 'cafe',
                    name: 'Cafe Giảng',
                    street: 'Nguyễn Hữu Huân',
                    city: 'Hà Nội',
                    countrycode: 'VN',
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('https://api.geoapify.com')) {
          return new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: 'geo-99',
                    name: 'Toong Coworking Tràng Thi',
                    formatted: '8 Tràng Thi, Hoàn Kiếm, Hà Nội',
                    address_line1: '8 Tràng Thi',
                    city: 'Hà Nội',
                    lat: 21.0268,
                    lon: 105.8482,
                    categories: ['office.coworking'],
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('https://rsapi.goong.io/Place/AutoComplete')) {
          return new Response(
            JSON.stringify({
              predictions: [{ place_id: 'goong-1', structured_formatting: { main_text: 'Xofa Café' } }],
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('https://rsapi.goong.io/Place/Detail')) {
          return new Response(
            JSON.stringify({
              result: {
                place_id: 'goong-1',
                name: 'Xofa Café',
                formatted_address: '14 Tống Duy Tân, Hoàn Kiếm, Hà Nội',
                geometry: { location: { lat: 21.0295, lng: 105.844 } },
              },
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('https://places.googleapis.com')) {
          return new Response(
            JSON.stringify({ error: { code: 403, message: 'The caller does not have permission', status: 'PERMISSION_DENIED' } }),
            { status: 403 },
          );
        }
        return new Response('[]', { status: 200 });
      }),
    );

    const res = await svc.searchCandidates({
      provinceCode: '01',
      providers: ['OVERPASS', 'PHOTON', 'GEOAPIFY', 'GOONG', 'GOOGLE_PLACES'],
    });
    expect(res.items.length).toBe(4);
    expect(res.items.map(i => i.sourceEngine)).toEqual(
      expect.arrayContaining(['OVERPASS', 'PHOTON', 'GEOAPIFY', 'GOONG']),
    );
    const tranquil = res.items.find(i => i.name.includes('Tranquil'));
    expect(tranquil?.amenities).toEqual(expect.arrayContaining(['WIFI', 'AIR_CONDITIONER']));
    expect(tranquil?.hours).toHaveLength(7);

    // Health check reports Google Places 403 PERMISSION_DENIED with diagnostic hint, while Overpass/Photon/Geoapify/Goong are HEALTHY
    const health = svc.getProvidersHealth();
    const google = health.find(h => h.provider === 'GOOGLE_PLACES');
    expect(google?.status).toBe('PERMISSION_DENIED');
    expect(google?.bulkImportAllowed).toBe(false);
    expect(google?.cacheable).toBe(false);
    expect(google?.diagnosticHint).toContain('Places API (New)');
    expect(health.find(h => h.provider === 'OVERPASS')?.status).toBe('HEALTHY');
  });

  it('returns 429 UPSTREAM_RATE_LIMITED, handles timeout, and returns 503 when unconfigured provider requested alone', async () => {
    const cfg = baseConfig();
    const svc = new PlaceProvidersService(cfg, new CandidateTokenService(cfg));
    svc.setFetcher(vi.fn(async () => new Response('too many', { status: 429 })));

    await expect(svc.searchCandidates({ q: 'cafe', providers: ['OSM'] })).rejects.toMatchObject({
      code: 'UPSTREAM_RATE_LIMITED',
    });

    await expect(
      svc.searchCandidates({ q: 'cafe', providers: ['GOOGLE_PLACES'] }),
    ).rejects.toMatchObject({
      code: 'EXTERNAL_PROVIDER_UNAVAILABLE',
    });

    // Timeout simulation
    const timeoutSvc = new PlaceProvidersService(cfg, new CandidateTokenService(cfg));
    timeoutSvc.setFetcher(
      vi.fn(async () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }),
    );
    await expect(timeoutSvc.searchCandidates({ q: 'cafe', providers: ['PHOTON'] })).rejects.toMatchObject({
      code: 'EXTERNAL_PROVIDER_UNAVAILABLE',
    });
  });

  it('loads default study candidates across sources when no filter is set, and filters by category + province + ward', async () => {
    const cfg = baseConfig();
    const svc = new PlaceProvidersService(cfg, new CandidateTokenService(cfg));
    const fetchedUrls: string[] = [];
    svc.setFetcher(
      vi.fn(async (url: string) => {
        fetchedUrls.push(url);
        if (url.startsWith('https://nominatim.test')) {
          const qParam = new URL(url).searchParams.get('q') ?? '';
          return new Response(
            JSON.stringify([
              {
                osm_type: 'node',
                osm_id: fetchedUrls.length,
                name: `Place ${qParam}`,
                display_name: `${qParam}, Việt Nam`,
                lat: String(21.02 + fetchedUrls.length * 0.01),
                lon: '105.8542',
              },
            ]),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ search: [], features: [], elements: [] }), { status: 200 });
      }),
    );

    const defaultPage = await svc.searchCandidates({ providers: ['OSM'] });
    expect(defaultPage.items.length).toBeGreaterThanOrEqual(3);
    const osmQueries = fetchedUrls
      .filter(u => u.startsWith('https://nominatim.test'))
      .map(u => new URL(u).searchParams.get('q'));
    expect(osmQueries).toEqual(['thư viện', 'quán cà phê', 'coworking']);

    fetchedUrls.length = 0;
    const filtered = await svc.searchCandidates({
      category: PlaceCategory.LIBRARY,
      province: 'Thành phố Hà Nội',
      ward: 'Phường Ba Đình',
      providers: ['OSM'],
    });
    expect(filtered.items).toHaveLength(1);
    expect(new URL(fetchedUrls[0]).searchParams.get('q')).toBe('thư viện, Phường Ba Đình, Thành phố Hà Nội');
  });

  it('reverse-geocodes coordinates to VN street/ward/province and forward-geocodes address back to coordinates', async () => {
    const cfg = baseConfig();
    const fakeTaxonomy = {
      listProvinces: vi.fn(async () => ({
        items: [{ id: 'vn-p-01', code: '01', name: 'Thành phố Hà Nội', active: true }],
      })),
      listWards: vi.fn(async () => ({
        items: [{ id: 'vn-w-09640', code: '09640', name: 'Phường Tùng Thiện', active: true }],
      })),
    };
    const svc = new PlaceProvidersService(
      cfg,
      new CandidateTokenService(cfg),
      fakeTaxonomy as never,
    );
    svc.setFetcher(
      vi.fn(async (url: string) => {
        if (url.includes('/reverse?')) {
          return new Response(
            JSON.stringify({
              display_name: 'Phố Thanh Vị, Phường Tùng Thiện, Hà Nội, Việt Nam',
              address: {
                road: 'Phố Thanh Vị',
                city_district: 'Phường Tùng Thiện',
                city: 'Hà Nội',
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify([
            {
              lat: '21.1151094',
              lon: '105.4851044',
              display_name: 'Phố Thanh Vị, Phường Tùng Thiện, Hà Nội, Việt Nam',
              address: {
                road: 'Phố Thanh Vị',
                city_district: 'Phường Tùng Thiện',
                city: 'Hà Nội',
              },
            },
          ]),
          { status: 200 },
        );
      }),
    );

    const reversed = await svc.reverseGeocode({ lat: 21.1151094, lng: 105.4851044 });
    expect(reversed).toMatchObject({
      line1: 'Phố Thanh Vị',
      provinceCode: '01',
      provinceName: 'Thành phố Hà Nội',
      wardCode: '09640',
      wardName: 'Phường Tùng Thiện',
    });

    const geocoded = await svc.forwardGeocode({
      line1: 'Phố Thanh Vị',
      provinceCode: '01',
      wardCode: '09640',
    });
    expect(geocoded.location).toEqual({ lat: 21.115109, lng: 105.485104 });
    expect(geocoded.provinceCode).toBe('01');
    expect(geocoded.wardCode).toBe('09640');
  });

  it('deduplicates and enriches complementary fields across providers without dropping distinct branches', () => {
    const { items, duplicatesCollapsed } = deduplicateAndEnrichCandidates([
      [
        {
          provider: PlaceOrigin.OSM,
          sourceEngine: 'OVERPASS',
          providerPlaceId: 'node/1',
          name: 'Highlands Coffee',
          nameNormalized: 'highlands coffee',
          category: PlaceCategory.CAFE,
          addressText: '12 Lê Lợi, Q1, TP.HCM',
          location: { lat: 10.773, lng: 106.701 },
          amenities: ['WIFI'],
          licenseNotice: 'ODbL',
          storedFields: ['name'],
          bulkImportAllowed: true,
        },
        {
          provider: PlaceOrigin.OSM,
          sourceEngine: 'OVERPASS',
          providerPlaceId: 'node/2',
          name: 'Highlands Coffee',
          nameNormalized: 'highlands coffee',
          category: PlaceCategory.CAFE,
          addressText: '98 Nguyễn Huệ, Q1, TP.HCM',
          location: { lat: 10.7755, lng: 106.703 },
          amenities: ['WIFI'],
          licenseNotice: 'ODbL',
          storedFields: ['name'],
          bulkImportAllowed: true,
        },
      ],
      [
        {
          provider: PlaceOrigin.GEOAPIFY,
          sourceEngine: 'GEOAPIFY',
          providerPlaceId: 'geo/1',
          name: 'Highlands Coffee',
          nameNormalized: 'highlands coffee',
          category: PlaceCategory.CAFE,
          addressText: '12 Lê Lợi, Q1, TP.HCM',
          location: { lat: 10.7731, lng: 106.7011 },
          phone: '+842812345678',
          amenities: ['AIR_CONDITIONER'],
          licenseNotice: 'Geoapify',
          storedFields: ['name', 'phone'],
          bulkImportAllowed: true,
        },
      ],
    ]);

    expect(duplicatesCollapsed).toBe(1);
    expect(items).toHaveLength(2); // Both branches preserved!
    expect(items[0].phone).toBe('+842812345678'); // Enriched from Geoapify!
    expect(items[0].amenities).toEqual(['WIFI', 'AIR_CONDITIONER']);
  });

  it('silently skips Goong with zero HTTP requests or errors when GOONG_API_KEY is empty', async () => {
    const cfg = baseConfig({
      placeProviders: {
        ...baseConfig().placeProviders!,
        goongApiKey: '   ',
        geoapifyApiKey: 'fake-geoapify-key',
      },
    });
    const svc = new PlaceProvidersService(cfg, new CandidateTokenService(cfg));
    const calledUrls: string[] = [];
    svc.setFetcher(
      vi.fn(async (url: string) => {
        calledUrls.push(url);
        if (url.startsWith('https://api.geoapify.com')) {
          return new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: 'geo-hn-1',
                    name: 'Highlands Coffee Lê Thạch',
                    formatted: '8a Lê Thạch, Hoàn Kiếm, Hà Nội',
                    lat: 21.0281,
                    lon: 105.8551,
                    categories: ['catering.cafe'],
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ elements: [], features: [], search: [] }), { status: 200 });
      }),
    );

    const directGoong = await svc.searchGoong({ q: 'cafe' });
    expect(directGoong).toEqual([]);

    const res = await svc.searchCandidates({
      provinceCode: '01',
      providers: ['GEOAPIFY', 'GOONG'],
    });
    expect(res.items).toHaveLength(1);
    expect(calledUrls.some(u => u.includes('goong.io'))).toBe(false);

    const health = svc.getProvidersHealth();
    expect(health.find(h => h.provider === 'GOONG')).toMatchObject({
      configured: false,
      status: 'UNCONFIGURED',
      failureCount: 0,
    });
  });

  it('re-centers search on selected ward and filters out venues from distant wards', async () => {
    const cfg = baseConfig({
      placeProviders: {
        ...baseConfig().placeProviders!,
        geoapifyApiKey: 'fake-geoapify-key',
      },
    });
    const svc = new PlaceProvidersService(cfg, new CandidateTokenService(cfg));
    const calledUrls: string[] = [];
    svc.setFetcher(
      vi.fn(async (url: string) => {
        calledUrls.push(url);
        if (url.startsWith('https://api.geoapify.com')) {
          return new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: 'hd-1',
                    name: 'Cafe Quang Trung Hà Đông',
                    formatted: '12 Quang Trung, Phường Hà Đông, Thành phố Hà Nội',
                    lat: 20.9715,
                    lon: 105.7785,
                    categories: ['catering.cafe'],
                  },
                },
                {
                  properties: {
                    place_id: 'hk-far',
                    name: 'Cafe Hoàn Kiếm Xa',
                    formatted: '8a Lê Thạch, Phường Hoàn Kiếm, Thành phố Hà Nội',
                    lat: 21.0281,
                    lon: 105.8551, // ~10 km away from Ha Dong!
                    categories: ['catering.cafe'],
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ elements: [], features: [], search: [] }), { status: 200 });
      }),
    );

    const res = await svc.searchCandidates({
      category: PlaceCategory.CAFE,
      provinceCode: '01',
      province: 'Thành phố Hà Nội',
      wardCode: '09556',
      ward: 'Phường Hà Đông',
      // Caller sent Hanoi province center (Hoan Kiem), backend must re-center on Ha Dong!
      lat: 21.0285,
      lng: 105.8542,
      radiusMeters: 5000,
      providers: ['GEOAPIFY'],
    });

    expect(calledUrls[0]).toContain('circle%3A105.7788%2C20.9718%2C5000');
    expect(res.items).toHaveLength(1);
    expect(res.items[0].name).toBe('Cafe Quang Trung Hà Đông');
    expect(res.items[0].wardCode).toBe('09556');
  });
});
