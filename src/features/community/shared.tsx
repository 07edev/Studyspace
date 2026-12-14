import { useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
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
export const formatSize = (bytes: number) =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.ceil(bytes / 1000))} KB`;

export function AuthorLine({ author, date, extra }: { author?: PublicAuthor; date: string; extra?: string }) {
  return (
    <AppText variant="caption" muted>
      {author?.displayName ?? 'Người dùng StudySpace'} · {formatDate(date)}{extra ? ` · ${extra}` : ''}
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stack: { gap: 16 },
  multiline: { minHeight: 140, textAlignVertical: 'top' },
  unread: { borderColor: colors.primary },
  postImage: { width: '100%', height: 220, borderRadius: 16, backgroundColor: colors.primarySoft },
  replyGroup: { gap: 12, paddingLeft: 12 },
  chipGroup: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  panel: { gap: 12, padding: 12, borderRadius: 16, backgroundColor: colors.primarySoft },
  notice: { color: colors.error },
});
