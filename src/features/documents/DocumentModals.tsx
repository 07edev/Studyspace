import { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { ApiError } from '../../shared/api/client';
import { resolveApiUrl } from '../../shared/config';
import { useSession, useSessionManager } from '../../shared/auth/AuthProvider';
import { queryKeys, useApiQuery, usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, Checkbox, EmptyState, TextField, UploadPicker, useConfirm, useToast } from '../../shared/ui';
import { createFileUploader } from '../../shared/upload/fileUploader';
import { DOCUMENT_RULES } from '../../shared/upload/types';
import { useModal } from '../../navigation/ModalCoordinator';
import { AuthorLine, ChipRow, ModalList, errorMessage, fieldError, formatDate, formatSize, styles } from '../community/shared';
import { DOCUMENT_STATUS_LABEL, tv3Keys, type DocumentItem, type DocumentStatus, type FileAccess } from '../community/types';

// U38 chi tiết tài liệu · U39 xem trước · U44 chi tiết kết quả kiểm duyệt (owner)
export function DocumentDetailModal({ documentId }: { documentId: string }) {
  const session = useSession();
  const signedIn = session.status === 'authenticated';
  const query = useApiQuery<DocumentItem>(queryKeys.documents.detail(documentId), `/documents/${documentId}`, { authenticated: signedIn });
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<'preview' | 'download'>();
  const [previewNote, setPreviewNote] = useState<string>();

  const openAccess = async (kind: 'preview' | 'download') => {
    setBusy(kind);
    setPreviewNote(undefined);
    try {
      const path = `/documents/${documentId}/${kind}-access`;
      const options = { method: kind === 'preview' ? 'GET' as const : 'POST' as const };
      const access = signedIn
        ? await manager.request<FileAccess>(path, options)
        : await manager.publicRequest<FileAccess>(path, options);
      // Dev file storage answers a path ("/api/v1/files/local/..."); Android can only open a full URL.
      await Linking.openURL(resolveApiUrl(access.url));
      if (kind === 'download') await queryClient.invalidateQueries({ queryKey: queryKeys.documents.detail(documentId) });
    } catch (error) {
      // U39: 415 falls back to downloading instead of failing silently.
      if (error instanceof ApiError && error.code === 'PREVIEW_UNSUPPORTED') {
        setPreviewNote('Định dạng này chưa hỗ trợ xem trước. Bạn có thể tải xuống để xem.');
      } else {
        toast(errorMessage(error));
      }
    } finally {
      setBusy(undefined);
    }
  };

  if (query.isPending) return <EmptyState title="Đang tải tài liệu" description="Vui lòng đợi trong giây lát." />;
  if (query.error || !query.data) {
    const hidden = query.error?.status === 403 || query.error?.status === 404;
    return (
      <EmptyState
        title={hidden ? 'Tài liệu chưa được công khai' : 'Chưa thể tải tài liệu'}
        description={hidden ? 'Tài liệu đang chờ duyệt, đã bị ẩn hoặc không tồn tại.' : query.error?.message ?? 'Đã xảy ra lỗi.'}
        action={hidden ? undefined : { label: 'Thử lại', onPress: () => query.refetch() }}
      />
    );
  }
  const doc = query.data;
  const mine = signedIn && session.user?.id === doc.author?.id;
  const accessible = doc.status === 'APPROVED' || mine;
  return (
    <View style={styles.stack}>
      <AppText variant="title">{doc.title}</AppText>
      <AuthorLine author={doc.author} date={doc.createdAt} extra={`${doc.category} · ${doc.format} · ${formatSize(doc.sizeBytes)}`} />
      {mine && <ModerationResult doc={doc} />}
      <AppText>{doc.description || 'Không có mô tả.'}</AppText>
      <AppText variant="caption" muted>{doc.viewsCount ?? 0} lượt xem · {doc.downloadsCount ?? 0} lượt tải</AppText>
      {accessible && doc.status !== 'HIDDEN' && (
        <>
          <Button title="Xem trước" variant="secondary" loading={busy === 'preview'} disabled={busy === 'download'} onPress={() => openAccess('preview')} />
          {previewNote && <AppText muted>{previewNote}</AppText>}
          <Button title="Tải xuống" loading={busy === 'download'} disabled={busy === 'preview'} onPress={() => openAccess('download')} />
        </>
      )}
    </View>
  );
}

// U44 — what the reviewer decided, shown to the owner only.
function ModerationResult({ doc }: { doc: DocumentItem }) {
  return (
    <Card>
      <AppText variant="label">Trạng thái kiểm duyệt</AppText>
      <AppText style={doc.status === 'REJECTED' || doc.status === 'HIDDEN' ? styles.notice : undefined}>
        {DOCUMENT_STATUS_LABEL[doc.status]}{doc.reviewedAt ? ` · ${formatDate(doc.reviewedAt)}` : ''}
      </AppText>
      {doc.status === 'PENDING' && <AppText muted>Tài liệu sẽ hiển thị công khai sau khi được quản trị viên duyệt.</AppText>}
      {!!doc.rejectionReason && <AppText>Lý do: {doc.rejectionReason}</AppText>}
    </Card>
  );
}

// U40 đăng tải · U41 kết quả kiểm tra tệp (UploadPicker shows scan state) · U42 xác nhận gửi
export function DocumentEditorModal({ documentId }: { documentId?: string }) {
  const { close, setDirty } = useModal();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const uploader = useMemo(() => createFileUploader(manager, 'DOCUMENT'), [manager]);
  const existing = useApiQuery<DocumentItem>(
    queryKeys.documents.detail(documentId ?? ''),
    `/documents/${documentId ?? ''}`,
    { enabled: !!documentId },
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [fileId, setFileId] = useState<string | null>(null);
  const [shareRightsConfirmed, setShareRightsConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [initial, setInitial] = useState<DocumentItem | null>(documentId ? null : {} as DocumentItem);

  useEffect(() => {
    if (documentId && existing.data && !initial) {
      setTitle(existing.data.title);
      setDescription(existing.data.description ?? '');
      setCategory(existing.data.category);
      setVisibility(existing.data.visibility);
      setFileId(existing.data.fileId ?? null);
      setShareRightsConfirmed(true);
      setInitial(existing.data);
    }
  }, [documentId, existing.data, initial]);

  const dirty = title !== '' || description !== '' || category !== '' || fileId !== null || shareRightsConfirmed;
  useEffect(() => setDirty(dirty), [dirty, setDirty]);
  const ready = !!fileId && title.trim().length >= 3 && category.trim().length >= 2 && shareRightsConfirmed;

  const submit = async () => {
    if (!ready || !fileId) return;
    // U42 — explicit confirmation before the document goes to review.
    const ok = await confirm({
      title: 'Gửi tài liệu để kiểm duyệt?',
      message: 'Bạn xác nhận có quyền chia sẻ tài liệu này. Tài liệu chỉ hiển thị sau khi được duyệt.',
      confirmLabel: 'Gửi',
    });
    if (!ok) return;
    setBusy(true);
    setError(undefined);
    try {
      await manager.request(documentId ? `/documents/${documentId}` : '/documents', {
        method: documentId ? 'PATCH' : 'POST',
        body: {
          title: title.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          category: category.trim(),
          fileId,
          visibility,
          shareRightsConfirmed,
        },
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      toast(documentId ? 'Đã cập nhật tài liệu.' : 'Tài liệu đã được gửi và đang chờ duyệt.');
      setDirty(false);
      close();
    } catch (caught) {
      setError(caught);
      if (!(caught instanceof ApiError) || caught.details.length === 0) toast(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (documentId && existing.isPending) {
    return <EmptyState title="Đang tải tài liệu" description="Vui lòng đợi trong giây lát." />;
  }
  if (documentId && (existing.error || !existing.data)) {
    return <EmptyState title="Chưa thể tải tài liệu" description={existing.error?.message ?? 'Tài liệu không khả dụng.'} />;
  }

  return (
    <View style={styles.stack}>
      <AppText muted>Tài liệu sẽ được kiểm duyệt trước khi xuất hiện công khai.</AppText>
      <UploadPicker
        label="Tệp tài liệu"
        uploader={uploader}
        rules={DOCUMENT_RULES}
        onChange={setFileId}
        hint="PDF, DOCX, PPTX, XLSX hoặc TXT; tối đa 20 MB. Tệp được quét an toàn trước khi dùng."
      />
      <TextField label="Tiêu đề" value={title} onChangeText={setTitle} maxLength={200} error={fieldError(error, 'title')} hint="Tối thiểu 3 ký tự." />
      <TextField label="Danh mục" value={category} onChangeText={setCategory} maxLength={80} error={fieldError(error, 'category')} hint="Ví dụ: Đề cương, Đề thi, Slide bài giảng." />
      <TextField label="Mô tả" value={description} onChangeText={setDescription} multiline maxLength={3000} style={styles.multiline} error={fieldError(error, 'description')} />
      <ChipRow<'PUBLIC' | 'PRIVATE'>
        label="Chế độ hiển thị"
        value={visibility}
        options={[{ value: 'PUBLIC', label: 'Công khai' }, { value: 'PRIVATE', label: 'Chỉ mình tôi' }]}
        onChange={next => setVisibility(next || 'PUBLIC')}
      />
      <Checkbox
        label="Tôi xác nhận có quyền chia sẻ tài liệu này"
        checked={shareRightsConfirmed}
        onChange={setShareRightsConfirmed}
      />
      {!!fieldError(error, 'shareRightsConfirmed') && <AppText style={styles.notice}>{fieldError(error, 'shareRightsConfirmed')}</AppText>}
      <Button title={documentId ? 'Lưu thay đổi' : 'Gửi kiểm duyệt'} loading={busy} disabled={!ready} onPress={() => submit()} />
      <Button title="Hủy" variant="ghost" onPress={close} />
    </View>
  );
}

// U43 — Tài liệu của tôi: status filter; tapping a row opens U38/U44.
export function MyDocumentsModal() {
  const { open } = useModal();
  const [status, setStatus] = useState<DocumentStatus | ''>('');
  const filters = status ? { status } : {};
  const docs = usePagedQuery<DocumentItem>(tv3Keys.myDocuments(filters), '/users/me/documents', filters);
  // Documents hidden by an admin only show under their own "Bị ẩn" chip.
  const visibleDocs = status === 'HIDDEN' ? docs : {
    ...docs,
    items: docs.items.filter(doc => doc.status !== 'HIDDEN'),
  };
  return (
    <View style={styles.fullPage}>
      <ModalList
        query={visibleDocs}
        header={(
          <ChipRow<DocumentStatus>
            label="Trạng thái"
            value={status}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'PENDING', label: 'Chờ duyệt' },
              { value: 'APPROVED', label: 'Đã duyệt' },
              { value: 'REJECTED', label: 'Bị từ chối' },
              { value: 'HIDDEN', label: 'Bị ẩn' },
            ]}
            onChange={setStatus}
          />
        )}
        renderItem={doc => (
          <Card>
            <AppText variant="heading">{doc.title}</AppText>
            <AppText variant="caption" muted>{doc.format} · {doc.category} · {formatDate(doc.createdAt)}</AppText>
            <AppText style={doc.status === 'REJECTED' || doc.status === 'HIDDEN' ? styles.notice : undefined}>
              {DOCUMENT_STATUS_LABEL[doc.status]}
            </AppText>
            {doc.status === 'HIDDEN' && !!doc.rejectionReason && <AppText>Lý do: {doc.rejectionReason}</AppText>}
            {doc.status === 'APPROVED' && <AppText variant="caption" muted>{doc.viewsCount ?? 0} lượt xem · {doc.downloadsCount ?? 0} lượt tải</AppText>}
            <Button
              title={doc.status === 'REJECTED' || doc.status === 'HIDDEN' ? 'Xem lý do' : 'Chi tiết'}
              variant="secondary"
              onPress={() => open({ name: 'document-detail', documentId: doc.id })}
            />
          </Card>
        )}
        emptyTitle={status === 'HIDDEN' ? 'Không có tài liệu bị ẩn' : 'Bạn chưa chia sẻ tài liệu'}
        emptyDescription={status === 'HIDDEN'
          ? 'Tài liệu bị quản trị viên ẩn sẽ hiển thị ở đây kèm lý do.'
          : 'Tài liệu đã gửi sẽ xuất hiện ở đây cùng trạng thái kiểm duyệt.'}
      />
    </View>
  );
}
