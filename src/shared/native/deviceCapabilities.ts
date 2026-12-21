import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export type PickedDeviceImage = {
  uri: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
};

export type DevicePosition = {
  lat: number;
  lng: number;
  accuracy?: number;
};

type NativeDeviceModule = {
  pickPlaceImages?: (maxCount: number) => Promise<PickedDeviceImage[]>;
  getCurrentPosition?: () => Promise<DevicePosition>;
};

const getNative = (): NativeDeviceModule | undefined =>
  NativeModules?.DeviceMediaLocation as NativeDeviceModule | undefined;

export function hasNativeLocationSupport(): boolean {
  return typeof getNative()?.getCurrentPosition === 'function';
}

export async function pickPlaceImagesFromDevice(maxCount = 5): Promise<PickedDeviceImage[]> {
  const mod = getNative();
  if (!mod?.pickPlaceImages) {
    throw new Error('Thiết bị chưa hỗ trợ chọn ảnh trực tiếp. Hãy cập nhật bản cài đặt ứng dụng.');
  }
  const items = await mod.pickPlaceImages(maxCount);
  return Array.isArray(items) ? items : [];
}

// Location is the only runtime permission the app uses today. Picking photos/documents goes through
// the system picker, which needs none, and push notifications are not implemented yet.
const LOCATION_PERMISSIONS = [
  PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
];

/** Called once when the app opens. Refusing never blocks the app, so this never rejects. */
export async function requestAppPermissions(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    if (await hasLocationPermission()) {
      return;
    }
    await PermissionsAndroid.requestMultiple(LOCATION_PERMISSIONS);
  } catch {
    /* the feature that needs the permission asks again when the user taps it */
  }
}

/** Approximate location is enough: asking again for the precise one would nag the user. */
async function hasLocationPermission(): Promise<boolean> {
  const granted = await Promise.all(LOCATION_PERMISSIONS.map(p => PermissionsAndroid.check(p)));
  return granted.some(Boolean);
}

async function ensureLocationPermission(prompt: boolean): Promise<void> {
  if (Platform.OS !== 'android' || (await hasLocationPermission())) {
    return;
  }
  if (prompt) {
    const results = Object.values(await PermissionsAndroid.requestMultiple(LOCATION_PERMISSIONS));
    if (results.includes(PermissionsAndroid.RESULTS.GRANTED)) {
      return;
    }
    if (results.includes(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) {
      throw new Error(
        'Quyền vị trí đang bị tắt. Hãy mở Cài đặt > Ứng dụng > StudySpace > Quyền để bật lại.',
      );
    }
  }
  throw new Error('Bạn cần cấp quyền truy cập vị trí để tự động lấy địa chỉ hiện tại.');
}

/** `prompt: false` is for background refreshes: it fails quietly instead of showing a dialog. */
export async function getCurrentDevicePosition({ prompt = true } = {}): Promise<DevicePosition> {
  await ensureLocationPermission(prompt);
  const mod = getNative();
  if (!mod?.getCurrentPosition) {
    throw new Error('Thiết bị chưa hỗ trợ lấy vị trí hiện tại. Hãy cập nhật bản cài đặt ứng dụng.');
  }
  return mod.getCurrentPosition();
}
