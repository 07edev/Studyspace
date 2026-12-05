import React, { useId, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Check, ChevronDown, Search } from 'lucide-react-native';
import { colors, radii } from '../theme/tokens';
import { AppText } from './AppText';

export type SelectOption<T extends string = string> = { value: T; label: string };

type Props<T extends string> = {
  label: string;
  value: T | undefined;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
};

const stripDiacritics = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Chọn một mục',
  searchPlaceholder = 'Tìm nhanh...',
  error,
  hint,
  disabled,
}: Props<T>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find(option => option.value === value);
  const showSearch = options.length > 8;
  const filtered = useMemo(() => {
    const q = stripDiacritics(query.trim());
    if (!q) {
      return options;
    }
    return options.filter(opt => stripDiacritics(opt.label).includes(q));
  }, [options, query]);

  return (
    <View style={styles.group}>
      <AppText nativeID={id} variant="label">
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={selected ? `Đang chọn ${selected.label}` : placeholder}
        accessibilityState={{ expanded: open, disabled: !!disabled }}
        disabled={disabled}
        onPress={() => {
          setOpen(prev => {
            if (prev) {
              setQuery('');
            }
            return !prev;
          });
        }}
        style={[styles.field, !!error && styles.invalid, disabled && styles.disabled]}
      >
        <AppText style={[styles.grow, !selected && styles.placeholder]} numberOfLines={1}>
          {selected?.label ?? placeholder}
        </AppText>
        <ChevronDown size={18} color={colors.muted} />
      </Pressable>
      {open && (
        <View style={styles.list} accessibilityRole="radiogroup">
          {showSearch && (
            <View style={styles.searchRow}>
              <Search size={15} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={searchPlaceholder}
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                autoCorrect={false}
              />
            </View>
          )}
          <ScrollView style={showSearch ? styles.scroll : undefined} nestedScrollEnabled>
            {filtered.map(option => {
              const active = option.value === value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  style={[styles.option, active && styles.optionOn]}
                  onPress={() => {
                    onChange(option.value);
                    setQuery('');
                    setOpen(false);
                  }}
                >
                  <AppText style={styles.grow}>{option.label}</AppText>
                  {active && <Check size={18} color={colors.primary} />}
                </Pressable>
              );
            })}
            {filtered.length === 0 && (
              <View style={styles.empty}>
                <AppText variant="caption" muted>
                  Không tìm thấy mục phù hợp.
                </AppText>
              </View>
            )}
          </ScrollView>
        </View>
      )}
      {error ? (
        <AppText accessibilityLiveRegion="polite" variant="caption" style={styles.error}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  field: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
  },
  invalid: { borderColor: colors.error },
  disabled: { opacity: 0.5 },
  grow: { flex: 1 },
  placeholder: { color: colors.muted },
  list: {
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
  },
  searchInput: {
    flex: 1,
    minHeight: 42,
    fontSize: 14,
    color: colors.ink,
    paddingVertical: 0,
  },
  scroll: { maxHeight: 240 },
  option: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  optionOn: { backgroundColor: colors.primarySoft },
  empty: { padding: 14 },
  error: { color: colors.error },
});
