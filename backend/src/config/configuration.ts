export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
};

export type PlaceProvidersConfig = {
  osmOverpassUrl: string;
  osmOverpassMirrors?: string[];
  osmNominatimUrl: string;
  photonApiUrl?: string;
  osmUserAgent: string;
  wikidataApiUrl: string;
  googlePlacesApiKey?: string;
  geoapifyApiKey?: string;
  goongApiKey?: string;
  candidateTokenTtlSeconds: number;
  providerTimeoutMs: number;
  providerMaxConcurrency?: number;
  providerCacheTtlMs?: number;
};

export type AppConfig = {
  nodeEnv: string;
  port: number;
  mongoUri: string;
  jwtAccessSecret: string;
  jwtAccessTtlSeconds: number;
  refreshTtlDays: number;
  otpTtlSeconds: number;
  otpMaxAttempts: number;
  otpCooldownSeconds: number;
  googleClientIds: string[];
  smtp?: SmtpConfig;
  disableRateLimit: boolean;
  corsOrigins: string[];
  placeProviders?: PlaceProvidersConfig;
};

export const APP_CONFIG = 'APP_CONFIG';

const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const list = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

// Fails fast on missing/weak secrets instead of silently running insecurely.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const secret = env.JWT_ACCESS_SECRET ?? '';
  if (secret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be set and at least 32 characters');
  }
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required');
  }
  const nodeEnv = env.NODE_ENV ?? 'development';
  const smtpPort = int(env.SMTP_PORT, 587);
  const smtp: SmtpConfig | undefined = env.SMTP_HOST
    ? {
        host: env.SMTP_HOST,
        port: smtpPort,
        // Port 465 is implicit TLS; 587 upgrades with STARTTLS.
        secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : smtpPort === 465,
        user: env.SMTP_USER || undefined,
        pass: env.SMTP_PASS || undefined,
        from: env.MAIL_FROM ?? '',
      }
    : undefined;
  if (smtp && !smtp.from) {
    throw new Error('MAIL_FROM is required when SMTP_HOST is set');
  }
  if (nodeEnv === 'production' && !smtp) {
    // Without email nobody can verify an account or reset a password.
    throw new Error('SMTP_HOST (and MAIL_FROM) must be configured in production');
  }
  return {
    nodeEnv,
    port: int(env.PORT, 3000),
    mongoUri: env.MONGODB_URI,
    jwtAccessSecret: secret,
    jwtAccessTtlSeconds: int(env.JWT_ACCESS_TTL_SECONDS, 900),
    refreshTtlDays: int(env.REFRESH_TTL_DAYS, 30),
    otpTtlSeconds: int(env.OTP_TTL_SECONDS, 300),
    otpMaxAttempts: int(env.OTP_MAX_ATTEMPTS, 5),
    otpCooldownSeconds: int(env.OTP_COOLDOWN_SECONDS, 60),
    googleClientIds: list(env.GOOGLE_CLIENT_IDS),
    smtp,
    // Only honoured outside production so it cannot be left on by mistake.
    disableRateLimit: env.RATE_LIMIT_DISABLED === 'true' && nodeEnv !== 'production',
    corsOrigins: list(env.CORS_ORIGINS),
    placeProviders: {
      osmOverpassUrl: env.OSM_OVERPASS_URL || 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
      osmOverpassMirrors: (() => {
        const custom = list(env.OSM_OVERPASS_MIRRORS);
        if (custom.length > 0) return custom;
        return [
          'https://overpass-api.de/api/interpreter',
          'https://overpass.private.coffee/api/interpreter',
          'https://overpass.kumi.systems/api/interpreter',
        ];
      })(),
      osmNominatimUrl: env.OSM_NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
      photonApiUrl: env.PHOTON_API_URL || 'https://photon.komoot.io',
      osmUserAgent: env.OSM_USER_AGENT || 'StudySpaceG1/1.0 (+https://studyspace.local)',
      wikidataApiUrl: env.WIKIDATA_API_URL || 'https://www.wikidata.org/w/api.php',
      googlePlacesApiKey: env.GOOGLE_PLACES_API_KEY?.trim() || undefined,
      geoapifyApiKey: env.GEOAPIFY_API_KEY?.trim() || undefined,
      goongApiKey: env.GOONG_API_KEY?.trim() || undefined,
      candidateTokenTtlSeconds: int(env.PLACE_CANDIDATE_TOKEN_TTL_SECONDS, 900),
      providerTimeoutMs: int(env.PLACE_PROVIDER_TIMEOUT_MS, 9000),
      providerMaxConcurrency: int(env.PLACE_PROVIDER_MAX_CONCURRENCY, 4),
      providerCacheTtlMs: int(env.PLACE_PROVIDER_CACHE_TTL_MS, 300_000),
    },
  };
}
