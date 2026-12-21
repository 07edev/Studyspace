import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowUpDown, List, LocateFixed, Map as MapIcon, MapPin, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { useModal } from '../../navigation/ModalCoordinator';
import { useSession } from '../../shared/auth/AuthProvider';
import type { Page } from '../../shared/contracts/api';
import type { Place, PlaceCategory, PlaceMapFeature } from '../../shared/contracts/places';
import { queryKeys, useApiQuery, usePagedQuery, withQuery } from '../../shared/query';
import { colors, radii } from '../../shared/theme/tokens';
import { AppText, Chip, ErrorState, LoadingState, PagedList } from '../../shared/ui';
import { MapCanvas } from '../places/components/MapCanvas';
import { PlaceCard } from '../places/components/PlaceCard';
import { NEAR_ME_RADIUS_M, useExplore } from '../places/ExploreContext';
import { PLACE_CATEGORY_LABEL } from '../places/placeLabels';

const CATEGORIES: PlaceCategory[] = ['CAFE', 'LIBRARY', 'COWORKING', 'STUDY_ROOM', 'OTHER'];
const DEFAULT_BBOX = '105.72,20.94,105.92,21.12';

// USR-08 - Kham pha dia diem (Danh sach PagedList + Ban do WebView Leaflet OSM + U09/U10/U11/U12/U13)
export function ExploreScreen() {
  const session = useSession();
  const { open } = useModal();
  const {
    location,
    locating,
    refreshCurrentLocation,
    filters,
    patchFilters,
    activeFilterCount,
  } = useExplore();
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [bbox, setBbox] = useState(DEFAULT_BBOX);

  const isAuth = session.status === 'authenticated';
  const nearMeCoords = filters.nearMe ? location.coords : undefined;

  // Sent to both the list and the map, so the two views never disagree.
  const filterParams = useMemo(() => {
    const params: Record<string, unknown> = {};
    if (filters.q.trim()) {
      params.q = filters.q.trim();
    }
    if (filters.category) {
      params.category = filters.category;
    }
    if (nearMeCoords) {
      params.lat = nearMeCoords.lat;
      params.lng = nearMeCoords.lng;
      params.radiusMeters = NEAR_ME_RADIUS_M;
    } else if (location.source === 'manual' && location.provinceCode) {
      params.provinceCode = location.provinceCode;
      if (location.wardCode) {
        params.wardCode = location.wardCode;
      }
    }
    if (filters.amenities.length > 0) {
      params.amenities = filters.amenities.join(',');
    }
    if (filters.quietLevel) {
      params.quietLevel = filters.quietLevel;
    }
    if (filters.studySuitability) {
      params.studySuitability = filters.studySuitability;
    }
    if (filters.openNow) {
      params.openNow = true;
    }
    if (filters.minPrice !== undefined) {
      params.minPrice = filters.minPrice;
    }
    if (filters.maxPrice !== undefined) {
      params.maxPrice = filters.maxPrice;
    }
    if (Object.keys(filters.attributeFilters).length > 0) {
      params.attributeFilters = JSON.stringify(filters.attributeFilters);
    }
    return params;
  }, [filters, location, nearMeCoords]);

  const queryParams = useMemo(() => {
    const sort = nearMeCoords
      ? 'DISTANCE'
      : filters.sort === 'DISTANCE' && !location.coords
        ? 'RECOMMENDED'
        : filters.sort;
    return {
      ...filterParams,
      sort,
      ...(location.coords ? { lat: location.coords.lat, lng: location.coords.lng } : {}),
    };
  }, [filterParams, filters.sort, location.coords, nearMeCoords]);

  const onPressNearMe = async () => {
    if (filters.nearMe) {
      patchFilters({ nearMe: false, sort: 'RECOMMENDED' });
      return;
    }
    await refreshCurrentLocation({ silent: false, activateNearMe: true });
  };

  const realtimeAddressText = locating && !location.addressLabel
    ? 'Đang lấy vị trí hiện tại…'
    : location.addressLabel
      ? location.addressLabel
      : location.wardName
        ? `${location.wardName}, ${location.provinceName}`
        : location.provinceName ?? 'Nhấn để lấy vị trí hiện tại';

  const listQuery = usePagedQuery<Place>(
    queryKeys.places.list(queryParams),
    '/places',
    queryParams,
    { authenticated: isAuth, enabled: viewMode === 'list' },
  );

  const mapParams = useMemo(() => ({ ...filterParams, bbox, limit: 100 }), [filterParams, bbox]);
  const mapQuery = useApiQuery<Page<PlaceMapFeature>>(
    queryKeys.places.map(mapParams),
    withQuery('/places/map', mapParams),
    { authenticated: false, enabled: viewMode === 'map' },
  );

  const headerControls = (
    <View style={styles.controls}>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <AppText variant="heading" style={styles.pageTitle}>Khám phá</AppText>
          <View style={styles.locationRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chọn khu vực tìm kiếm"
              style={styles.locationBtn}
              onPress={() => open({ name: 'location-picker' })}
            >
              {location.source === 'gps' ? (
                <View style={styles.liveDot} />
              ) : (
                <MapPin size={13} color={colors.primary} />
              )}
              <AppText variant="caption" style={styles.locationText} numberOfLines={1}>
                {realtimeAddressText}
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cập nhật vị trí hiện tại"
              disabled={locating}
              style={[styles.locateIconBtn, locating && styles.locateIconBtnBusy]}
              onPress={() => void refreshCurrentLocation({ silent: false })}
            >
              <LocateFixed size={14} color={colors.primary} />
            </Pressable>
          </View>
        </View>
        <View style={styles.modeToggle}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chế độ danh sách"
            accessibilityState={{ selected: viewMode === 'list' }}
            style={[styles.modeBtn, viewMode === 'list' && styles.modeBtnActive]}
            onPress={() => setViewMode('list')}
          >
            <List size={17} color={viewMode === 'list' ? colors.surface : colors.ink} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chế độ bản đồ"
            accessibilityState={{ selected: viewMode === 'map' }}
            style={[styles.modeBtn, viewMode === 'map' && styles.modeBtnActive]}
            onPress={() => setViewMode('map')}
          >
            <MapIcon size={17} color={viewMode === 'map' ? colors.surface : colors.ink} />
          </Pressable>
        </View>
      </View>

      {/* Compact inline search pill */}
      <View style={styles.searchBar}>
        <Search size={17} color={colors.muted} />
        <TextInput
          accessibilityLabel="Tìm không gian học tập"
          value={filters.q}
          onChangeText={q => patchFilters({ q })}
          placeholder="Tên quán, thư viện, tên đường…"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          returnKeyType="search"
        />
        {filters.q.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xóa từ khóa"
            onPress={() => patchFilters({ q: '' })}
            style={styles.clearBtn}
          >
            <X size={15} color={colors.muted} />
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip
          label={activeFilterCount > 0 ? `Bộ lọc (${activeFilterCount})` : 'Bộ lọc'}
          selected={activeFilterCount > 0}
          onPress={() => open({ name: 'place-filter' })}
        />
        <Chip label="Sắp xếp" onPress={() => open({ name: 'place-sort' })} />
        <Chip
          label={locating && !filters.nearMe ? 'Đang định vị…' : 'Gần tôi'}
          selected={filters.nearMe}
          onPress={() => void onPressNearMe()}
        />
        <Chip
          label="Đang mở"
          selected={filters.openNow}
          onPress={() => patchFilters({ openNow: !filters.openNow })}
        />
        {CATEGORIES.map(cat => (
          <Chip
            key={cat}
            label={PLACE_CATEGORY_LABEL[cat]}
            selected={filters.category === cat}
            onPress={() => patchFilters({ category: filters.category === cat ? undefined : cat })}
          />
        ))}
      </ScrollView>

      <View style={styles.iconKeep} accessible={false}>
        <SlidersHorizontal size={1} color="transparent" />
        <ArrowUpDown size={1} color="transparent" />
      </View>
    </View>
  );

  if (viewMode === 'map') {
    const tooLarge = mapQuery.error?.code === 'MAP_BOUNDS_TOO_LARGE';
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <View style={styles.mapScreen}>
          {headerControls}
          {tooLarge && (
            <View style={styles.warnBanner}>
              <AppText variant="caption" style={styles.warnText}>
                Vùng bản đồ đang quá rộng. Hãy phóng to bản đồ để xem các địa điểm học tập.
              </AppText>
            </View>
          )}
          {mapQuery.isPending && <LoadingState label="Đang tải ghim trên bản đồ…" />}
          {mapQuery.isError && !tooLarge && (
            <ErrorState message={mapQuery.error?.message ?? 'Không tải được dữ liệu bản đồ.'} onRetry={() => mapQuery.refetch()} />
          )}
          <MapCanvas
            center={location.coords}
            userLocation={location.source === 'gps' ? location.coords : undefined}
            markers={mapQuery.data?.items ?? []}
            height={420}
            onBoundsChange={setBbox}
            onMarkerPress={placeId => open({ name: 'map-place-quick', placeId })}
          />
          <AppText variant="caption" muted>
            {mapQuery.data ? `Hiển thị ${mapQuery.data.items.length} địa điểm trong vùng bản đồ.` : 'Chạm vào ghim để xem nhanh.'}
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <PagedList
        query={listQuery}
        header={headerControls}
        contentContainerStyle={styles.listContent}
        keyExtractor={item => item.id}
        emptyTitle={
          nearMeCoords ? 'Không có địa điểm phù hợp trong 5 km' : 'Chưa tìm thấy địa điểm phù hợp'
        }
        emptyDescription={
          nearMeCoords
            ? 'Bỏ chọn "Gần tôi" để xem cả những nơi xa hơn, hoặc bớt bộ lọc.'
            : 'Thử đổi từ khóa, chọn khu vực khác hoặc bớt bộ lọc.'
        }
        renderItem={place => (
          <PlaceCard
            place={place}
            onPress={() => open({ name: 'place-detail', placeId: place.id })}
          />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  listContent: { padding: 16, gap: 12, paddingBottom: 24 },
  controls: { gap: 10, paddingBottom: 4 },
  mapScreen: { flex: 1, padding: 16, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  pageTitle: { fontSize: 22, fontWeight: '700' },
  grow: { flex: 1, gap: 2 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locationBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#16A34A' },
  locateIconBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateIconBtnBusy: { opacity: 0.5 },
  locationText: { color: colors.primary, fontWeight: '600', fontSize: 12, flexShrink: 1 },
  modeToggle: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  modeBtn: { width: 38, height: 34, alignItems: 'center', justifyContent: 'center' },
  modeBtnActive: { backgroundColor: colors.primary },
  searchBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.ink,
    paddingVertical: 0,
  },
  clearBtn: { padding: 4 },
  chips: { gap: 8, paddingVertical: 2 },
  warnBanner: {
    padding: 10,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  warnText: { color: colors.primary },
  iconKeep: { height: 0, overflow: 'hidden' },
});
