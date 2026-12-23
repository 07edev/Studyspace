import React, { useMemo, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Compass, Heart, MapPin, MessageSquarePlus, Star } from 'lucide-react-native';
import { useModal } from '../../navigation/ModalCoordinator';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import type { Page } from '../../shared/contracts/api';
import type {
  AttributeDefinition,
  ImageRef,
  Place,
  PlaceCategory,
  PlaceFacets,
  QuietLevel,
  StudySuitability,
} from '../../shared/contracts/places';
import { queryKeys, useApiQuery, useQueryClient, withQuery } from '../../shared/query';
import { colors, radii } from '../../shared/theme/tokens';
import {
  AppText,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  SelectableRow,
  SelectField,
  SwitchRow,
  TextField,
  useToast,
} from '../../shared/ui';
import { PlaceCard } from './components/PlaceCard';
import { useExplore } from './ExploreContext';
import {
  DAY_OF_WEEK_LABEL,
  formatAddress,
  formatDistance,
  formatPriceRange,
  PLACE_CATEGORY_LABEL,
  PLACE_SORT_OPTIONS,
  QUIET_LEVEL_LABEL,
  STUDY_SUITABILITY_LABEL,
  type PlaceSort,
} from './placeLabels';
import { placesApi } from './placesApi';
import { formatAmenityLabel, resolveMediaUrl, resolvePlaceCoverSource } from './placeVisuals';

const CATEGORY_LIST: PlaceCategory[] = ['CAFE', 'LIBRARY', 'COWORKING', 'STUDY_ROOM', 'OTHER'];
// First choice of every optional select, so a picked value can be cleared again.
const ANY = 'ANY';
const ANY_OPTION = { value: ANY, label: 'Bất kỳ' } as const;
const MAX_PRICE_VND = 10_000_000;

// People type "50.000" or "50,000": keep the digits only.
const parsePrice = (text: string): number | undefined => {
  const digits = text.replace(/\D/g, '');
  return digits ? Number(digits) : undefined;
};

async function openGoogleMapsDirections(lat: number, lng: number): Promise<boolean> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }
  const dest = `${lat},${lng}`;
  const webUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
  const appUrl =
    Platform.OS === 'android'
      ? `google.navigation:q=${dest}`
      : Platform.OS === 'ios'
        ? `comgooglemaps://?daddr=${dest}&directionsmode=driving`
        : undefined;

  if (appUrl) {
    try {
      await Linking.openURL(appUrl);
      return true;
    } catch {
      // Fall back to Google Maps web URL (also handled by App Links / Universal Links).
    }
  }

  try {
    await Linking.openURL(webUrl);
    return true;
  } catch {
    return false;
  }
}

const QUIET_OPTIONS: { value: QuietLevel | typeof ANY; label: string }[] = [
  ANY_OPTION,
  { value: 'VERY_QUIET', label: QUIET_LEVEL_LABEL.VERY_QUIET },
  { value: 'QUIET', label: QUIET_LEVEL_LABEL.QUIET },
  { value: 'MODERATE', label: QUIET_LEVEL_LABEL.MODERATE },
  { value: 'NOISY', label: QUIET_LEVEL_LABEL.NOISY },
];
const SUITABILITY_OPTIONS: { value: StudySuitability | typeof ANY; label: string }[] = [
  ANY_OPTION,
  { value: 'SOLO', label: STUDY_SUITABILITY_LABEL.SOLO },
  { value: 'GROUP', label: STUDY_SUITABILITY_LABEL.GROUP },
  { value: 'BOTH', label: STUDY_SUITABILITY_LABEL.BOTH },
];

// U10 - Bo loc dia diem (facets + thuoc tinh dong)
export function PlaceFilterModal() {
  const { filters, patchFilters, resetFilters } = useExplore();
  const { close } = useModal();

  const [category, setCategory] = useState<PlaceCategory | undefined>(filters.category);
  const [amenities, setAmenities] = useState<string[]>(filters.amenities);
  const [quietLevel, setQuietLevel] = useState<QuietLevel | undefined>(filters.quietLevel);
  const [studySuitability, setStudySuitability] = useState<StudySuitability | undefined>(filters.studySuitability);
  const [openNow, setOpenNow] = useState(filters.openNow);
  const [minPrice, setMinPrice] = useState(filters.minPrice !== undefined ? String(filters.minPrice) : '');
  const [maxPrice, setMaxPrice] = useState(filters.maxPrice !== undefined ? String(filters.maxPrice) : '');
  const [attrFilters, setAttrFilters] = useState<Record<string, string | number | boolean | string[]>>(
    filters.attributeFilters,
  );

  const facetsQuery = useApiQuery<PlaceFacets>(
    queryKeys.places.facets(category),
    withQuery('/places/facets', category ? { category } : {}),
    { authenticated: false },
  );
  const attrsQuery = useApiQuery<Page<AttributeDefinition>>(
    queryKeys.places.attributes(category),
    withQuery('/places/attribute-definitions', category ? { category, filterable: true } : { filterable: true }),
    { authenticated: false },
  );

  const toggleAmenity = (code: string) => {
    setAmenities(prev => (prev.includes(code) ? prev.filter(x => x !== code) : [...prev, code]));
  };

  const facetAmenities = facetsQuery.data?.amenities ?? [];
  const customAttrs = (attrsQuery.data?.items ?? facetsQuery.data?.customAttributes ?? []).filter(a => a.filterable && a.active);

  const min = parsePrice(minPrice);
  const max = parsePrice(maxPrice);
  const priceError =
    Math.max(min ?? 0, max ?? 0) > MAX_PRICE_VND
      ? 'Giá tối đa là 10.000.000 đ.'
      : min !== undefined && max !== undefined && min > max
        ? 'Giá "Đến" phải lớn hơn hoặc bằng giá "Từ".'
        : undefined;

  const apply = () => {
    if (priceError) {
      return;
    }
    // Drop choices this category no longer offers: they are not on screen but would still filter.
    const attrsLoaded = Boolean(attrsQuery.data ?? facetsQuery.data);
    patchFilters({
      category,
      amenities: facetsQuery.data
        ? amenities.filter(code => facetAmenities.some(am => am.value === code))
        : amenities,
      quietLevel,
      studySuitability,
      openNow,
      minPrice: min,
      maxPrice: max,
      attributeFilters: attrsLoaded
        ? Object.fromEntries(Object.entries(attrFilters).filter(([id]) => customAttrs.some(def => def.id === id)))
        : attrFilters,
    });
    close();
  };

  return (
    <View style={styles.section}>
      <View style={styles.group}>
        <AppText variant="label">Danh mục</AppText>
        <View style={styles.chips}>
          {CATEGORY_LIST.map(cat => (
            <Chip
              key={cat}
              label={PLACE_CATEGORY_LABEL[cat]}
              selected={category === cat}
              onPress={() => setCategory(prev => (prev === cat ? undefined : cat))}
            />
          ))}
        </View>
      </View>

      <SwitchRow
        label="Chỉ hiển thị nơi đang mở cửa"
        value={openNow}
        onValueChange={setOpenNow}
      />

      {facetAmenities.length > 0 && (
        <View style={styles.group}>
          <AppText variant="label">Tiện ích</AppText>
          <View style={styles.chips}>
            {facetAmenities.map(am => (
              <Chip
                key={am.value}
                label={`${am.label} (${am.count})`}
                selected={amenities.includes(am.value)}
                onPress={() => toggleAmenity(am.value)}
              />
            ))}
          </View>
        </View>
      )}

      <SelectField
        label="Độ yên tĩnh"
        value={quietLevel ?? ANY}
        options={QUIET_OPTIONS}
        placeholder="Bất kỳ"
        onChange={picked => setQuietLevel(picked === ANY ? undefined : picked)}
      />

      <SelectField
        label="Phù hợp học tập"
        value={studySuitability ?? ANY}
        options={SUITABILITY_OPTIONS}
        placeholder="Bất kỳ"
        onChange={picked => setStudySuitability(picked === ANY ? undefined : picked)}
      />

      <View style={styles.priceRow}>
        <View style={styles.grow}>
          <TextField
            label="Giá từ (VND)"
            keyboardType="numeric"
            value={minPrice}
            onChangeText={setMinPrice}
            placeholder="0"
          />
        </View>
        <View style={styles.grow}>
          <TextField
            label="Đến (VND)"
            keyboardType="numeric"
            value={maxPrice}
            onChangeText={setMaxPrice}
            placeholder="100000"
            error={priceError}
          />
        </View>
      </View>

      {customAttrs.length > 0 && (
        <View style={styles.group}>
          <AppText variant="label">Thuộc tính bổ sung</AppText>
          {customAttrs.map(def => {
            const val = attrFilters[def.id];
            if (def.type === 'BOOLEAN') {
              return (
                <SwitchRow
                  key={def.id}
                  label={def.label}
                  value={Boolean(val)}
                  onValueChange={checked =>
                    setAttrFilters(prev => {
                      const next = { ...prev };
                      if (checked) {
                        next[def.id] = true;
                      } else {
                        delete next[def.id];
                      }
                      return next;
                    })
                  }
                />
              );
            }
            if (def.type === 'SINGLE_SELECT' && def.options && def.options.length > 0) {
              return (
                <SelectField
                  key={def.id}
                  label={def.label}
                  value={typeof val === 'string' ? val : ANY}
                  options={[ANY_OPTION, ...def.options.map(o => ({ value: o, label: o }))]}
                  placeholder="Bất kỳ"
                  onChange={picked =>
                    setAttrFilters(prev => {
                      const next = { ...prev };
                      if (picked === ANY) {
                        delete next[def.id];
                      } else {
                        next[def.id] = picked;
                      }
                      return next;
                    })
                  }
                />
              );
            }
            return null;
          })}
        </View>
      )}

      <View style={styles.actions}>
        <Button
          variant="ghost"
          title="Đặt lại"
          onPress={() => {
            resetFilters();
            close();
          }}
        />
        <Button title="Áp dụng bộ lọc" onPress={apply} />
      </View>
    </View>
  );
}

// U11 - Sap xep ket qua (RECOMMENDED / DISTANCE / PRICE_ASC / RATING / UPDATED / POPULAR)
export function PlaceSortModal() {
  const { location, filters, patchFilters, refreshCurrentLocation } = useExplore();
  const { close } = useModal();

  const pick = async (sort: PlaceSort) => {
    if (sort === 'DISTANCE') {
      // The centre of a hand-picked province is not where the user is: ask GPS instead.
      if (!location.coords || location.source !== 'gps') {
        const resolved = await refreshCurrentLocation({ silent: false, activateNearMe: true });
        if (resolved) {
          close();
        }
        return;
      }
      patchFilters({ sort: 'DISTANCE', nearMe: true });
      close();
      return;
    }
    patchFilters({ sort, nearMe: false });
    close();
  };

  return (
    <View style={styles.section}>
      {PLACE_SORT_OPTIONS.map(opt => {
        const active = filters.sort === opt.value;
        return (
          <SelectableRow
            key={opt.value}
            role="radio"
            label={opt.label}
            description={opt.description}
            selected={active}
            onPress={() => pick(opt.value)}
          />
        );
      })}
    </View>
  );
}

// U12 - The xem nhanh dia diem tu ban do
export function MapPlaceQuickModal({ placeId }: { placeId: string }) {
  const session = useSession();
  const { open, close } = useModal();
  const toast = useToast();
  const query = useApiQuery<Place>(
    queryKeys.places.detail(placeId),
    `/places/${placeId}`,
    { authenticated: session.status === 'authenticated' },
  );

  if (query.isPending) {
    return <LoadingState />;
  }
  if (query.isError || !query.data) {
    return <ErrorState message={query.error?.message ?? 'Không tải được địa điểm.'} onRetry={() => query.refetch()} />;
  }
  const place = query.data;
  const onPressDirections = async () => {
    const opened = await openGoogleMapsDirections(place.location.lat, place.location.lng);
    if (!opened) {
      toast('Không thể mở Google Maps trên thiết bị này.');
    }
  };
  return (
    <View style={styles.section}>
      <PlaceCard place={place} onPress={() => open({ name: 'place-detail', placeId: place.id })} />
      <View style={styles.actions}>
        <Button variant="secondary" title="Chỉ đường" onPress={onPressDirections} />
        <Button title="Xem chi tiết" onPress={() => open({ name: 'place-detail', placeId: place.id })} />
      </View>
      <Button variant="ghost" title="Đóng" onPress={close} />
    </View>
  );
}

// U13 - Chi tiet dia diem (thong tin day du, yeu thich optimistic+rollback, chi duong, danh gia, tuong tu)
export function PlaceDetailModal({ placeId }: { placeId: string }) {
  const session = useSession();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const toast = useToast();
  const api = useMemo(() => placesApi(manager), [manager]);

  const isAuth = session.status === 'authenticated';
  const query = useApiQuery<Place>(
    queryKeys.places.detail(placeId),
    `/places/${placeId}`,
    { authenticated: isAuth },
  );
  const similarQuery = useApiQuery<Page<Place>>(
    queryKeys.places.similar(placeId),
    `/places/${placeId}/similar`,
    { authenticated: false, enabled: query.isSuccess },
  );

  const [favOverride, setFavOverride] = useState<boolean>();
  const [favBusy, setFavBusy] = useState(false);

  if (query.isPending) {
    return <LoadingState label="Đang tải chi tiết địa điểm…" />;
  }
  if (query.isError || !query.data) {
    return <ErrorState message={query.error?.message ?? 'Không tải được chi tiết địa điểm.'} onRetry={() => query.refetch()} />;
  }

  const place = query.data;
  const isFav = favOverride ?? Boolean(place.isFavorite);
  const dist = formatDistance(place.distanceMeters);

  const runToggleFavorite = async () => {
    if (favBusy) {
      return;
    }
    const next = !isFav;
    setFavBusy(true);
    setFavOverride(next);
    try {
      if (next) {
        await api.addFavorite(place.id);
        toast('Đã lưu vào địa điểm yêu thích.');
      } else {
        await api.removeFavorite(place.id);
        toast('Đã bỏ khỏi địa điểm yêu thích.');
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.places.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.favorites.all }),
      ]);
    } catch {
      // Optimistic rollback
      setFavOverride(!next);
      toast('Chưa cập nhật được trạng thái yêu thích. Vui lòng thử lại.');
    } finally {
      setFavBusy(false);
    }
  };

  const onPressFavorite = () => {
    requireAuth({
      reason: 'Đăng nhập để lưu địa điểm yêu thích của bạn.',
      action: runToggleFavorite,
    });
  };

  const onPressDirections = async () => {
    const opened = await openGoogleMapsDirections(place.location.lat, place.location.lng);
    if (!opened) {
      toast('Không thể mở Google Maps trên thiết bị này.');
    }
  };

  return (
    <View style={styles.section}>
      {place.images.length === 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xem ảnh 1"
          onPress={() => open({ name: 'photo-gallery', placeId: place.id, images: place.images, initialIndex: 0 })}
        >
          <Image
            source={resolvePlaceCoverSource(place)}
            style={styles.heroCover}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        </Pressable>
      ) : place.images.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryRow}>
          {place.images.map((img, idx) => {
            const uri = resolveMediaUrl(img.url);
            return (
              <Pressable
                key={img.fileId}
                accessibilityRole="button"
                accessibilityLabel={`Xem ảnh ${idx + 1}`}
                onPress={() => open({ name: 'photo-gallery', placeId: place.id, images: place.images, initialIndex: idx })}
              >
                <Image
                  source={uri ? { uri } : resolvePlaceCoverSource(place)}
                  style={styles.galleryThumb}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                />
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <Image
          source={resolvePlaceCoverSource(place)}
          style={styles.heroCover}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      )}

      <View style={styles.chips}>
        <Chip label={PLACE_CATEGORY_LABEL[place.category]} />
        {place.openNow !== undefined && (
          <View style={[styles.statusPill, place.openNow ? styles.statusPillOpen : styles.statusPillClosed]}>
            <View style={[styles.statusDot, place.openNow ? styles.statusDotOpen : styles.statusDotClosed]} />
            <AppText
              variant="caption"
              style={place.openNow ? styles.statusTextOpen : styles.statusTextClosed}
            >
              {place.openNow ? 'Đang mở cửa' : 'Đang đóng cửa'}
            </AppText>
          </View>
        )}
        <Chip label={QUIET_LEVEL_LABEL[place.quietLevel]} />
        <Chip label={STUDY_SUITABILITY_LABEL[place.studySuitability]} />
      </View>

      <View style={styles.group}>
        <AppText variant="title">{place.name}</AppText>
        <View style={styles.inlineRow}>
          <Star size={16} color={colors.primary} fill={colors.primary} />
          <AppText variant="label">
            {place.ratingCount > 0 ? `${place.ratingAverage.toFixed(1)} (${place.ratingCount} đánh giá)` : 'Chưa có đánh giá'}
          </AppText>
          {dist ? <AppText muted>· {dist}</AppText> : null}
        </View>
        <View style={styles.inlineRow}>
          <MapPin size={16} color={colors.muted} />
          <AppText muted style={styles.grow}>{formatAddress(place.address)}</AppText>
        </View>
      </View>

      <View style={styles.actionGrid}>
        <Button
          variant={isFav ? 'primary' : 'secondary'}
          title={isFav ? 'Đã yêu thích' : 'Yêu thích'}
          loading={favBusy}
          onPress={onPressFavorite}
        />
        <Button variant="secondary" title="Chỉ đường" onPress={onPressDirections} />
      </View>

      <Card style={styles.infoCard}>
        <AppText variant="heading">Thông tin chung</AppText>
        <AppText>Khoảng giá: {formatPriceRange(place.price)}</AppText>
        {place.phone ? <AppText>Điện thoại: {place.phone}</AppText> : null}
        {place.website ? <AppText>Website: {place.website}</AppText> : null}
        {place.description ? <AppText muted>{place.description}</AppText> : null}
      </Card>

      {place.amenities.length > 0 && (
        <Card style={styles.infoCard}>
          <AppText variant="heading">Tiện ích</AppText>
          <View style={styles.chips}>
            {place.amenities.map(code => (
              <Chip key={code} label={formatAmenityLabel(code)} />
            ))}
          </View>
        </Card>
      )}

      {place.hours.length > 0 && (
        <Card style={styles.infoCard}>
          <AppText variant="heading">Giờ mở cửa (giờ VN)</AppText>
          {place.hours.map(d => (
            <View style={styles.rowBetween} key={d.day}>
              <AppText variant="label">{DAY_OF_WEEK_LABEL[d.day]}</AppText>
              <AppText muted={!d.closed} style={d.closed ? styles.closedHourText : undefined}>
                {d.closed
                  ? 'Đóng cửa'
                  : d.intervals.map(iv => `${iv.open}–${iv.close}${iv.overnight ? ' (+1)' : ''}`).join(', ')}
              </AppText>
            </View>
          ))}
        </Card>
      )}

      <View style={styles.group}>
        <Button
          variant="secondary"
          title={`Xem đánh giá (${place.ratingCount})`}
          onPress={() => open({ name: 'place-reviews', placeId: place.id, placeName: place.name })}
        />
        <Button
          variant="ghost"
          title="Gợi ý chỉnh sửa thông tin địa điểm"
          onPress={() =>
            requireAuth({
              reason: 'Đăng nhập để gửi gợi ý cập nhật thông tin địa điểm.',
              action: () => open({ name: 'suggestion-update', place }),
            })
          }
        />
      </View>

      {(similarQuery.data?.items.length ?? 0) > 0 && (
        <View style={styles.group}>
          <AppText variant="heading">Địa điểm tương tự</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryRow}>
            {similarQuery.data!.items.map(sim => (
              <PlaceCard
                key={sim.id}
                place={sim}
                compact
                onPress={() => open({ name: 'place-detail', placeId: sim.id })}
              />
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.iconHints} accessible={false}>
        <Heart size={1} color="transparent" />
        <Compass size={1} color="transparent" />
        <MessageSquarePlus size={1} color="transparent" />
      </View>
    </View>
  );
}

// U14 - Xem thu vien anh full-screen
export function PhotoGalleryModal({
  placeId,
  images,
  initialIndex = 0,
}: {
  placeId: string;
  images: ImageRef[];
  initialIndex?: number;
}) {
  const { open } = useModal();
  const [index, setIndex] = useState(Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1)));

  if (images.length === 0) {
    return (
      <EmptyState
        title="Chưa có hình ảnh"
        description="Địa điểm này chưa có hình ảnh để phóng to."
      />
    );
  }
  const current = images[index];
  const currentUri = resolveMediaUrl(current.url);

  return (
    <View style={styles.section}>
      <AppText variant="caption" muted>
        Ảnh {index + 1} / {images.length}
      </AppText>
      {currentUri ? (
        <Image source={{ uri: currentUri }} style={styles.fullPhoto} resizeMode="contain" accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.fullPhoto, styles.galleryPlaceholder]}>
          <AppText muted>{current.alt ?? current.fileId}</AppText>
        </View>
      )}
      {current.alt ? <AppText muted>{current.alt}</AppText> : null}
      <View style={styles.actions}>
        <Button
          variant="secondary"
          title="Ảnh trước"
          disabled={index <= 0}
          onPress={() => setIndex(i => Math.max(0, i - 1))}
        />
        <Button
          variant="secondary"
          title="Ảnh sau"
          disabled={index >= images.length - 1}
          onPress={() => setIndex(i => Math.min(images.length - 1, i + 1))}
        />
      </View>
      <Button variant="ghost" title="Quay lại chi tiết địa điểm" onPress={() => open({ name: 'place-detail', placeId })} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 16 },
  group: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  priceRow: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' },
  actionGrid: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  infoCard: { gap: 8 },
  galleryRow: { gap: 10 },
  galleryThumb: { width: 248, height: 164, borderRadius: radii.md, backgroundColor: colors.primarySoft },
  heroCover: { width: '100%', height: 192, borderRadius: radii.md, backgroundColor: colors.primarySoft },
  galleryPlaceholder: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  fullPhoto: { width: '100%', height: 320, borderRadius: radii.md, backgroundColor: colors.surface },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  statusPillOpen: { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' },
  statusPillClosed: { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusDotOpen: { backgroundColor: '#16A34A' },
  statusDotClosed: { backgroundColor: '#DC2626' },
  statusTextOpen: { color: '#15803D', fontWeight: '700' },
  statusTextClosed: { color: '#B91C1C', fontWeight: '700' },
  closedHourText: { color: '#B91C1C', fontWeight: '600' },
  iconHints: { height: 0, overflow: 'hidden' },
});
