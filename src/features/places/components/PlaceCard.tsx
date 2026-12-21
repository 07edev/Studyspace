import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Heart, MapPin, Star } from 'lucide-react-native';
import type { Place } from '../../../shared/contracts/places';
import { colors, radii } from '../../../shared/theme/tokens';
import { AppText } from '../../../shared/ui';
import { formatAddress, formatDistance, formatPriceRange, PLACE_CATEGORY_LABEL } from '../placeLabels';
import { formatAmenityLabel, resolvePlaceCoverSource } from '../placeVisuals';

export function PlaceCard({
  place,
  onPress,
  compact = false,
  trailing,
}: {
  place: Place;
  onPress: () => void;
  compact?: boolean;
  trailing?: React.ReactNode;
}) {
  const coverSource = resolvePlaceCoverSource(place);
  const dist = formatDistance(place.distanceMeters);
  const visibleAmenities = place.amenities.slice(0, 3).map(formatAmenityLabel);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Xem địa điểm ${place.name}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        compact && styles.compact,
        pressed && styles.pressed,
      ]}
    >
      <View style={compact ? styles.mediaCompact : styles.media}>
        <Image
          source={coverSource}
          style={styles.image}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
        <View style={styles.scrim} />

        {/* Top floating badges */}
        <View style={styles.overlayTop}>
          <View style={styles.catBadge}>
            <AppText variant="caption" style={styles.catBadgeText}>
              {PLACE_CATEGORY_LABEL[place.category]}
            </AppText>
          </View>
          <View style={styles.overlayTopRight}>
            {place.openNow !== undefined && (
              <View style={[styles.statusBadge, place.openNow ? styles.statusOpen : styles.statusClosed]}>
                <View style={[styles.dot, place.openNow ? styles.dotOpen : styles.dotClosed]} />
                <AppText variant="caption" style={place.openNow ? styles.statusOpenText : styles.statusClosedText}>
                  {place.openNow ? 'Đang mở' : 'Đóng cửa'}
                </AppText>
              </View>
            )}
            {place.isFavorite && (
              <View style={styles.heartBadge}>
                <Heart size={14} color={colors.error} fill={colors.error} />
              </View>
            )}
          </View>
        </View>

        {/* Bottom-left floating distance pill */}
        {dist ? (
          <View style={styles.distBadge}>
            <AppText variant="caption" style={styles.distText}>
              {dist}
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={compact ? styles.bodyCompact : styles.body}>
        <View style={styles.titleRow}>
          <AppText variant="label" numberOfLines={1} style={styles.title}>
            {place.name}
          </AppText>
          <View style={styles.ratingPill}>
            <Star size={12} color={colors.primary} fill={colors.primary} />
            <AppText variant="caption" style={styles.ratingText}>
              {place.ratingCount > 0 ? `${place.ratingAverage.toFixed(1)} (${place.ratingCount})` : 'Mới'}
            </AppText>
          </View>
        </View>

        <View style={styles.addrRow}>
          <MapPin size={13} color={colors.muted} />
          <AppText variant="caption" muted numberOfLines={1} style={styles.grow}>
            {formatAddress(place.address)}
          </AppText>
        </View>

        {!compact && (place.price || visibleAmenities.length > 0) && (
          <View style={styles.metaRow}>
            {visibleAmenities.map(label => (
              <View key={label} style={styles.amenityTag}>
                <AppText variant="caption" style={styles.amenityText}>
                  {label}
                </AppText>
              </View>
            ))}
            {place.price && (
              <AppText variant="caption" muted numberOfLines={1} style={styles.priceText}>
                {formatPriceRange(place.price)}
              </AppText>
            )}
          </View>
        )}

        {trailing}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#10241C',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  compact: { width: 244 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  media: { width: '100%', height: 146, backgroundColor: colors.primarySoft, position: 'relative' },
  mediaCompact: { width: '100%', height: 118, backgroundColor: colors.primarySoft, position: 'relative' },
  image: { width: '100%', height: '100%' },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(14, 30, 24, 0.14)',
  },
  overlayTop: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  overlayTopRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  catBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  catBadgeText: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  statusOpen: {
    backgroundColor: 'rgba(220, 252, 231, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(22, 163, 74, 0.35)',
  },
  statusClosed: {
    backgroundColor: 'rgba(254, 226, 226, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.32)',
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotOpen: { backgroundColor: '#16A34A' },
  dotClosed: { backgroundColor: '#DC2626' },
  statusOpenText: { color: '#15803D', fontSize: 11, fontWeight: '700' },
  statusClosedText: { color: '#B91C1C', fontSize: 11, fontWeight: '700' },
  heartBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  distBadge: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    backgroundColor: 'rgba(24, 46, 40, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  distText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  body: { paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  bodyCompact: { paddingHorizontal: 12, paddingVertical: 10, gap: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  ratingText: { color: colors.primary, fontSize: 11, fontWeight: '700' },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  amenityTag: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  amenityText: { color: colors.muted, fontSize: 11 },
  priceText: { fontSize: 12, marginLeft: 'auto' },
  grow: { flex: 1 },
});
