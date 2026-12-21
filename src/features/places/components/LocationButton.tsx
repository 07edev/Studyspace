import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { useModal } from '../../../navigation/ModalCoordinator';
import { colors } from '../../../shared/theme/tokens';
import { AppText } from '../../../shared/ui';
import { useExplore } from '../ExploreContext';

type Props = {
  /** Shown while no area has been chosen. */
  placeholder: string;
  accessibilityLabel?: string;
};

// Shows the current search area and opens the area picker (U09).
export function LocationButton({ placeholder, accessibilityLabel = 'Chọn khu vực' }: Props) {
  const { location } = useExplore();
  const { open } = useModal();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.button}
      onPress={() => open({ name: 'location-picker' })}
    >
      <MapPin size={15} color={colors.primary} />
      <AppText variant="caption" style={styles.text}>
        {location.wardName
          ? `${location.wardName}, ${location.provinceName}`
          : location.provinceName ?? placeholder}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  text: { color: colors.primary, fontWeight: '600' },
});
