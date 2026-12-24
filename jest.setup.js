jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-screens', () =>
  jest.requireActual('react-native-screens/mock'),
);
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => []),
  types: {
    images: 'image/*',
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    plainText: 'text/plain',
    video: 'video/*',
  },
  errorCodes: {OPERATION_CANCELED: 'OPERATION_CANCELED'},
  isErrorWithCode: error =>
    typeof error === 'object' && error !== null && 'code' in error,
}));
// Native secure storage does not exist under Jest; an in-memory stand-in keeps the same API.
jest.mock('react-native-keychain', () => {
  const store = new Map();
  return {
    ACCESSIBLE: {AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly'},
    setGenericPassword: jest.fn(async (username, password, options = {}) => {
      store.set(options.service ?? 'default', {username, password});
      return {service: options.service, storage: 'mock'};
    }),
    getGenericPassword: jest.fn(async (options = {}) => {
      const found = store.get(options.service ?? 'default');
      return found ? {...found, service: options.service, storage: 'mock'} : false;
    }),
    resetGenericPassword: jest.fn(async (options = {}) => store.delete(options.service ?? 'default')),
  };
});
/* eslint-env jest */


// Google's native sign-in sheet does not exist under Jest; tests drive these jest.fn()s.
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signOut: jest.fn(async () => null),
    signIn: jest.fn(),
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    SIGN_IN_REQUIRED: 'SIGN_IN_REQUIRED',
  },
}));

// WebView does not have a native browser engine under Jest; expose a View stand-in preserving onMessage.
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const MockWebView = React.forwardRef((props, ref) =>
    React.createElement(View, { ...props, ref, testID: props.testID ?? 'leaflet-webview' }),
  );
  return { __esModule: true, WebView: MockWebView, default: MockWebView };
});

jest.mock('react-native-video', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: props => React.createElement(View, props),
    ResizeMode: { CONTAIN: 'contain', COVER: 'cover', STRETCH: 'stretch' },
  };
});

// Test chạy theo ngày thật; ép tắt giao diện sự kiện để các test giữ giao diện gốc.
// __tests__/noelTheme.test.tsx tự mock lại để kiểm tra chế độ tự động.
jest.mock('./src/shared/theme/noel/noelConfig', () => ({
  ...jest.requireActual('./src/shared/theme/noel/noelConfig'),
  SEASON_MODE: 'force-off',
  NOEL_MODE: 'force-off',
}));
