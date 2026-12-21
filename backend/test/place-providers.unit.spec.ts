import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../src/config/configuration';
import { PlaceCategory, PlaceOrigin } from '../src/modules/places/place.enums';
import { CandidateTokenService } from '../src/modules/places/providers/candidate-token.service';
import { nameSimilarityScore } from '../src/modules/places/providers/duplicate-check.service';
import { PlaceProvidersService } from '../src/modules/places/providers/place-providers.service';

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
    osmOverpassUrl: 'https://overpass.test',
    osmNominatimUrl: 'https://nominatim.test',
    osmUserAgent: 'StudySpaceTest/1.0',
    wikidataApiUrl: 'https://wikidata.test/w/api.php',
    candidateTokenTtlSeconds: 60,
    providerTimeoutMs: 2000,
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

    // Tampered token -> SOURCE_TOKEN_INVALID
    expect(() => svc.verify(`${token}x`)).toThrow(/không hợp lệ/);

    // Expired token -> SOURCE_TOKEN_INVALID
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

describe('nameSimilarityScore', () => {
  it('matches Vietnamese names ignoring accents and punctuation', () => {
    expect(nameSimilarityScore('Thư viện Tổng hợp', 'thu vien tong hop')).toBe(1);
    expect(nameSimilarityScore('Highlands Coffee Bách Khoa', 'Highlands Coffee')).toBeGreaterThanOrEqual(0.8);
    expect(nameSimilarityScore('Quán Cà Phê Xanh', 'Thư viện Quốc gia')).toBeLessThan(0.2);
  });
});

describe('PlaceProvidersService (mocked upstream HTTP)', () => {
  it('combines OSM and Wikidata results, skips unconfigured Google Places, and signs tokens', async () => {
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
    // Verify issued candidate token parses cleanly
    const verified = tokens.verify(page.items[0].candidateToken);
    expect(verified.providerPlaceId).toBe('node/101');
  });

  it('returns 429 UPSTREAM_RATE_LIMITED when upstream rate-limits and 503 when Google requested without key', async () => {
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
                lat: '21.0285',
                lon: '105.8542',
              },
            ]),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ search: [] }), { status: 200 });
      }),
    );

    const defaultPage = await svc.searchCandidates({});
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
});
