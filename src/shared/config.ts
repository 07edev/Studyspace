import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

// Development: derive host from Metro's SourceCode TurboModule (`getConstants().scriptURL` on RN 0.85+)
// so physical USB devices (`adb reverse tcp:8081` + `tcp:3000` -> `localhost`) and LAN Wi-Fi devices
// reach the local backend automatically, falling back to 10.0.2.2 on emulators.
function resolveDevHost(): string {
  const turboSourceCode = TurboModuleRegistry?.get?.('SourceCode') as
    | { getConstants?: () => { scriptURL?: string } }
    | null
    | undefined;
  const legacySourceCode = NativeModules?.SourceCode as
    | { scriptURL?: string; getConstants?: () => { scriptURL?: string } }
    | undefined;
  const scriptURL =
    turboSourceCode?.getConstants?.()?.scriptURL ??
    legacySourceCode?.getConstants?.()?.scriptURL ??
    legacySourceCode?.scriptURL;
  if (typeof scriptURL === 'string') {
    const match = scriptURL.match(/^https?:\/\/([^:/]+)/i);
    if (match?.[1]) {
      // On Android, map `localhost` -> IPv4 `127.0.0.1` to avoid OkHttp IPv6 [::1] fallback when using adb reverse.
      const host = match[1].toLowerCase() === 'localhost' && Platform.OS === 'android'
        ? '127.0.0.1'
        : match[1];
      return host;
    }
  }
  return Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
}

const DEV_API = `http://${resolveDevHost()}:3000/api/v1`;
const PROD_API = 'https://api.studyspace.example/api/v1';

export const API_BASE_URL = __DEV__ ? DEV_API : PROD_API;

/**
 * Turns a path the backend returned ("/api/v1/files/local/...", used by the development file storage)
 * into a full address on the same host as the API. Full addresses (S3 links) are returned unchanged.
 */
export const resolveApiUrl = (url: string) =>
  // No `new URL(...).origin`: React Native's URL does not implement it.
  url.startsWith('/') ? `${/^https?:\/\/[^/]+/.exec(API_BASE_URL)?.[0] ?? ''}${url}` : url;

// Google OAuth *Web* client id (public, not a secret). The backend lists the same id in
// GOOGLE_CLIENT_IDS. See docs/GOOGLE_SIGNIN_SETUP.md.
export const GOOGLE_WEB_CLIENT_ID =
  '596700134846-9jtprv8pko2jp4geps79qgdk2tb26rdi.apps.googleusercontent.com';
