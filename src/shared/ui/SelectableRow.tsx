import React, { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { colors, radii } from '../theme/tokens';
import { AppText } from './AppText';

type Props = {
  label: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  /** radio: pick one; checkbox: pick many; button: the press also moves to another step. */
  role?: 'button' | 'radio' | 'checkbox';
  disabled?: boolean;
  /** Replaces the default tick on the right (a chevron, a lock...). */
  trailing?: ReactNode;
};

// A bordered row in a list of choices, highlighted when selected. For menus use MenuRow.
export function SelectableRow({
  label,
  description,
  selected,
  onPress,
  role = 'button',
  disabled = false,
  trailing,
}: Props) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'checkbox' ? { checked: selected, disabled } : { selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, selected && styles.selected, disabled && styles.disabled]}
    >
      <View style={styles.text}>
        <AppText variant="label">{label}</AppText>
        {description ? (
          <AppText variant="caption" muted>
            {description}
          </AppText>
        ) : null}
      </View>
      {trailing ?? (selected ? <Check size={18} color={colors.primary} /> : null)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  disabled: { opacity: 0.55 },
  text: { flex: 1 },
});
