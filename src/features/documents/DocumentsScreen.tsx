import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthGate } from '../../shared/auth/AuthGate';
import { usePagedQuery } from '../../shared/query';
import { AppText, Button, Card, PagedList, TextField } from '../../shared/ui';
import { useModal } from '../../navigation/ModalCoordinator';
import { AuthorLine, ChipRow, SubjectChips, formatSize, styles, useStickyPaged } from '../community/shared';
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
  const activeFilters = Object.keys(filters).length;

  const header = (
    <View style={styles.header}>
      <View style={styles.heading}>
        <AppText variant="caption" style={styles.kicker}>STUDYSPACE / TÀI LIỆU</AppText>
        <AppText variant="title">Kho tài liệu</AppText>
        <AppText muted>Tìm tài liệu học tập đã được kiểm duyệt.</AppText>
      </View>
      <View style={styles.actions}>
        <Button
          title="Chia sẻ tài liệu"
          onPress={() => requireAuth({
            reason: 'Đăng nhập để chia sẻ tài liệu học tập.',
            action: () => open({ name: 'document-editor' }),
          })}
        />
        <Button
          variant="secondary"
          title="Tài liệu của tôi"
          onPress={() => requireAuth({
            reason: 'Đăng nhập để xem tài liệu bạn đã chia sẻ.',
            action: () => open({ name: 'feature', feature: 'my-documents' }),
          })}
        />
      </View>
      <Button
        variant="ghost"
        title={filtersOpen ? 'Ẩn bộ lọc' : `Lọc tài liệu${activeFilters ? ` (${activeFilters})` : ''}`}
        onPress={() => setFiltersOpen(value => !value)}
      />
      {filtersOpen && (
        // U37 — Lọc tài liệu: subject (TV2 taxonomy), category, format, sort.
        <View style={styles.panel}>
          <TextField label="Tìm kiếm" value={q} onChangeText={setQ} maxLength={100} placeholder="Tên, mô tả tài liệu" />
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
            <Button
              title="Xóa bộ lọc"
              variant="ghost"
              onPress={() => { setQ(''); setCategory(''); setSubjectId(''); setFormat(''); setSort(''); }}
            />
          )}
        </View>
      )}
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
        renderItem={document => (
          <Card>
            <AppText variant="heading">{document.title}</AppText>
            <AuthorLine author={document.author} date={document.createdAt} extra={`${document.category} · ${document.format} · ${formatSize(document.sizeBytes)}`} />
            {!!document.description && <AppText numberOfLines={3}>{document.description}</AppText>}
            <AppText variant="caption" muted>{document.downloadsCount ?? 0} lượt tải</AppText>
            <View style={styles.actions}>
              <Button title="Chi tiết" variant="secondary" onPress={() => open({ name: 'document-detail', documentId: document.id })} />
              <Button
                title="Báo cáo"
                variant="ghost"
                onPress={() => requireAuth({
                  reason: 'Đăng nhập để gửi báo cáo nội dung.',
                  action: () => open({ name: 'report-content', targetType: 'DOCUMENT', targetId: document.id }),
                })}
              />
            </View>
          </Card>
        )}
        emptyTitle={activeFilters ? 'Không có tài liệu phù hợp' : 'Chưa có tài liệu'}
        emptyDescription={activeFilters ? 'Thử bỏ bớt bộ lọc.' : 'Tài liệu đã được duyệt sẽ xuất hiện ở đây.'}
      />
    </SafeAreaView>
  );
}
