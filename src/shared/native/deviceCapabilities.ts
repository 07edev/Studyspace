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

export async function getCurrentDevicePosition(): Promise<DevicePosition> {
  if (Platform.OS === 'android') {
    const granted = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
    ]);
    const ok =
      granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED ||
      granted[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED;
    if (!ok) {
      throw new Error('Bạn cần cấp quyền truy cập vị trí để tự động lấy địa chỉ hiện tại.');
    }
  }
  const mod = getNative();
  if (!mod?.getCurrentPosition) {
    throw new Error('Thiết bị chưa hỗ trợ lấy vị trí hiện tại. Hãy cập nhật bản cài đặt ứng dụng.');
  }
  return mod.getCurrentPosition();
}
