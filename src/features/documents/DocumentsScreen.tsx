import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MoreHorizontal, Plus } from 'lucide-react-native';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import { queryKeys, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, PagedList, TextField, useConfirm, useToast } from '../../shared/ui';
import { useModal } from '../../navigation/ModalCoordinator';
import { colors } from '../../shared/theme/tokens';
import {
  AuthorLine,
  ActionSheet,
  ChipRow,
  FilterModal,
  SearchFilterBar,
  SubjectChips,
  formatSize,
  styles,
  useStickyPaged,
} from '../community/shared';
import { NotificationBell } from '../community/NotificationBell';
import { tv3Keys, type DocumentFormat, type DocumentItem } from '../community/types';

const FORMATS: { value: DocumentFormat | ''; label: string }[] = [
  { value: '', label: 'Tất cả' },
  { value: 'PDF', label: 'PDF' },
  { value: 'DOCX', label: 'Word' },
  { value: 'PPTX', label: 'PowerPoint' },
  { value: 'XLSX', label: 'Excel' },
  { value: 'TXT', label: 'Văn bản' },
];

// USR-23 — Tài liệu: approved public documents; U37 filter panel; uploads need an account.
export function DocumentsScreen() {
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [format, setFormat] = useState<DocumentFormat | ''>('');
  const [sort, setSort] = useState<'POPULAR' | ''>('');
  const filters = {
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(category.trim() ? { category: category.trim() } : {}),
    ...(subjectId ? { subjectId } : {}),
    ...(format ? { format } : {}),
    ...(sort ? { sort } : {}),
  };
  const docs = useStickyPaged(usePagedQuery<DocumentItem>(tv3Keys.documents(filters), '/documents', filters, { authenticated: false }));
  const activeFilters = Object.keys(filters).filter(key => key !== 'q').length;

  const header = (
    <View style={styles.header}>
      <View style={styles.rowBetween}>
        <View style={styles.heading}>
          <AppText variant="caption" style={styles.kicker}>STUDYSPACE / TÀI LIỆU</AppText>
          <AppText variant="title">Kho tài liệu</AppText>
        </View>
        <NotificationBell />
      </View>
      <SearchFilterBar
        value={q}
        onChange={setQ}
        onFilter={() => setFiltersOpen(true)}
        placeholder="Tìm tài liệu, mô tả…"
        filterActive={activeFilters > 0}
      />
      <FilterModal visible={filtersOpen} title="Bộ lọc tài liệu" onClose={() => setFiltersOpen(false)}>
          <TextField label="Danh mục" value={category} onChangeText={setCategory} maxLength={80} />
          <SubjectChips value={subjectId} onChange={setSubjectId} />
          <ChipRow<DocumentFormat> label="Định dạng" value={format} options={FORMATS} onChange={setFormat} />
          <ChipRow<'POPULAR'>
            label="Sắp xếp"
            value={sort}
            options={[{ value: '', label: 'Mới nhất' }, { value: 'POPULAR', label: 'Nhiều lượt tải' }]}
            onChange={setSort}
          />
          {activeFilters > 0 && (
            <Button title="Xóa bộ lọc" variant="ghost" onPress={() => { setCategory(''); setSubjectId(''); setFormat(''); setSort(''); }} />
          )}
      </FilterModal>
      {docs.failed && (
        <View style={styles.actions}>
          <AppText style={styles.notice}>{docs.error?.message ?? 'Chưa tải được tài liệu.'}</AppText>
          <Button title="Thử lại" variant="secondary" onPress={docs.retry} />
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <PagedList
        query={docs}
        header={header}
        keyExtractor={document => document.id}
        renderItem={document => <DocumentCard document={document} />}
        emptyTitle={activeFilters ? 'Không có tài liệu phù hợp' : 'Chưa có tài liệu'}
        emptyDescription={activeFilters ? 'Thử bỏ bớt bộ lọc.' : 'Tài liệu đã được duyệt sẽ xuất hiện ở đây.'}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chia sẻ tài liệu"
        style={styles.fab}
        onPress={() => requireAuth({
          reason: 'Đăng nhập để chia sẻ tài liệu học tập.',
          action: () => open({ name: 'document-editor' }),
        })}
      >
        <Plus size={26} color={colors.surface} />
      </Pressable>
    </SafeAreaView>
  );
}

function DocumentCard({ document }: { document: DocumentItem }) {
  const { open } = useModal();
  const { requireAuth } = useAuthGate();
  const session = useSession();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const mine = session.status === 'authenticated' && session.user?.id === document.author?.id;

  const remove = async () => {
    if (!await confirm({
      title: 'Xóa tài liệu?',
      message: 'Tài liệu sẽ không còn hiển thị.',
      confirmLabel: 'Xóa',
      destructive: true,
    })) return;
    try {
      await manager.request(`/documents/${document.id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      toast('Đã xóa tài liệu.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Chưa thể xóa tài liệu.');
    }
  };

  // The whole card opens "Chi tiết tài liệu"; only the "…" button opens the options instead.
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Xem chi tiết tài liệu ${document.title}`}
        testID={`document-card-${document.id}`}
        onPress={() => open({ name: 'document-detail', documentId: document.id })}
        style={({ pressed }) => pressed && local.pressed}
      >
        <Card style={local.card}>
          <View style={local.titleRow}>
            <AppText variant="heading" style={styles.grow} numberOfLines={2}>{document.title}</AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tùy chọn tài liệu"
              hitSlop={8}
              style={local.dots}
              onPress={() => setOptionsOpen(true)}
            >
              <MoreHorizontal size={22} color={colors.muted} />
            </Pressable>
          </View>
          <AuthorLine author={document.author} date={document.createdAt} extra={`${document.category} · ${document.format} · ${formatSize(document.sizeBytes)}`} />
          {!!document.description && <AppText numberOfLines={2}>{document.description}</AppText>}
          <AppText variant="caption" muted>{document.downloadsCount ?? 0} lượt tải</AppText>
        </Card>
      </Pressable>
      <ActionSheet
        visible={optionsOpen}
        title="Tùy chọn tài liệu"
        onClose={() => setOptionsOpen(false)}
        items={mine
          ? [
              { label: 'Chỉnh sửa', onPress: () => open({ name: 'document-editor', documentId: document.id }) },
              { label: 'Xóa tài liệu', onPress: () => remove(), destructive: true },
            ]
          : [{
              label: 'Báo cáo',
              onPress: () => requireAuth({
                reason: 'Đăng nhập để gửi báo cáo nội dung.',
                action: () => open({ name: 'report-content', targetType: 'DOCUMENT', targetId: document.id }),
              }),
            }]}
      />
    </>
  );
}

const local = StyleSheet.create({
  card: { paddingVertical: 14, paddingHorizontal: 16, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dots: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  pressed: { opacity: 0.75 },
});
