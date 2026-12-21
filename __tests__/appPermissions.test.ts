import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import {
  getCurrentDevicePosition,
  requestAppPermissions,
} from '../src/shared/native/deviceCapabilities';

const { ACCESS_FINE_LOCATION: FINE, ACCESS_COARSE_LOCATION: COARSE } = PermissionsAndroid.PERMISSIONS;
const { GRANTED, DENIED, NEVER_ASK_AGAIN } = PermissionsAndroid.RESULTS;
const position = { lat: 21, lng: 105 };

let granted: string[];
let request: jest.SpyInstance;

beforeEach(() => {
  granted = [];
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(PermissionsAndroid, 'check').mockImplementation(async p => granted.includes(p));
  request = jest.spyOn(PermissionsAndroid, 'requestMultiple');
  (NativeModules as Record<string, unknown>).DeviceMediaLocation = {
    getCurrentPosition: jest.fn(async () => position),
  };
});
afterEach(() => {
  jest.restoreAllMocks();
  delete (NativeModules as Record<string, unknown>).DeviceMediaLocation;
});

test('asks for the missing permissions when the app opens', async () => {
  request.mockResolvedValue({ [FINE]: GRANTED, [COARSE]: GRANTED });
  await requestAppPermissions();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith([FINE, COARSE]);
});

test('does not ask again when only approximate location was allowed', async () => {
  granted = [COARSE];
  await requestAppPermissions();
  await expect(getCurrentDevicePosition()).resolves.toEqual(position);
  expect(request).not.toHaveBeenCalled();
});

test('opening the app never fails because of permissions', async () => {
  request.mockRejectedValue(new Error('no activity'));
  await expect(requestAppPermissions()).resolves.toBeUndefined();
});

test('background refresh never shows a dialog after a refusal', async () => {
  await expect(getCurrentDevicePosition({ prompt: false })).rejects.toThrow('cấp quyền');
  expect(request).not.toHaveBeenCalled();
});

test('a tap asks again, and points to Settings once Android stops asking', async () => {
  request.mockResolvedValueOnce({ [FINE]: DENIED, [COARSE]: DENIED });
  await expect(getCurrentDevicePosition()).rejects.toThrow('cấp quyền');
  request.mockResolvedValueOnce({ [FINE]: NEVER_ASK_AGAIN, [COARSE]: NEVER_ASK_AGAIN });
  await expect(getCurrentDevicePosition()).rejects.toThrow('Cài đặt');
});
