import { PlaceOrigin } from '../place.enums';

export type PlaceSearchProviderName =
  | 'OVERPASS'
  | 'PHOTON'
  | 'OSM'
  | 'WIKIDATA'
  | 'GOOGLE_PLACES'
  | 'GEOAPIFY'
  | 'GOONG';

export type ProviderHealthStatus =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'OPEN'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'UNCONFIGURED';

export type ProviderMetadata = {
  provider: PlaceSearchProviderName;
  origin: PlaceOrigin;
  label: string;
  cacheable: boolean;
  bulkImportAllowed: boolean;
  minIntervalMs: number;
  licenseNotice: string;
};

export const PROVIDER_CATALOG: Record<PlaceSearchProviderName, ProviderMetadata> = {
  OVERPASS: {
    provider: 'OVERPASS',
    origin: PlaceOrigin.OSM,
    label: 'OpenStreetMap Overpass',
    cacheable: true,
    bulkImportAllowed: true,
    minIntervalMs: 300,
    licenseNotice: '© OpenStreetMap contributors (ODbL 1.0)',
  },
  PHOTON: {
    provider: 'PHOTON',
    origin: PlaceOrigin.OSM,
    label: 'Photon (Komoot OSM)',
    cacheable: true,
    bulkImportAllowed: true,
    minIntervalMs: 150,
    licenseNotice: '© OpenStreetMap contributors via Photon (ODbL 1.0)',
  },
  OSM: {
    provider: 'OSM',
    origin: PlaceOrigin.OSM,
    label: 'OpenStreetMap Nominatim',
    cacheable: true,
    bulkImportAllowed: true,
    minIntervalMs: 1050, // Nominatim Usage Policy: max 1 req/sec
    licenseNotice: '© OpenStreetMap contributors (ODbL 1.0)',
  },
  WIKIDATA: {
    provider: 'WIKIDATA',
    origin: PlaceOrigin.WIKIDATA,
    label: 'Wikidata',
    cacheable: true,
    bulkImportAllowed: true,
    minIntervalMs: 100,
    licenseNotice: 'Wikidata (CC0 1.0 Public Domain)',
  },
  GEOAPIFY: {
    provider: 'GEOAPIFY',
    origin: PlaceOrigin.GEOAPIFY,
    label: 'Geoapify Places',
    cacheable: true,
    bulkImportAllowed: true,
    minIntervalMs: 100,
    licenseNotice: '© Geoapify · © OpenStreetMap contributors (ODbL 1.0)',
  },
  GOONG: {
    provider: 'GOONG',
    origin: PlaceOrigin.GOONG,
    label: 'Goong Places VN',
    cacheable: true,
    bulkImportAllowed: true,
    minIntervalMs: 120,
    licenseNotice: 'Goong Maps Vietnam API',
  },
  GOOGLE_PLACES: {
    provider: 'GOOGLE_PLACES',
    origin: PlaceOrigin.GOOGLE_PLACES,
    label: 'Google Places (New)',
    cacheable: false, // Strictly forbidden by Google Maps Platform TOS
    bulkImportAllowed: false, // Strictly forbidden to build database from Google Places
    minIntervalMs: 100,
    licenseNotice: 'Google Places API (chỉ lưu mã liên kết & nguồn dẫn theo điều khoản Google)',
  },
};

export type CircuitRecord = {
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  openUntil?: number;
  lastLatencyMs?: number;
  lastStatus?: number;
  lastError?: string;
  diagnosticHint?: string;
};

export class UpstreamProviderError extends Error {
  constructor(
    public readonly code:
      | 'UPSTREAM_RATE_LIMITED'
      | 'EXTERNAL_PROVIDER_UNAVAILABLE'
      | 'PROVIDER_PERMISSION_DENIED',
    public readonly status: number,
    message: string,
    public readonly retryable: boolean,
    public readonly diagnosticHint?: string,
  ) {
    super(message);
  }
}

export function diagnoseGooglePlacesError(status: number, bodyText: string): {
  message: string;
  hint: string;
} {
  const lower = bodyText.toLowerCase();
  if (status === 403) {
    if (lower.includes('billing')) {
      return {
        message: 'Google Places API (New) từ chối (403): Dự án Google Cloud chưa kích hoạt Billing.',
        hint: 'Mở Google Cloud Console -> Billing -> gắn tài khoản thanh toán cho project chứa GOOGLE_PLACES_API_KEY.',
      };
    }
    if (lower.includes('referer') || lower.includes('referrer') || lower.includes('restriction')) {
      return {
        message: 'Google Places API (New) từ chối (403): API key đang bị giới hạn HTTP Referrer hoặc API.',
        hint: 'Vào APIs & Services -> Credentials -> chọn key -> Application restrictions đặt None hoặc IP server, và API restrictions thêm Places API (New).',
      };
    }
    if (lower.includes('legacy')) {
      return {
        message: 'Google Places trả về lỗi Legacy API.',
        hint: 'Bật Places API (New) (places.googleapis.com) thay vì Places API cũ.',
      };
    }
    return {
      message: 'Google Places API (New) từ chối (403 PERMISSION_DENIED).',
      hint: 'Kiểm tra 3 điểm trên Google Cloud Console: (1) Đã bật Places API (New) - places.googleapis.com, (2) Đã gắn Billing cho project, (3) API key không bị giới hạn HTTP Referrer và cho phép Places API (New).',
    };
  }
  if (status === 429) {
    return {
      message: 'Google Places API đang vượt hạn mức truy vấn (429).',
      hint: 'Kiểm tra Quotas của Places API (New) trong Google Cloud Console hoặc thử lại sau.',
    };
  }
  return {
    message: `Google Places API phản hồi lỗi (${status}).`,
    hint: bodyText.slice(0, 200) || undefined as never,
  };
}

export class ProviderCircuitBreaker {
  private readonly records = new Map<PlaceSearchProviderName, CircuitRecord>();
  private readonly lastCallAt = new Map<PlaceSearchProviderName, number>();

  constructor(
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 60_000,
  ) {}

  private ensure(provider: PlaceSearchProviderName): CircuitRecord {
    let rec = this.records.get(provider);
    if (!rec) {
      rec = { successCount: 0, failureCount: 0, consecutiveFailures: 0 };
      this.records.set(provider, rec);
    }
    return rec;
  }

  canRequest(provider: PlaceSearchProviderName, now = Date.now()): boolean {
    const rec = this.ensure(provider);
    if (!rec.openUntil) return true;
    return now >= rec.openUntil; // HALF_OPEN probe allowed once cooldown expires
  }

  recordSuccess(provider: PlaceSearchProviderName, latencyMs: number, status = 200) {
    const rec = this.ensure(provider);
    rec.successCount += 1;
    rec.consecutiveFailures = 0;
    rec.openUntil = undefined;
    rec.lastLatencyMs = latencyMs;
    rec.lastStatus = status;
    rec.lastError = undefined;
    rec.diagnosticHint = undefined;
  }

  recordFailure(
    provider: PlaceSearchProviderName,
    err: { status?: number; message: string; diagnosticHint?: string },
    latencyMs?: number,
    now = Date.now(),
  ) {
    const rec = this.ensure(provider);
    rec.failureCount += 1;
    rec.consecutiveFailures += 1;
    rec.lastLatencyMs = latencyMs;
    rec.lastStatus = err.status;
    rec.lastError = err.message;
    rec.diagnosticHint = err.diagnosticHint;
    // Open immediately on 403/401 permission errors for 2 minutes to avoid hammering broken keys
    if (err.status === 403 || err.status === 401) {
      rec.openUntil = now + Math.max(this.cooldownMs, 120_000);
    } else if (rec.consecutiveFailures >= this.failureThreshold) {
      rec.openUntil = now + this.cooldownMs;
    }
  }

  async waitRateLimit(provider: PlaceSearchProviderName, enabled: boolean): Promise<void> {
    if (!enabled) return;
    const minInterval = PROVIDER_CATALOG[provider].minIntervalMs;
    if (minInterval <= 0) return;
    const now = Date.now();
    const prev = this.lastCallAt.get(provider) ?? 0;
    const wait = prev + minInterval - now;
    if (wait > 0) {
      this.lastCallAt.set(provider, prev + minInterval);
      await new Promise<void>(resolve => setTimeout(resolve, wait));
    } else {
      this.lastCallAt.set(provider, now);
    }
  }

  getHealth(provider: PlaceSearchProviderName, configured: boolean, now = Date.now()) {
    const meta = PROVIDER_CATALOG[provider];
    const rec = this.ensure(provider);
    let status: ProviderHealthStatus = 'HEALTHY';
    if (!configured) {
      status = 'UNCONFIGURED';
    } else if (rec.lastStatus === 403 || rec.lastStatus === 401) {
      status = 'PERMISSION_DENIED';
    } else if (rec.openUntil && now < rec.openUntil) {
      status = rec.lastStatus === 429 ? 'RATE_LIMITED' : 'OPEN';
    } else if (rec.consecutiveFailures > 0) {
      status = 'DEGRADED';
    }
    return {
      provider,
      label: meta.label,
      configured,
      cacheable: meta.cacheable,
      bulkImportAllowed: meta.bulkImportAllowed,
      status,
      successCount: rec.successCount,
      failureCount: rec.failureCount,
      consecutiveFailures: rec.consecutiveFailures,
      ...(rec.lastLatencyMs !== undefined ? { lastLatencyMs: rec.lastLatencyMs } : {}),
      ...(rec.lastStatus !== undefined ? { lastStatus: rec.lastStatus } : {}),
      ...(rec.lastError ? { lastError: rec.lastError } : {}),
      ...(rec.diagnosticHint ? { diagnosticHint: rec.diagnosticHint } : {}),
      ...(rec.openUntil && now < rec.openUntil
        ? { openUntil: new Date(rec.openUntil).toISOString() }
        : {}),
      licenseNotice: meta.licenseNotice,
    };
  }

  reset() {
    this.records.clear();
    this.lastCallAt.clear();
  }
}

export class ComplianceCache<T> {
  private readonly store = new Map<string, { expiresAt: number; value: T }>();

  constructor(
    private readonly ttlMs = 300_000,
    private readonly maxEntries = 200,
  ) {}

  get(provider: PlaceSearchProviderName, key: string): T | undefined {
    if (!PROVIDER_CATALOG[provider].cacheable) return undefined;
    const full = `${provider}:${key}`;
    const entry = this.store.get(full);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(full);
      return undefined;
    }
    return entry.value;
  }

  set(provider: PlaceSearchProviderName, key: string, value: T) {
    if (!PROVIDER_CATALOG[provider].cacheable) return;
    const full = `${provider}:${key}`;
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }
    this.store.set(full, { expiresAt: Date.now() + this.ttlMs, value });
  }

  clear() {
    this.store.clear();
  }
}

/** Runs async tasks with bounded concurrency, preserving order and returning settled results. */
export async function runWithConcurrency<T>(
  tasks: (() => Promise<T>)[],
  maxConcurrency = 4,
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  const limit = Math.max(1, Math.min(maxConcurrency, tasks.length || 1));
  let cursor = 0;

  const worker = async () => {
    while (cursor < tasks.length) {
      const idx = cursor;
      cursor += 1;
      try {
        const value = await tasks[idx]();
        results[idx] = { status: 'fulfilled', value };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  };

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}
