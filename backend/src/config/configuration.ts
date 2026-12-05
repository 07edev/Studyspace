export type BrevoConfig = {
  apiKey: string;
  senderEmail: string;
  senderName: string;
  apiUrl: string;
  timeoutMs: number;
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
  brevo?: BrevoConfig;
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

export type LoadConfigOptions = {
  /** Overrides whether Brevo credentials are required (default: true outside NODE_ENV=test). */
  requireBrevo?: boolean;
};

// Fails fast on missing/weak secrets instead of silently running insecurely.
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  options: LoadConfigOptions = {},
): AppConfig {
  const secret = env.JWT_ACCESS_SECRET ?? '';
  if (secret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be set and at least 32 characters');
  }
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required');
  }
  const nodeEnv = env.NODE_ENV ?? 'development';
  const requireBrevo = options.requireBrevo ?? nodeEnv !== 'test';
  const brevoApiKey = env.BREVO_API_KEY?.trim() ?? '';
  const brevoSenderEmail = env.BREVO_SENDER_EMAIL?.trim() ?? '';
  const brevoSenderName = env.BREVO_SENDER_NAME?.trim() || 'StudySpace';
  const brevoApiUrl = env.BREVO_API_URL?.trim() || DEFAULT_BREVO_API_URL;
  const brevoTimeoutMs = int(env.BREVO_TIMEOUT_MS, 15_000);

  let brevo: BrevoConfig | undefined;
  const shouldConfigureBrevo =
    requireBrevo ||
    (options.requireBrevo === undefined && Boolean(brevoApiKey || brevoSenderEmail));
  if (shouldConfigureBrevo) {
    if (!brevoApiKey) {
      throw new Error('BREVO_API_KEY is required (see docs/EMAIL_SETUP.md)');
    }
    if (!brevoSenderEmail || !EMAIL_RE.test(brevoSenderEmail)) {
      throw new Error('BREVO_SENDER_EMAIL must be a valid verified sender email in Brevo');
    }
    if (!/^https?:\/\//i.test(brevoApiUrl)) {
      throw new Error('BREVO_API_URL must be an http(s) URL');
    }
    brevo = {
      apiKey: brevoApiKey,
      senderEmail: brevoSenderEmail,
      senderName: brevoSenderName,
      apiUrl: brevoApiUrl,
      timeoutMs: brevoTimeoutMs,
    };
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
    brevo,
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
