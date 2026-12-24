import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  Bell,
  BookOpen,
  ChevronRight,
  Compass,
  LocateFixed,
  MapPin,
  PlusCircle,
  Search,
  Users,
} from 'lucide-react-native';
import type { AppTabParamList } from '../../navigation/types';
import { useModal } from '../../navigation/ModalCoordinator';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession } from '../../shared/auth/AuthProvider';
import type { Page } from '../../shared/contracts/api';
import type { Homepage, Place, PlaceCategory, TaxonomyItem } from '../../shared/contracts/places';
import { queryKeys, useApiQuery, withQuery } from '../../shared/query';
import { colors, radii } from '../../shared/theme/tokens';
import { AppText, Button, Card, ErrorState, LoadingState, Screen } from '../../shared/ui';
import { Brand } from '../../shared/ui/Brand';
import { NoelGreeting } from '../../shared/theme/noel';
import { TetGreeting } from '../../shared/theme/tet';
import { PlaceCard } from '../places/components/PlaceCard';
import { useExplore } from '../places/ExploreContext';
import { CATEGORY_COVER_ASSET, CATEGORY_ICON } from '../places/placeVisuals';

const shortcuts = [
  { route: 'Explore', title: 'Tìm nơi học', Icon: Compass },
  { route: 'Community', title: 'Cộng đồng', Icon: Users },
  { route: 'Documents', title: 'Tài liệu', Icon: BookOpen },
] as const;

// USR-07 - Trang chu (chon khu vuc U09, danh muc, gan ban, danh gia cao, moi cap nhat, de xuat dia diem)
export function HomeScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<AppTabParamList>>();
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const session = useSession();
  const { location, locating, refreshCurrentLocation, patchFilters } = useExplore();

  // Từ khóa nhập ở Trang chủ; "Tìm ngay" đưa sang Khám phá với từ khóa này (để trống thì chỉ mở Khám phá).
  const [keyword, setKeyword] = useState('');
  const searchNow = () => {
    const q = keyword.trim();
    if (q) {
      patchFilters({ q });
    }
    navigation.navigate('Explore');
  };

  const isAuth = session.status === 'authenticated';
  const homeParams = location.coords ? { lat: location.coords.lat, lng: location.coords.lng } : {};
  const homeQuery = useApiQuery<Homepage>(
    queryKeys.places.home(homeParams),
    withQuery('/home', homeParams),
    { authenticated: isAuth },
  );
  const categoriesQuery = useApiQuery<Page<TaxonomyItem>>(
    queryKeys.taxonomy.categories(),
    '/taxonomies/place-categories',
    { authenticated: false },
  );

  const categories = categoriesQuery.data?.items.length
    ? categoriesQuery.data.items
    : homeQuery.data?.categories ?? [];

  const openCategory = (code: string) => {
    patchFilters({ category: code as PlaceCategory });
    navigation.navigate('Explore');
  };

  const renderSection = (
    title: string,
    items: Place[],
    onSeeAll: () => void,
  ) => {
    if (items.length === 0) {
      return null;
    }
    return (
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <View style={styles.grow}>
            <AppText variant="heading" style={styles.sectionTitle}>{title}</AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xem tất cả ${title}`}
            style={styles.seeAll}
            onPress={onSeeAll}
          >
            <AppText variant="caption" style={styles.seeAllText}>Tất cả</AppText>
            <ChevronRight size={14} color={colors.primary} />
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
          {items.map(place => (
            <PlaceCard
              key={place.id}
              place={place}
              compact
              onPress={() => open({ name: 'place-detail', placeId: place.id })}
            />
          ))}
        </ScrollView>
      </View>
    );
  };

  const homeLocationText = locating && !location.addressLabel
    ? 'Đang lấy vị trí hiện tại…'
    : location.addressLabel
      ? location.addressLabel
      : location.wardName
        ? `${location.wardName}, ${location.provinceName}`
        : location.provinceName ?? 'Nhấn để lấy vị trí hiện tại';

  return (
    <Screen
      contentStyle={styles.screenContent}
      onRefresh={() => Promise.all([homeQuery.refetch(), categoriesQuery.refetch()])}
    >
      {/* Compact top bar */}
      <View style={styles.top}>
        <View style={styles.brandBlock}>
          <Brand />
          <View style={styles.locationRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chọn khu vực"
              style={styles.locationPill}
              onPress={() => open({ name: 'location-picker' })}
            >
              {location.source === 'gps' ? (
                <View style={styles.liveDot} />
              ) : (
                <MapPin size={13} color={colors.primary} />
              )}
              <AppText variant="caption" style={styles.kicker} numberOfLines={1}>
                {homeLocationText}
              </AppText>
              <ChevronRight size={13} color={colors.primary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cập nhật vị trí hiện tại"
              disabled={locating}
              style={[styles.locateBtn, locating && styles.locateBtnBusy]}
              onPress={() => void refreshCurrentLocation({ silent: false })}
            >
              <LocateFixed size={13} color={colors.primary} />
            </Pressable>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Thông báo"
          style={styles.iconButton}
          onPress={() =>
            requireAuth({
              reason: 'Đăng nhập để xem thông báo dành cho bạn.',
              action: () => open({ name: 'feature', feature: 'notifications' }),
            })
          }
        >
          <Bell size={20} color={colors.ink} />
        </Pressable>
      </View>

      {/* Lời chúc sự kiện; tự ẩn ngoài mùa */}
      <NoelGreeting />
      <TetGreeting />

      {/* Sleek hero banner with editorial photo */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Khám phá địa điểm học tập"
        style={({ pressed }) => [styles.heroBanner, pressed && styles.pressed]}
        onPress={() => navigation.navigate('Explore')}
      >
        <Image
          source={CATEGORY_COVER_ASSET.CAFE}
          style={styles.heroImage}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
        <View style={styles.heroOverlay}>
          <AppText variant="heading" style={styles.heroTitle}>
            Tìm góc học hợp gu
          </AppText>
          <View style={styles.searchPill}>
            <Search size={17} color={colors.muted} />
            <TextInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="Quán cà phê, thư viện, coworking…"
              placeholderTextColor={colors.muted}
              returnKeyType="search"
              onSubmitEditing={searchNow}
              accessibilityLabel="Từ khóa tìm địa điểm"
              testID="home-search-input"
              style={styles.searchInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tìm ngay"
              testID="home-search-go"
              style={({ pressed }) => [styles.searchGo, pressed && styles.pressed]}
              onPress={searchNow}
            >
              <AppText variant="caption" style={styles.searchGoText}>Tìm ngay</AppText>
            </Pressable>
          </View>
        </View>
      </Pressable>

      {/* Visual category pills with icons */}
      {categories.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {categories.map(cat => {
            const Icon = CATEGORY_ICON[cat.code as PlaceCategory] ?? Compass;
            return (
              <Pressable
                key={cat.id}
                accessibilityRole="button"
                accessibilityLabel={cat.name}
                style={({ pressed }) => [styles.catPill, pressed && styles.pressed]}
                onPress={() => openCategory(cat.code)}
              >
                <Icon size={15} color={colors.primary} />
                <AppText variant="caption" style={styles.catPillText}>{cat.name}</AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Compact 3-column shortcut row */}
      <View style={styles.shortcutRow}>
        {shortcuts.map(({ route, title, Icon }) => (
          <Pressable
            key={route}
            accessibilityRole="button"
            accessibilityLabel={title}
            onPress={() => navigation.navigate(route)}
            style={({ pressed }) => [styles.shortcutTile, pressed && styles.pressed]}
          >
            <View style={styles.shortcutIcon}>
              <Icon size={19} color={colors.primary} />
            </View>
            <AppText variant="caption" style={styles.shortcutLabel} numberOfLines={1}>
              {title}
            </AppText>
          </Pressable>
        ))}
      </View>

      {homeQuery.isPending && <LoadingState label="Đang gợi ý không gian học tập…" />}
      {homeQuery.isError && (
        <ErrorState
          message={homeQuery.error?.message ?? 'Chưa tải được danh sách địa điểm gợi ý.'}
          onRetry={() => homeQuery.refetch()}
        />
      )}
      {homeQuery.data && (
        <>
          {renderSection(
            'Gần bạn',
            homeQuery.data.nearby,
            () => {
              void refreshCurrentLocation({ silent: false, activateNearMe: true });
              navigation.navigate('Explore');
            },
          )}
          {renderSection(
            'Đánh giá cao',
            homeQuery.data.topRated,
            () => {
              patchFilters({ nearMe: false, sort: 'RATING' });
              navigation.navigate('Explore');
            },
          )}
          {renderSection(
            'Địa điểm mới mở',
            homeQuery.data.recentlyUpdated,
            () => {
              patchFilters({ nearMe: false, sort: 'NEWEST' });
              navigation.navigate('Explore');
            },
          )}
        </>
      )}

      {/* Compact contribute card */}
      <Card style={styles.contributeCard}>
        <View style={styles.contributeRow}>
          <Image
            source={CATEGORY_COVER_ASSET.LIBRARY}
            style={styles.contributeThumb}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
          <View style={styles.contributeCopy}>
            <AppText variant="label" style={styles.contributeTitle}>Biết góc học hay?</AppText>
            <AppText variant="caption" muted>Chia sẻ quán quen lên bản đồ StudySpace.</AppText>
          </View>
        </View>
        <Button
          variant="secondary"
          title="Đề xuất địa điểm mới"
          onPress={() =>
            requireAuth({
              reason: 'Đăng nhập để đề xuất địa điểm học tập mới.',
              action: () => open({ name: 'suggestion-create' }),
            })
          }
        />
      </Card>

      <View style={styles.iconKeep} accessible={false}>
        <PlusCircle size={1} color="transparent" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: { padding: 16, gap: 16, paddingBottom: 28 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandBlock: { flex: 1, gap: 4 },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#16A34A' },
  locateBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateBtnBusy: { opacity: 0.5 },
  kicker: { color: colors.primary, fontWeight: '600', fontSize: 12, flexShrink: 1 },
  heroBanner: {
    height: 152,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.primary,
    elevation: 2,
    shadowColor: '#10241C',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  heroImage: { width: '100%', height: '100%' },
  heroOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(18, 42, 34, 0.42)',
    padding: 14,
    justifyContent: 'space-between',
  },
  heroTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  searchPill: {
    height: 44,
    paddingLeft: 14,
    paddingRight: 6,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: radii.pill,
  },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 13, color: colors.ink },
  searchGo: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchGoText: { color: colors.surface, fontWeight: '700' },
  chips: { gap: 8, paddingVertical: 2 },
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catPillText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  shortcutRow: { flexDirection: 'row', gap: 10 },
  shortcutTile: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  shortcutIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
  },
  shortcutLabel: { color: colors.ink, fontWeight: '600', fontSize: 12 },
  sectionBlock: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 17 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  seeAllText: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  horizontalList: { gap: 12, paddingVertical: 2 },
  grow: { flex: 1 },
  contributeCard: {
    backgroundColor: colors.primarySoft,
    borderRadius: 18,
    padding: 14,
    gap: 12,
  },
  contributeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  contributeThumb: { width: 64, height: 52, borderRadius: 12, backgroundColor: colors.surface },
  contributeCopy: { flex: 1, gap: 2 },
  contributeTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  pressed: { opacity: 0.8 },
  iconKeep: { height: 0, overflow: 'hidden' },
});
