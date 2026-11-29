import { NativeModules, Platform } from 'react-native';

// Development: derive host from Metro's scriptURL so both physical USB devices
// (using `adb reverse tcp:8081 tcp:8081` + `adb reverse tcp:3000 tcp:3000` -> `localhost`)
// and LAN Wi-Fi devices reach the local backend automatically, falling back to 10.0.2.2 on emulators.
function resolveDevHost(): string {
  const scriptURL: unknown = NativeModules?.SourceCode?.scriptURL;
  if (typeof scriptURL === 'string') {
    const match = scriptURL.match(/^https?:\/\/([^:/]+)/i);
    if (match?.[1]) {
      return match[1];
    }
  }
  return Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
}

const DEV_API = `http://${resolveDevHost()}:3000/api/v1`;
const PROD_API = 'https://api.studyspace.example/api/v1';

export const API_BASE_URL = __DEV__ ? DEV_API : PROD_API;

// Google OAuth *Web* client id (public, not a secret). The backend lists the same id in
// GOOGLE_CLIENT_IDS. See docs/GOOGLE_SIGNIN_SETUP.md.
export const GOOGLE_WEB_CLIENT_ID =
  '596700134846-9jtprv8pko2jp4geps79qgdk2tb26rdi.apps.googleusercontent.com';
