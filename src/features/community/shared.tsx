import { useRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Search, SlidersHorizontal, X } from 'lucide-react-native';
import { ApiError } from '../../shared/api/client';
import { useApiQuery, type PagedQuery } from '../../shared/query';
import { colors } from '../../shared/theme/tokens';
import { AppText, Button, Chip, EmptyState } from '../../shared/ui';
import { tv3Keys, type PublicAuthor } from './types';

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Chưa thể thực hiện. Vui lòng thử lại.';

/** First 422 detail for `field`, so the form can show it next to the input. */
export const fieldError = (error: unknown, field: string) =>
  error instanceof ApiError ? error.details.find(detail => detail.field === field)?.message : undefined;

export const formatDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN');
const pad = (value: number) => String(value).padStart(2, '0');
/** "10:32 · 22/12/2026" in the phone's time zone (no Intl: Hermes builds may lack it). */
export const formatDateTime = (iso: string) => {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())} · ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
};
export const formatSize = (bytes: number) =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.ceil(bytes / 1000))} KB`;

export function AuthorLine({
  author, date, extra, withTime,
}: { author?: PublicAuthor; date: string; extra?: string; withTime?: boolean }) {
  return (
    <AppText variant="caption" muted>
      {author?.displayName ?? 'Người dùng StudySpace'} · {withTime ? formatDateTime(date) : formatDate(date)}{extra ? ` · ${extra}` : ''}
    </AppText>
  );
}

/** One-row chip picker used by the filter panels (U28, U37). */
export function ChipRow<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T | ''; options: { value: T | ''; label: string }[]; onChange: (value: T | '') => void }) {
  return (
    <View style={styles.chipGroup}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.chips}>
        {options.map(option => (
          <Chip
            key={option.value || 'all'}
            label={option.label}
            selected={value === option.value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </View>
    </View>
  );
}

export function SearchFilterBar({
  value,
  onChange,
  onFilter,
  placeholder,
  filterActive,
}: {
  value: string;
  onChange: (value: string) => void;
  onFilter: () => void;
  placeholder: string;
  filterActive?: boolean;
}) {
  return (
    <View style={styles.searchRow}>
      <View style={styles.searchBox}>
        <Search size={18} color={colors.muted} />
        <TextInput
          accessibilityLabel="Tìm kiếm"
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          returnKeyType="search"
        />
        {!!value && (
          <Pressable accessibilityRole="button" accessibilityLabel="Xóa từ khóa" onPress={() => onChange('')} style={styles.clear}>
            <X size={16} color={colors.muted} />
          </Pressable>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Mở bộ lọc"
        accessibilityState={{ selected: filterActive }}
        style={[styles.filterButton, filterActive && styles.filterButtonActive]}
        onPress={onFilter}
      >
        <SlidersHorizontal size={20} color={filterActive ? colors.surface : colors.primary} />
      </Pressable>
    </View>
  );
}

export function FilterModal({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.filterOverlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng bộ lọc" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.filterSheet}>
          <View style={styles.filterHeader}>
            <AppText variant="heading">{title}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={onClose} style={styles.filterClose}>
              <X size={22} color={colors.ink} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.filterContent}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export type ActionSheetItem = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
};

export function ActionSheet({
  visible,
  title,
  items,
  onClose,
}: {
  visible: boolean;
  title?: string;
  items: ActionSheetItem[];
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.actionOverlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.actionSheet}>
          {!!title && <AppText variant="heading">{title}</AppText>}
          {items.map(item => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={[styles.actionItem, item.destructive && styles.actionDestructive]}
              onPress={() => {
                onClose();
                item.onPress();
              }}
            >
              <AppText style={item.destructive ? styles.actionDestructiveText : undefined}>{item.label}</AppText>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

/**
 * Subjects from TV2's taxonomy (GET /taxonomies/subjects). While TV2 has not delivered it, the
 * picker simply does not appear: the app never invents a local subject list.
 */
export function SubjectChips({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const subjects = useApiQuery<{ items: { id: string; name: string }[] }>(
    tv3Keys.subjects,
    '/taxonomies/subjects?limit=30',
    { authenticated: false, staleTime: 10 * 60_000 },
  );
  if (!subjects.data?.items.length) return null;
  return (
    <ChipRow
      label="Môn học"
      value={value}
      options={[{ value: '', label: 'Tất cả' }, ...subjects.data.items.map(item => ({ value: item.id, label: item.name }))]}
      onChange={next => onChange(next)}
    />
  );
}

/**
 * TV1's PagedList replaces the whole list (header included) by a spinner or an error while a NEW
 * query key loads, which would close the filter panel on every change. This keeps the last result
 * on screen while the next filter loads, and turns an error into an empty list so the header and
 * filters stay usable; `failed` tells the screen to show its own retry line.
 */
export function useStickyPaged<T>(query: PagedQuery<T>): PagedQuery<T> & { failed: boolean } {
  const last = useRef<PagedQuery<T> | null>(null);
  if (query.status === 'success') last.current = query;
  if (query.status === 'loading' && last.current) {
    return { ...last.current, isRefreshing: true, failed: false };
  }
  if (query.status === 'error' && last.current) {
    return { ...query, status: 'success', items: [], hasNext: false, failed: true };
  }
  return { ...query, failed: false };
}

/** Paged list inside a modal (the modal already scrolls). */
export function ModalList<T>({
  query, renderItem, header, emptyTitle, emptyDescription,
}: {
  query: PagedQuery<T>;
  renderItem: (item: T) => ReactNode;
  header?: ReactNode;
  emptyTitle: string;
  emptyDescription: string;
}) {
  let body: ReactNode;
  if (query.status === 'loading') {
    body = <EmptyState title="Đang tải" description="Vui lòng đợi trong giây lát." />;
  } else if (query.status === 'error') {
    body = (
      <EmptyState
        title="Chưa thể tải nội dung"
        description={query.error?.message ?? 'Đã xảy ra lỗi.'}
        action={{ label: 'Thử lại', onPress: query.retry }}
      />
    );
  } else if (query.items.length === 0) {
    body = <EmptyState title={emptyTitle} description={emptyDescription} />;
  } else {
    body = (
      <>
        {query.items.map((item, index) => {
          const key = typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string'
            ? item.id
            : String(index);
          return <View key={key}>{renderItem(item)}</View>;
        })}
        {query.hasNext && (
          <Button title="Tải thêm" variant="secondary" loading={query.isFetchingNext} onPress={query.fetchNext} />
        )}
      </>
    );
  }
  return (
    <View style={styles.stack}>
      {header}
      {body}
    </View>
  );
}

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { gap: 12, paddingBottom: 8 },
  heading: { gap: 8 },
  kicker: { color: colors.primary, fontWeight: '700', letterSpacing: 0.6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stack: { gap: 16 },
  fullPage: { flex: 1, padding: 24, gap: 16 },
  multiline: { minHeight: 140, textAlignVertical: 'top' },
  unread: { borderColor: colors.primary },
  postImage: { width: '100%', height: 220, borderRadius: 16, backgroundColor: colors.primarySoft },
  replyGroup: { gap: 12, paddingLeft: 12 },
  chipGroup: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  panel: { gap: 12, padding: 12, borderRadius: 16, backgroundColor: colors.primarySoft },
  notice: { color: colors.error },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  unreadDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.error,
  },
  composer: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  metricButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  replyLink: { color: colors.primary, fontWeight: '600' },
  mediaPickerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mediaStrip: { gap: 12, paddingVertical: 4 },
  readyMedia: { width: 112, height: 112, backgroundColor: colors.primarySoft },
  readyMediaPlaceholder: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  fab: {
    position: 'absolute',
    right: 24,
    bottom: 24,
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    backgroundColor: colors.primary,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 5,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchBox: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, color: colors.ink, paddingVertical: 10 },
  clear: { padding: 5 },
  filterButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterButtonActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  filterSheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.surface,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  filterHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  filterClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  filterContent: { gap: 16, paddingTop: 18, paddingBottom: 8 },
  actionOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  actionSheet: {
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.surface,
  },
  actionItem: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
  },
  actionDestructive: { backgroundColor: '#fee2e2' },
  actionDestructiveText: { color: colors.error, fontWeight: '700' },
});
