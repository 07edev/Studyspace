import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CheckCircle2, ImagePlus, LocateFixed, Lock, X } from 'lucide-react-native';
import { useModal } from '../../navigation/ModalCoordinator';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import type { Page } from '../../shared/contracts/api';
import type {
  DuplicateResult,
  GeoPoint,
  Place,
  PlaceCategory,
  QuietLevel,
  StudySuitability,
  Suggestion,
  SuggestionChange,
  SuggestionCreate,
  TaxonomyItem,
} from '../../shared/contracts/places';
import {
  getCurrentDevicePosition,
  pickPlaceImagesFromDevice,
} from '../../shared/native/deviceCapabilities';
import { queryKeys, useApiQuery, usePagedQuery, useQueryClient, withQuery } from '../../shared/query';
import { colors, radii } from '../../shared/theme/tokens';
import {
  AppText,
  Button,
  Card,
  Chip,
  ErrorState,
  FormError,
  LoadingState,
  ModalTopBar,
  PagedList,
  SelectableRow,
  SelectField,
  TextField,
  useToast,
} from '../../shared/ui';
import { useDirtyGuard, useSubmit } from '../auth/formHooks';
import {
  formatAddress,
  PLACE_CATEGORY_LABEL,
  QUIET_LEVEL_LABEL,
  STUDY_SUITABILITY_LABEL,
  SUGGESTABLE_FIELDS,
  SUGGESTION_STATUS_LABEL,
  SUGGESTION_TYPE_LABEL,
} from '../places/placeLabels';
import { placesApi } from '../places/placesApi';
import { resolveMediaUrl } from '../places/placeVisuals';

const CATEGORY_OPTIONS: { value: PlaceCategory; label: string }[] = [
  { value: 'CAFE', label: PLACE_CATEGORY_LABEL.CAFE },
  { value: 'LIBRARY', label: PLACE_CATEGORY_LABEL.LIBRARY },
  { value: 'COWORKING', label: PLACE_CATEGORY_LABEL.COWORKING },
  { value: 'STUDY_ROOM', label: PLACE_CATEGORY_LABEL.STUDY_ROOM },
  { value: 'OTHER', label: PLACE_CATEGORY_LABEL.OTHER },
];

const QUIET_OPTIONS: { value: QuietLevel; label: string }[] = [
  { value: 'VERY_QUIET', label: QUIET_LEVEL_LABEL.VERY_QUIET },
  { value: 'QUIET', label: QUIET_LEVEL_LABEL.QUIET },
  { value: 'MODERATE', label: QUIET_LEVEL_LABEL.MODERATE },
  { value: 'NOISY', label: QUIET_LEVEL_LABEL.NOISY },
  { value: 'UNKNOWN', label: QUIET_LEVEL_LABEL.UNKNOWN },
];

const SUITABILITY_OPTIONS: { value: StudySuitability; label: string }[] = [
  { value: 'SOLO', label: STUDY_SUITABILITY_LABEL.SOLO },
  { value: 'GROUP', label: STUDY_SUITABILITY_LABEL.GROUP },
  { value: 'BOTH', label: STUDY_SUITABILITY_LABEL.BOTH },
  { value: 'UNKNOWN', label: STUDY_SUITABILITY_LABEL.UNKNOWN },
];

type UploadedSpacePhoto = {
  fileId: string;
  url: string;
  localUri?: string;
  name?: string;
};

const MAX_SUGGESTION_IMAGES = 10;

// U20 (De xuat dia diem moi: Tinh -> Phuong/Xa -> Dia chi suy toa do ngam, hoac Lay vi tri hien tai, tai anh khong gian) + U22 + U25
export function CreateSuggestionModal() {
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const { open, setDirty } = useModal();
  const toast = useToast();
  const submit = useSubmit();
  const dupSubmit = useSubmit();
  const api = useMemo(() => placesApi(manager), [manager]);
  const idemKeyRef = useRef(`suggest-create-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const geocodeSeqRef = useRef(0);

  const [step, setStep] = useState<'form' | 'duplicates' | 'confirm'>('form');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<PlaceCategory>('CAFE');
  const [provinceCode, setProvinceCode] = useState('');
  const [wardCode, setWardCode] = useState('');
  const [line1, setLine1] = useState('');
  // Coordinates are resolved silently in the background (either via address geocode or GPS) and NEVER shown to the user.
  const [hiddenCoords, setHiddenCoords] = useState<GeoPoint>();
  const [geocodedKey, setGeocodedKey] = useState('');
  const [geoDisplayText, setGeoDisplayText] = useState<string>();
  const [geoStatus, setGeoStatus] = useState<'idle' | 'resolving' | 'resolved_address' | 'resolved_gps'>('idle');
  const [gpsLoading, setGpsLoading] = useState(false);

  const [photos, setPhotos] = useState<UploadedSpacePhoto[]>([]);
  const [coverFileId, setCoverFileId] = useState<string>();
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [photoError, setPhotoError] = useState<string>();

  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState('');
  const [quietLevel, setQuietLevel] = useState<QuietLevel>('QUIET');
  const [studySuitability, setStudySuitability] = useState<StudySuitability>('BOTH');
  const [dupResult, setDupResult] = useState<DuplicateResult>();
  const [localError, setLocalError] = useState<string>();

  const provincesQuery = useApiQuery<Page<TaxonomyItem>>(
    queryKeys.taxonomy.provinces(),
    withQuery('/locations/provinces', { limit: 100 }),
    { authenticated: false },
  );
  const wardsQuery = useApiQuery<Page<TaxonomyItem>>(
    queryKeys.taxonomy.wards(provinceCode),
    withQuery('/locations/wards', { provinceCode, limit: 500 }),
    { authenticated: false, enabled: provinceCode !== '' },
  );

  const isDirty =
    name.trim() !== '' ||
    provinceCode !== '' ||
    wardCode !== '' ||
    line1.trim() !== '' ||
    photos.length > 0 ||
    description.trim() !== '';
  useDirtyGuard(isDirty);

  const provinceOptions = useMemo(
    () => (provincesQuery.data?.items ?? []).map(i => ({ value: i.code, label: i.name })),
    [provincesQuery.data?.items],
  );
  const wardOptions = useMemo(
    () => (wardsQuery.data?.items ?? []).map(i => ({ value: i.code, label: i.name })),
    [wardsQuery.data?.items],
  );

  const selectedProvinceName = provinceOptions.find(p => p.value === provinceCode)?.label;
  const selectedWardName = wardOptions.find(w => w.value === wardCode)?.label;
  const composedAddressText = [line1.trim(), selectedWardName, selectedProvinceName]
    .filter(Boolean)
    .join(', ');
  const currentAddressKey = `${provinceCode}|${wardCode}|${line1.trim()}`;

  // Silently geocode address -> coordinates whenever province + ward + street are filled.
  useEffect(() => {
    const trimmedLine = line1.trim();
    const wardReady = wardCode !== '' || (wardsQuery.isSuccess && wardOptions.length === 0);
    if (!provinceCode || !wardReady || trimmedLine.length < 3) {
      return;
    }
    if (hiddenCoords && geocodedKey === currentAddressKey) {
      return;
    }
    const seq = ++geocodeSeqRef.current;
    const timer = setTimeout(() => {
      setGeoStatus('resolving');
      api
        .geocodeAddress({
          line1: trimmedLine,
          provinceCode,
          ...(wardCode ? { wardCode } : {}),
        })
        .then(res => {
          if (geocodeSeqRef.current !== seq) {
            return;
          }
          setHiddenCoords(res.location);
          setGeocodedKey(currentAddressKey);
          setGeoDisplayText(res.displayText);
          setGeoStatus('resolved_address');
        })
        .catch(() => {
          if (geocodeSeqRef.current === seq) {
            setGeoStatus('idle');
          }
        });
    }, 650);

    return () => clearTimeout(timer);
  }, [
    api,
    currentAddressKey,
    geocodedKey,
    hiddenCoords,
    line1,
    provinceCode,
    wardCode,
    wardOptions.length,
    wardsQuery.isSuccess,
  ]);

  const useCurrentLocation = async () => {
    if (gpsLoading) {
      return;
    }
    setLocalError(undefined);
    setGpsLoading(true);
    setGeoStatus('resolving');
    const seq = ++geocodeSeqRef.current;
    try {
      const pos = await getCurrentDevicePosition();
      const res = await api.reverseGeocode({ lat: pos.lat, lng: pos.lng });
      if (geocodeSeqRef.current !== seq) {
        return;
      }
      const nextProvince = res.provinceCode ?? '';
      const nextWard = res.wardCode ?? '';
      const nextLine = (res.line1 ?? '').trim();
      setProvinceCode(nextProvince);
      setWardCode(nextWard);
      setLine1(nextLine);
      setHiddenCoords(res.location);
      setGeocodedKey(`${nextProvince}|${nextWard}|${nextLine}`);
      setGeoDisplayText(res.displayText);
      setGeoStatus('resolved_gps');
      toast('Đã tự động xác định địa chỉ từ vị trí hiện tại.');
    } catch (err) {
      setGeoStatus('idle');
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Không thể lấy vị trí hiện tại. Bạn có thể chọn Tỉnh, Phường/Xã và nhập địa chỉ thủ công.',
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const pickAndUploadPhotos = async () => {
    if (uploadingPhotos) {
      return;
    }
    const remaining = MAX_SUGGESTION_IMAGES - photos.length;
    if (remaining <= 0) {
      setPhotoError(`Tối đa ${MAX_SUGGESTION_IMAGES} ảnh không gian.`);
      return;
    }
    setPhotoError(undefined);
    try {
      const picked = await pickPlaceImagesFromDevice(remaining);
      if (picked.length === 0) {
        return;
      }
      setUploadingPhotos(true);
      const uploaded: UploadedSpacePhoto[] = [];
      const errors: string[] = [];
      for (const item of picked) {
        try {
          const res = await api.uploadPlaceImage({
            uri: item.uri,
            name: item.name,
            mimeType: item.mimeType || 'image/jpeg',
          });
          uploaded.push({
            fileId: res.fileId,
            url: res.url,
            localUri: item.uri,
            name: item.name,
          });
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Không thể tải ảnh ${item.name}.`);
        }
      }
      if (uploaded.length > 0) {
        setPhotos(prev => {
          const next = [...prev, ...uploaded];
          if (!coverFileId && next[0]) {
            setCoverFileId(next[0].fileId);
          }
          return next;
        });
        toast(`Đã tải lên ${uploaded.length} ảnh không gian.`);
      }
      if (errors.length > 0) {
        setPhotoError(errors.join(' '));
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Không thể chọn ảnh từ thiết bị.');
    } finally {
      setUploadingPhotos(false);
    }
  };

  const removePhoto = (fileId: string) => {
    setPhotos(prev => {
      const next = prev.filter(p => p.fileId !== fileId);
      if (coverFileId === fileId) {
        setCoverFileId(next[0]?.fileId);
      }
      return next;
    });
  };

  const validateAndCheckDuplicates = async () => {
    if (name.trim().length < 2) {
      setLocalError('Tên địa điểm cần tối thiểu 2 ký tự.');
      return;
    }
    if (!provinceCode) {
      setLocalError('Vui lòng chọn Tỉnh / Thành phố.');
      return;
    }
    if (wardOptions.length > 0 && !wardCode) {
      setLocalError('Vui lòng chọn Phường / Xã.');
      return;
    }
    if (line1.trim().length < 3) {
      setLocalError('Địa chỉ chi tiết cần tối thiểu 3 ký tự.');
      return;
    }
    if (uploadingPhotos) {
      setLocalError('Vui lòng chờ tải ảnh không gian hoàn tất.');
      return;
    }
    setLocalError(undefined);

    const result = await dupSubmit.run(async () => {
      let resolvedCoords = hiddenCoords;
      let resolvedText = composedAddressText || geoDisplayText;
      if (!resolvedCoords || geocodedKey !== currentAddressKey) {
        setGeoStatus('resolving');
        const geo = await api.geocodeAddress({
          line1: line1.trim(),
          provinceCode,
          ...(wardCode ? { wardCode } : {}),
        });
        resolvedCoords = geo.location;
        resolvedText = composedAddressText || geo.displayText;
        setHiddenCoords(geo.location);
        setGeocodedKey(currentAddressKey);
        setGeoDisplayText(geo.displayText);
        setGeoStatus('resolved_address');
      }

      return api.checkSuggestionDuplicate({
        name: name.trim(),
        location: resolvedCoords,
        address: {
          line1: line1.trim(),
          provinceCode,
          ...(wardCode ? { wardCode } : {}),
          countryCode: 'VN',
          ...(resolvedText ? { displayText: resolvedText } : {}),
        },
      });
    });

    if (result) {
      setDupResult(result);
      if (result.possibleDuplicates.length > 0) {
        setStep('duplicates');
      } else {
        setStep('confirm');
      }
    }
  };

  const confirmSubmit = async () => {
    if (!hiddenCoords) {
      setLocalError('Chưa xác định được vị trí địa chỉ. Vui lòng quay lại kiểm tra địa chỉ.');
      setStep('form');
      return;
    }
    const finalDisplayText = composedAddressText || geoDisplayText;
    const imageFileIds = photos.map(p => p.fileId);
    const chosenCover = coverFileId && imageFileIds.includes(coverFileId) ? coverFileId : imageFileIds[0];

    const payload: SuggestionCreate = {
      type: 'CREATE',
      proposedPlace: {
        name: name.trim(),
        category,
        address: {
          line1: line1.trim(),
          provinceCode,
          ...(wardCode ? { wardCode } : {}),
          countryCode: 'VN',
          ...(finalDisplayText ? { displayText: finalDisplayText } : {}),
        },
        location: hiddenCoords,
        ...(imageFileIds.length > 0 ? { imageFileIds } : {}),
        ...(chosenCover ? { coverFileId: chosenCover } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        quietLevel,
        studySuitability,
        origin: 'USER_SUGGESTION',
      },
    };
    const created = await submit.run(() => api.createSuggestion(payload, idemKeyRef.current));
    if (created) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.suggestions.all });
      setDirty(false);
      toast('Đã gửi đề xuất địa điểm mới. Cảm ơn đóng góp của bạn!');
      open({ name: 'feature', feature: 'suggestions' });
    }
  };

  // U22 - Canh bao dia diem co the trung lap
  if (step === 'duplicates' && dupResult) {
    return (
      <View style={styles.section}>
        <AppText variant="heading">Phát hiện địa điểm gần giống</AppText>
        <AppText muted>
          Kiểm tra xem địa điểm bạn muốn thêm đã có sẵn trên StudySpace chưa trước khi gửi đề xuất mới.
        </AppText>
        {dupResult.possibleDuplicates.map(item => (
          <Card key={item.placeId} style={styles.dupCard}>
            <AppText variant="label">{item.name}</AppText>
            {item.addressText ? <AppText variant="caption" muted>{item.addressText}</AppText> : null}
            <AppText variant="caption" muted>
              Cách {Math.round(item.distanceMeters)} m · Tương đồng {Math.round(item.similarityScore * 100)}%
            </AppText>
            <Button
              variant="secondary"
              title="Mở địa điểm này"
              onPress={() => {
                setDirty(false);
                open({ name: 'place-detail', placeId: item.placeId });
              }}
            />
          </Card>
        ))}
        <Button title="Không trùng, tiếp tục xác nhận" onPress={() => setStep('confirm')} />
        <Button variant="ghost" title="Quay lại chỉnh sửa" onPress={() => setStep('form')} />
      </View>
    );
  }

  // U25 - Xac nhan gui de xuat (khong hien thi toa do tho cho nguoi dung)
  if (step === 'confirm') {
    return (
      <View style={styles.section}>
        <AppText variant="heading">Xác nhận gửi đề xuất mới</AppText>
        <Card style={styles.infoCard}>
          <AppText variant="label">{name.trim()}</AppText>
          <AppText variant="caption" muted>{PLACE_CATEGORY_LABEL[category]}</AppText>
          <AppText>{composedAddressText || geoDisplayText || line1.trim()}</AppText>
          <AppText variant="caption" muted>
            {QUIET_LEVEL_LABEL[quietLevel]} · {STUDY_SUITABILITY_LABEL[studySuitability]}
          </AppText>
          {description.trim() ? <AppText muted>{description.trim()}</AppText> : null}
          {photos.length > 0 && (
            <View style={styles.photoConfirmWrap}>
              <AppText variant="caption" muted>Ảnh không gian ({photos.length})</AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
                {photos.map((photo, idx) => {
                  const uri = resolveMediaUrl(photo.url) ?? photo.localUri;
                  return uri ? (
                    <Image
                      key={photo.fileId}
                      source={{ uri }}
                      style={styles.confirmThumb}
                      resizeMode="cover"
                      accessibilityLabel={`Ảnh không gian ${idx + 1}`}
                      accessibilityIgnoresInvertColors
                    />
                  ) : null;
                })}
              </ScrollView>
            </View>
          )}
        </Card>
        <FormError>{submit.message}</FormError>
        <Button title="Xác nhận gửi đề xuất" loading={submit.pending} onPress={confirmSubmit} />
        <Button variant="ghost" title="Quay lại chỉnh sửa" onPress={() => setStep('form')} />
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <TextField
        label="Tên địa điểm *"
        value={name}
        onChangeText={setName}
        placeholder="vd: The Study Corner Q3"
        error={localError && name.trim().length < 2 ? localError : submit.fields['proposedPlace.name']}
      />
      <SelectField
        label="Danh mục *"
        value={category}
        options={CATEGORY_OPTIONS}
        onChange={setCategory}
      />

      {/* Dia chi & tu dong dinh vi ngam (khong hien toa do tho cho nguoi dung) */}
      <Card style={styles.addressCard}>
        <View style={styles.rowBetween}>
          <AppText variant="label">Địa chỉ địa điểm *</AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lấy vị trí hiện tại"
            disabled={gpsLoading}
            style={[styles.gpsButton, gpsLoading && styles.disabledBtn]}
            onPress={useCurrentLocation}
          >
            <LocateFixed size={15} color={colors.primary} />
            <AppText variant="caption" style={styles.gpsButtonText}>
              {gpsLoading ? 'Đang lấy vị trí...' : 'Lấy vị trí hiện tại'}
            </AppText>
          </Pressable>
        </View>

        <SelectField
          label="Tỉnh / Thành phố *"
          value={provinceCode || undefined}
          options={provinceOptions}
          placeholder={provincesQuery.isPending ? 'Đang tải danh sách tỉnh...' : 'Chọn Tỉnh / Thành phố'}
          searchPlaceholder="Tìm tỉnh / thành phố..."
          error={localError && !provinceCode ? localError : submit.fields['proposedPlace.address.provinceCode']}
          onChange={next => {
            setProvinceCode(next);
            setWardCode('');
            setHiddenCoords(undefined);
            setGeocodedKey('');
            setGeoDisplayText(undefined);
            setGeoStatus('idle');
          }}
        />

        <SelectField
          label="Phường / Xã *"
          value={wardCode || undefined}
          options={wardOptions}
          disabled={!provinceCode || wardsQuery.isPending}
          placeholder={
            !provinceCode
              ? 'Chọn Tỉnh / Thành phố trước'
              : wardsQuery.isPending
                ? 'Đang tải danh sách phường/xã...'
                : wardOptions.length > 0
                  ? 'Chọn Phường / Xã'
                  : 'Không có danh sách phường/xã'
          }
          searchPlaceholder="Tìm phường / xã..."
          error={localError && provinceCode && wardOptions.length > 0 && !wardCode ? localError : undefined}
          onChange={next => {
            setWardCode(next);
            setHiddenCoords(undefined);
            setGeocodedKey('');
            setGeoStatus('idle');
          }}
        />

        <TextField
          label="Địa chỉ chi tiết *"
          value={line1}
          onChangeText={val => {
            setLine1(val);
            setHiddenCoords(undefined);
            setGeocodedKey('');
            setGeoStatus('idle');
          }}
          placeholder="Số nhà, ngõ, tên đường..."
          hint="Vị trí trên bản đồ được hệ thống xác định tự động từ địa chỉ bạn nhập."
          error={localError && line1.trim().length < 3 ? localError : submit.fields['proposedPlace.address.line1']}
        />

        {geoStatus === 'resolving' && (
          <AppText variant="caption" muted>
            Đang tự động xác định vị trí địa chỉ...
          </AppText>
        )}
        {(geoStatus === 'resolved_address' || geoStatus === 'resolved_gps') && (
          <View style={styles.geoOkRow}>
            <CheckCircle2 size={14} color={colors.primary} />
            <AppText variant="caption" style={styles.geoOkText}>
              {geoStatus === 'resolved_gps'
                ? 'Đã tự động điền địa chỉ chính xác từ vị trí hiện tại.'
                : 'Đã tự động xác định vị trí cho địa chỉ này.'}
            </AppText>
          </View>
        )}
      </Card>

      {/* Tai anh khong gian */}
      <Card style={styles.infoCard}>
        <View style={styles.rowBetween}>
          <View style={styles.grow}>
            <AppText variant="label">Ảnh không gian ({photos.length}/{MAX_SUGGESTION_IMAGES})</AppText>
            <AppText variant="caption" muted>
              Tải ảnh thực tế của quán / phòng học để quản trị viên duyệt và hiển thị cho mọi người.
            </AppText>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tải ảnh không gian lên"
          disabled={uploadingPhotos || photos.length >= MAX_SUGGESTION_IMAGES}
          style={[
            styles.uploadBtn,
            (uploadingPhotos || photos.length >= MAX_SUGGESTION_IMAGES) && styles.disabledBtn,
          ]}
          onPress={pickAndUploadPhotos}
        >
          <ImagePlus size={18} color={colors.primary} />
          <AppText variant="label" style={styles.gpsButtonText}>
            {uploadingPhotos ? 'Đang tải ảnh lên...' : '+ Chọn ảnh không gian từ máy'}
          </AppText>
        </Pressable>

        {photoError ? (
          <AppText accessibilityLiveRegion="polite" variant="caption" style={styles.error}>
            {photoError}
          </AppText>
        ) : null}

        {photos.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
            {photos.map((photo, idx) => {
              const isCover = (coverFileId ?? photos[0]?.fileId) === photo.fileId;
              const uri = resolveMediaUrl(photo.url) ?? photo.localUri;
              return (
                <View key={photo.fileId} style={styles.photoItem}>
                  {uri ? (
                    <Image
                      source={{ uri }}
                      style={styles.photoThumb}
                      resizeMode="cover"
                      accessibilityLabel={`Ảnh đã tải ${idx + 1}`}
                      accessibilityIgnoresInvertColors
                    />
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Xóa ảnh ${idx + 1}`}
                    style={styles.removePhotoBtn}
                    onPress={() => removePhoto(photo.fileId)}
                  >
                    <X size={13} color="#FFFFFF" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isCover ? 'Ảnh bìa hiện tại' : `Đặt ảnh ${idx + 1} làm ảnh bìa`}
                    style={[styles.coverTag, isCover && styles.coverTagActive]}
                    onPress={() => setCoverFileId(photo.fileId)}
                  >
                    <AppText variant="caption" style={isCover ? styles.coverTagActiveText : styles.coverTagText}>
                      {isCover ? 'Ảnh bìa' : 'Đặt bìa'}
                    </AppText>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        )}
      </Card>

      <SelectField label="Độ yên tĩnh" value={quietLevel} options={QUIET_OPTIONS} onChange={setQuietLevel} />
      <SelectField label="Phù hợp học tập" value={studySuitability} options={SUITABILITY_OPTIONS} onChange={setStudySuitability} />

      <TextField
        label="Số điện thoại (tùy chọn)"
        value={phone}
        onChangeText={setPhone}
        placeholder="+84901234567"
      />
      <TextField
        label="Mô tả ngắn"
        value={description}
        onChangeText={setDescription}
        multiline
        textAlignVertical="top"
        style={styles.textarea}
        placeholder="Điểm nổi bật về Wi-Fi, ổ cắm, bàn ghế…"
      />

      <FormError>{localError ?? dupSubmit.message}</FormError>

      <Button
        title="Tiếp tục"
        loading={dupSubmit.pending}
        disabled={uploadingPhotos || gpsLoading}
        onPress={validateAndCheckDuplicates}
      />
    </View>
  );
}

function currentFieldValue(place: Place, path: string): string {
  if (path === 'address.line1') {
    return place.address.line1;
  }
  const val = (place as unknown as Record<string, unknown>)[path];
  return val === undefined || val === null ? '' : String(val);
}

// Mục chọn từ danh sách thay vì gõ mã (backend vẫn nhận mã gốc như QUIET, BOTH).
const FIELD_OPTIONS: Record<string, { value: string; label: string }[]> = {
  quietLevel: QUIET_OPTIONS,
  studySuitability: SUITABILITY_OPTIONS,
};

const fieldLabel = (path: string) =>
  SUGGESTABLE_FIELDS.find(f => f.path === path || (path === 'address' && f.path === 'address.line1'))?.label ??
  'Thông tin khác';

/** Địa chỉ hiện có với số nhà/tên đường mới; bỏ displayText cũ vì nó không còn đúng. */
function addressWithLine1(place: Place, line1: string) {
  const next = { ...place.address, line1: line1.trim() };
  delete next.displayText;
  return next;
}

/** Giá trị để người dùng đọc: mã lựa chọn đổi thành chữ, trống thành "Chưa có". */
function displayFieldValue(path: string, value: unknown): string {
  if (value && typeof value === 'object' && 'line1' in value) {
    return formatAddress(value as Place['address']) || 'Chưa có';
  }
  const raw = value === undefined || value === null ? '' : String(value).trim();
  if (!raw) {
    return 'Chưa có';
  }
  return FIELD_OPTIONS[path]?.find(o => o.value === raw)?.label ?? raw;
}

// Lời gợi ý lý do theo từng mục, để người dùng biết nên viết gì.
const REASON_EXAMPLE: Record<string, string> = {
  name: 'Ví dụ: Quán đã đổi tên trên bảng hiệu',
  'address.line1': 'Ví dụ: Quán đã chuyển sang địa chỉ mới',
  phone: 'Ví dụ: Số cũ không gọi được, số mới ghi trên fanpage',
  website: 'Ví dụ: Quán có trang web mới',
  description: 'Ví dụ: Quán mới thêm khu học riêng, nhiều ổ cắm',
  quietLevel: 'Ví dụ: Buổi tối quán khá đông và ồn',
  studySuitability: 'Ví dụ: Quán có bàn lớn, hợp học nhóm',
};

// U23 (Goi y sua dia diem) + U24 (Chon truong khong bi khoa) + U25 (Xac nhan gui)
export function UpdateSuggestionModal({ place }: { place: Place }) {
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const { open, setDirty } = useModal();
  const toast = useToast();
  const submit = useSubmit();
  const api = useMemo(() => placesApi(manager), [manager]);
  const idemKeyRef = useRef(`suggest-update-${place.id}-${Date.now()}`);

  const lockedPaths = useMemo(
    () => new Set((place.fieldStates ?? []).filter(fs => fs.locked).map(fs => fs.path)),
    [place.fieldStates],
  );

  const [step, setStep] = useState<'pick' | 'edit' | 'confirm'>('pick');
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [localError, setLocalError] = useState<string>();

  const isDirty = selectedPaths.length > 0;
  useDirtyGuard(isDirty);

  const togglePath = (path: string) => {
    if (lockedPaths.has(path)) {
      return;
    }
    setSelectedPaths(prev => {
      if (prev.includes(path)) {
        return prev.filter(p => p !== path);
      }
      setValues(v => ({ ...v, [path]: v[path] ?? currentFieldValue(place, path) }));
      return [...prev, path];
    });
  };

  const buildChanges = (): SuggestionChange[] =>
    selectedPaths.map(path => ({
      fieldPath: path,
      oldValue: currentFieldValue(place, path),
      newValue: (values[path] ?? '').trim(),
      reason: (reasons[path] ?? '').trim(),
    }));

  const goConfirm = () => {
    for (const path of selectedPaths) {
      const label = fieldLabel(path);
      const next = (values[path] ?? '').trim();
      if (next.length === 0) {
        setLocalError(`Bạn chưa nhập thông tin mới cho mục "${label}".`);
        return;
      }
      if (next === currentFieldValue(place, path).trim()) {
        setLocalError(`Thông tin mới của mục "${label}" đang giống thông tin hiện tại.`);
        return;
      }
      if ((reasons[path] ?? '').trim().length < 10) {
        setLocalError(`Hãy cho biết vì sao cần sửa mục "${label}" (ít nhất 10 ký tự).`);
        return;
      }
    }
    setLocalError(undefined);
    setStep('confirm');
  };

  const onSubmit = async () => {
    // Không gửi oldValue: backend tự chụp giá trị cũ từ địa điểm và từ chối trường lạ
    // (forbidNonWhitelisted), nên gửi kèm sẽ bị 422 "Trường này không được hỗ trợ".
    const payload: SuggestionCreate = {
      type: 'UPDATE',
      placeId: place.id,
      changes: buildChanges().map(({ fieldPath, newValue, reason }) =>
        // Backend chỉ cho sửa cả `address` (không nhận "address.line1"): gửi địa chỉ hiện có với số nhà/đường mới.
        fieldPath === 'address.line1'
          ? { fieldPath: 'address', newValue: addressWithLine1(place, String(newValue)), reason }
          : { fieldPath, newValue, reason },
      ),
    };
    const created = await submit.run(() => api.createSuggestion(payload, idemKeyRef.current));
    if (created) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.suggestions.all });
      setDirty(false);
      toast('Đã gửi gợi ý chỉnh sửa thông tin địa điểm.');
      open({ name: 'feature', feature: 'suggestions' });
    }
  };

  // U24 - Chon truong muon sua
  if (step === 'pick') {
    return (
      <View style={styles.section}>
        <AppText variant="heading">Bạn muốn sửa thông tin nào?</AppText>
        <AppText muted>
          {place.name}
          {formatAddress(place.address) ? ` · ${formatAddress(place.address)}` : ''}
        </AppText>
        <AppText variant="caption" muted>Chọn một hoặc nhiều mục bên dưới.</AppText>
        {SUGGESTABLE_FIELDS.map(field => {
          const locked = lockedPaths.has(field.path) || lockedPaths.has(field.path.split('.')[0]);
          const active = selectedPaths.includes(field.path);
          return (
            <SelectableRow
              key={field.path}
              role="checkbox"
              label={field.label}
              description={
                locked
                  ? 'Mục này đã được quản trị viên xác nhận, không cần sửa'
                  : `Hiện tại: ${displayFieldValue(field.path, currentFieldValue(place, field.path))}`
              }
              selected={active}
              disabled={locked}
              trailing={locked ? <Lock size={18} color={colors.muted} /> : undefined}
              onPress={() => togglePath(field.path)}
            />
          );
        })}
        <Button
          title="Tiếp tục"
          disabled={selectedPaths.length === 0}
          onPress={() => setStep('edit')}
        />
      </View>
    );
  }

  // U25 - Xac nhan gui goi y
  if (step === 'confirm') {
    const changes = buildChanges();
    return (
      <View style={styles.section}>
        <AppText variant="heading">Xem lại trước khi gửi</AppText>
        <AppText muted>Quản trị viên sẽ kiểm tra và cập nhật nếu thông tin chính xác.</AppText>
        {changes.map(ch => (
          <ChangeSummary
            key={ch.fieldPath}
            path={ch.fieldPath}
            oldValue={ch.oldValue}
            newValue={ch.newValue}
            reason={ch.reason}
          />
        ))}
        {/* Bước này không có ô nhập, nên lỗi gắn với trường cụ thể cũng phải hiện ở đây. */}
        <FormError>{submit.error ? submit.message ?? submit.error.message : undefined}</FormError>
        <Button title="Gửi gợi ý" loading={submit.pending} onPress={onSubmit} />
        <Button variant="ghost" title="Quay lại sửa" onPress={() => setStep('edit')} />
      </View>
    );
  }

  // U23 - Nhap gia tri moi + ly do cho tung truong
  return (
    <View style={styles.section}>
      <AppText variant="heading">Nhập thông tin mới</AppText>
      {selectedPaths.map(path => {
        const meta = SUGGESTABLE_FIELDS.find(f => f.path === path);
        const options = FIELD_OPTIONS[path];
        const setValue = (val: string) => setValues(prev => ({ ...prev, [path]: val }));
        return (
          <Card key={path} style={styles.infoCard}>
            <AppText variant="label">{fieldLabel(path)}</AppText>
            <AppText variant="caption" muted>
              Hiện tại: {displayFieldValue(path, currentFieldValue(place, path))}
            </AppText>
            {options ? (
              <SelectField
                label="Chọn thông tin đúng"
                value={values[path] || undefined}
                options={options}
                onChange={setValue}
              />
            ) : (
              <TextField
                label="Thông tin đúng"
                value={values[path] ?? ''}
                onChangeText={setValue}
                placeholder={meta?.placeholder}
                keyboardType={path === 'phone' ? 'phone-pad' : path === 'website' ? 'url' : 'default'}
                autoCapitalize={path === 'website' ? 'none' : 'sentences'}
                multiline={path === 'description'}
                textAlignVertical={path === 'description' ? 'top' : undefined}
                style={path === 'description' ? styles.textarea : undefined}
              />
            )}
            <TextField
              label="Vì sao cần sửa?"
              value={reasons[path] ?? ''}
              onChangeText={val => setReasons(prev => ({ ...prev, [path]: val }))}
              placeholder={REASON_EXAMPLE[path] ?? 'Cho biết nguồn bạn thấy thông tin này'}
              hint="Ít nhất 10 ký tự."
              multiline
              textAlignVertical="top"
            />
          </Card>
        );
      })}
      <FormError>{localError}</FormError>
      <Button title="Xem lại trước khi gửi" onPress={goConfirm} />
      <Button variant="ghost" title="Chọn lại mục cần sửa" onPress={() => setStep('pick')} />
    </View>
  );
}

/** Một mục thay đổi: hiện tại → đề xuất, kèm lý do (dùng ở bước xem lại và chi tiết gợi ý). */
function ChangeSummary({
  path,
  oldValue,
  newValue,
  reason,
}: {
  path: string;
  oldValue: unknown;
  newValue: unknown;
  reason?: string;
}) {
  return (
    <Card style={styles.infoCard}>
      <AppText variant="label">{fieldLabel(path)}</AppText>
      <AppText variant="caption" muted>Hiện tại: {displayFieldValue(path, oldValue)}</AppText>
      <AppText>Đề xuất: {displayFieldValue(path, newValue)}</AppText>
      {reason ? <AppText variant="caption" muted>Lý do: {reason}</AppText> : null}
    </Card>
  );
}

// U26 - Danh sach de xuat cua toi (thay pending feature 'suggestions')
export function MySuggestionsModal() {
  const { open } = useModal();
  const query = usePagedQuery<Suggestion>(
    queryKeys.suggestions.mine(),
    '/users/me/place-suggestions',
    {},
    { authenticated: true },
  );

  return (
    <View style={styles.root}>
      <ModalTopBar>
        <Button title="+ Đề xuất địa điểm mới" onPress={() => open({ name: 'suggestion-create' })} />
      </ModalTopBar>
      <PagedList
        query={query}
        keyExtractor={item => item.id}
        emptyTitle="Bạn chưa gửi đề xuất nào"
        emptyDescription="Đóng góp địa điểm học tập mới hoặc gợi ý sửa thông tin chưa chính xác."
        renderItem={item => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xem đề xuất ${item.proposedPlace?.name ?? item.placeName ?? item.id}`}
            onPress={() => open({ name: 'suggestion-detail', suggestionId: item.id })}
          >
            <Card style={styles.infoCard}>
              <View style={styles.rowBetween}>
                <Chip label={SUGGESTION_TYPE_LABEL[item.type]} />
                <Chip
                  label={SUGGESTION_STATUS_LABEL[item.status]}
                  selected={item.status === 'APPROVED'}
                />
              </View>
              <AppText variant="heading">
                {item.proposedPlace?.name ?? item.placeName ?? `Đề xuất #${item.id.slice(-6)}`}
              </AppText>
              <AppText variant="caption" muted>
                Gửi ngày {new Date(item.createdAt).toLocaleDateString('vi-VN')}
              </AppText>
              {item.status === 'REJECTED' && item.rejectionReason ? (
                <AppText variant="caption" style={styles.error} numberOfLines={2}>
                  Lý do từ chối: {item.rejectionReason}
                </AppText>
              ) : null}
            </Card>
          </Pressable>
        )}
      />
    </View>
  );
}

// U27 - Chi tiet de xuat cua toi (trang thai + rejectionReason)
export function SuggestionDetailModal({ suggestionId }: { suggestionId: string }) {
  const { open } = useModal();
  const query = useApiQuery<Suggestion>(
    queryKeys.suggestions.detail(suggestionId),
    `/users/me/place-suggestions/${suggestionId}`,
    { authenticated: true },
  );

  if (query.isPending) {
    return <LoadingState />;
  }
  if (query.isError || !query.data) {
    return (
      <ErrorState
        message={query.error?.message ?? 'Không tải được chi tiết đề xuất.'}
        onRetry={() => query.refetch()}
      />
    );
  }
  const s = query.data;
  return (
    <View style={styles.section}>
      <View style={styles.chips}>
        <Chip label={SUGGESTION_TYPE_LABEL[s.type]} />
        <Chip label={SUGGESTION_STATUS_LABEL[s.status]} selected={s.status === 'APPROVED'} />
      </View>

      <AppText variant="heading">
        {s.proposedPlace?.name ?? s.placeName ?? `Đề xuất #${s.id.slice(-6)}`}
      </AppText>
      <AppText variant="caption" muted>
        Ngày gửi: {new Date(s.createdAt).toLocaleDateString('vi-VN')}
        {s.reviewedAt ? ` · Xử lý: ${new Date(s.reviewedAt).toLocaleDateString('vi-VN')}` : ''}
      </AppText>

      {s.status === 'REJECTED' && s.rejectionReason ? (
        <Card style={styles.rejectCard}>
          <AppText variant="label" style={styles.error}>Lý do từ chối từ quản trị viên</AppText>
          <AppText style={styles.error}>{s.rejectionReason}</AppText>
        </Card>
      ) : null}

      {s.type === 'CREATE' && s.proposedPlace && (
        <Card style={styles.infoCard}>
          <AppText variant="label">Thông tin đề xuất</AppText>
          <AppText>{PLACE_CATEGORY_LABEL[s.proposedPlace.category]}</AppText>
          <AppText muted>{formatAddress(s.proposedPlace.address)}</AppText>
          {s.proposedPlace.description ? <AppText muted>{s.proposedPlace.description}</AppText> : null}
          {s.proposedImages && s.proposedImages.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
              {s.proposedImages.map((img, idx) => {
                const uri = resolveMediaUrl(img.url);
                return uri ? (
                  <Image
                    key={img.fileId}
                    source={{ uri }}
                    style={styles.confirmThumb}
                    resizeMode="cover"
                    accessibilityLabel={`Ảnh không gian ${idx + 1}`}
                    accessibilityIgnoresInvertColors
                  />
                ) : null;
              })}
            </ScrollView>
          )}
        </Card>
      )}

      {s.type === 'UPDATE' && s.changes && s.changes.length > 0 && (
        <View style={styles.section}>
          {s.changes.map((ch, idx) => (
            <ChangeSummary
              key={`${ch.fieldPath}-${idx}`}
              path={ch.fieldPath}
              oldValue={ch.oldValue}
              newValue={ch.newValue}
              reason={ch.reason}
            />
          ))}
        </View>
      )}

      {s.placeId ? (
        <Button
          variant="secondary"
          title="Mở địa điểm liên quan"
          onPress={() => open({ name: 'place-detail', placeId: s.placeId! })}
        />
      ) : null}
      <Button
        variant="ghost"
        title="← Danh sách đề xuất của tôi"
        onPress={() => open({ name: 'feature', feature: 'suggestions' })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  section: { gap: 14 },
  infoCard: { gap: 8 },
  addressCard: { gap: 12 },
  dupCard: { gap: 8, backgroundColor: colors.primarySoft },
  rejectCard: { gap: 6, backgroundColor: colors.errorSoft, borderColor: colors.error },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grow: { flex: 1 },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
  },
  gpsButtonText: { color: colors.primary, fontWeight: '700' },
  disabledBtn: { opacity: 0.55 },
  geoOkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  geoOkText: { color: colors.primary, fontWeight: '600', flex: 1 },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  photoRow: { gap: 10, paddingVertical: 2 },
  photoConfirmWrap: { gap: 6, marginTop: 4 },
  photoItem: { width: 112, gap: 6, position: 'relative' },
  photoThumb: { width: 112, height: 82, borderRadius: radii.sm, backgroundColor: colors.primarySoft },
  confirmThumb: { width: 96, height: 72, borderRadius: radii.sm, backgroundColor: colors.primarySoft },
  removePhotoBtn: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(24, 46, 40, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverTag: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  coverTagActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  coverTagText: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  coverTagActiveText: { color: colors.primary, fontSize: 11, fontWeight: '700' },
  textarea: { minHeight: 100 },
  error: { color: colors.error },
});
