import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PermissionGate } from '../../auth/guards';
import { api, ApiError } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { queryKeys, useApiQuery, usePagedQuery } from '../../lib/query';
import {
  Button, Card, DataTable, EmptyState, ErrorState, LoadingState, Modal, ModalCancel, PageHeader, SelectField,
  TextArea, TextField, useSubmit, useToast, type Column,
} from '../../ui';
import {
  AuthorLabel, StatusBadge, TaxonomyFilter, compact, statusOptions, useDebounced, useRefreshOnConflict,
} from './common';
import { contentKeys, type AdminDocument, type FileAccess } from './types';

const FORMATS = ['PDF', 'DOCX', 'PPTX', 'XLSX', 'TXT'];
const sizeLabel = (bytes: number) =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;

// ---------------------------------------------------------------- ADM-18 Danh sách tài liệu

// `embedded`: shown inside the dashboard queue modal (TV1 ModalHost), which already has the title.
export function DocumentsAdminPage({ embedded, initialStatus = 'PENDING' }: { embedded?: boolean; initialStatus?: string }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [format, setFormat] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [majorId, setMajorId] = useState('');
  const [previewing, setPreviewing] = useState<AdminDocument>();
  const filters = compact({ q: useDebounced(q), status, format, subjectId, majorId });
  const list = usePagedQuery<AdminDocument>(queryKeys.documents.list(filters), '/admin/documents', filters);

  const columns: Column<AdminDocument>[] = [
    {
      key: 'document',
      header: 'Tài liệu',
      render: document => (
        <div>
          <strong>{document.title}</strong>
          <div className="muted">{document.category} · {document.format} · {sizeLabel(document.sizeBytes)}</div>
        </div>
      ),
    },
    { key: 'author', header: 'Người đăng', render: document => <AuthorLabel author={document.author} /> },
    { key: 'status', header: 'Trạng thái', render: document => <StatusBadge status={document.status} /> },
    { key: 'created', header: 'Ngày gửi', render: document => formatDateTime(document.createdAt) },
    {
      key: 'actions',
      header: '',
      render: document => (
        <div className="row-actions">
          {/* A41 from ADM-18: preview without leaving the queue. */}
          <Button variant="ghost" small onClick={() => setPreviewing(document)} aria-label={`Xem trước ${document.title}`}>
            Xem trước
          </Button>
          <Button variant="secondary" small onClick={() => navigate(`/documents/${document.id}`)}>
            {document.status === 'PENDING' ? 'Kiểm duyệt' : 'Chi tiết'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      {!embedded && <PageHeader title="Danh sách tài liệu" description="Hàng chờ kiểm duyệt và tra cứu tài liệu theo môn, ngành, định dạng." />}
      <Card>
        <div className="toolbar" role="search">
          <TextField label="Tìm kiếm" value={q} onChange={event => setQ(event.target.value)} placeholder="Tiêu đề, mô tả, tên tệp" maxLength={100} />
          <SelectField label="Trạng thái" value={status} onChange={event => setStatus(event.target.value)} options={statusOptions(['PENDING', 'APPROVED', 'REJECTED', 'HIDDEN', 'DELETED'])} placeholder="Tất cả" />
          <SelectField label="Định dạng" value={format} onChange={event => setFormat(event.target.value)} options={FORMATS.map(value => ({ value, label: value }))} placeholder="Tất cả" />
          <TaxonomyFilter kind="subjects" value={subjectId} onChange={setSubjectId} />
          <TaxonomyFilter kind="majors" value={majorId} onChange={setMajorId} />
        </div>
      </Card>
      <DataTable query={list} columns={columns} rowKey={document => document.id} page={list.page} onPageChange={list.setPage} caption="Danh sách tài liệu" emptyTitle="Không có tài liệu phù hợp" />
      {previewing && <DocumentPreviewModal document={previewing} onClose={() => setPreviewing(undefined)} />}
    </div>
  );
}

// ---------------------------------------------------------------- ADM-19 Kiểm duyệt tài liệu

type Decision = 'APPROVE' | 'REJECT' | 'HIDE';

export function DocumentReviewPage() {
  const { documentId = '' } = useParams();
  const query = useApiQuery<AdminDocument>(contentKeys.document(documentId), `/admin/documents/${documentId}`);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [decision, setDecision] = useState<Decision>();

  if (query.isPending) return <LoadingState />;
  if (query.error || !query.data) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="page">
        <Link to="/documents">← Danh sách tài liệu</Link>
        {missing
          ? <EmptyState title="Không tìm thấy tài liệu" description="Tài liệu không tồn tại hoặc đã bị xóa." />
          : <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      </div>
    );
  }
  const document = query.data;
  return (
    <div className="page">
      <Link to="/documents">← Danh sách tài liệu</Link>
      <PageHeader
        title={document.title}
        description={`${document.category} · ${document.format} · ${sizeLabel(document.sizeBytes)}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setPreviewOpen(true)}>Xem trước tệp</Button>
            <PermissionGate access={{ module: 'DOCUMENTS', action: 'MODERATE' }}>
              {document.status === 'PENDING' && (
                <>
                  <Button onClick={() => setDecision('APPROVE')}>Duyệt</Button>
                  <Button variant="danger" onClick={() => setDecision('REJECT')}>Từ chối</Button>
                </>
              )}
              {document.status === 'APPROVED' && (
                <Button variant="danger" onClick={() => setDecision('HIDE')}>Ẩn tài liệu</Button>
              )}
            </PermissionGate>
          </>
        }
      />
      <Card>
        <dl className="facts">
          <dt>Trạng thái</dt><dd><StatusBadge status={document.status} /> <span className="muted">phiên bản {document.version}</span></dd>
          <dt>Người đăng</dt><dd><AuthorLabel author={document.author} /></dd>
          <dt>Hiển thị</dt><dd>{document.visibility === 'PUBLIC' ? 'Công khai' : 'Riêng tư'}</dd>
          <dt>Xác nhận quyền chia sẻ</dt><dd>{document.shareRightsConfirmed ? 'Đã xác nhận' : 'Chưa'}</dd>
          <dt>Tên tệp</dt><dd>{document.fileName ?? document.fileId}</dd>
          <dt>Môn / ngành</dt><dd>{document.subjectId ?? '—'} / {document.majorId ?? '—'}</dd>
          <dt>Mô tả</dt><dd>{document.description || '—'}</dd>
          <dt>Lượt xem / tải</dt><dd>{document.viewsCount ?? 0} / {document.downloadsCount ?? 0}</dd>
          <dt>Ngày gửi</dt><dd>{formatDateTime(document.createdAt)}</dd>
          {document.reviewedAt && <><dt>Kiểm duyệt lúc</dt><dd>{formatDateTime(document.reviewedAt)}</dd></>}
          {document.rejectionReason && <><dt>Lý do</dt><dd>{document.rejectionReason}</dd></>}
        </dl>
      </Card>
      {previewOpen && <DocumentPreviewModal document={document} onClose={() => setPreviewOpen(false)} />}
      {decision && <DocumentDecisionModal document={document} decision={decision} onClose={() => setDecision(undefined)} />}
    </div>
  );
}

// A41 — Xem trước tài liệu: short-lived URL, only for PDF files the scanner marked READY.
function DocumentPreviewModal({ document, onClose }: { document: AdminDocument; onClose: () => void }) {
  const access = useApiQuery<FileAccess>(
    ['documents', 'preview', document.id],
    `/admin/documents/${document.id}/preview-access`,
  );
  const blocked = access.error instanceof ApiError && [409, 415].includes(access.error.status);
  return (
    <Modal title={`Xem trước · ${document.title}`} size="F" onClose={onClose}>
      {access.isPending && <LoadingState label="Đang tạo liên kết xem trước…" />}
      {access.error && (blocked
        ? <EmptyState
            title={access.error.code === 'PREVIEW_UNSUPPORTED' ? 'Định dạng này chưa hỗ trợ xem trước' : 'Tệp chưa sẵn sàng'}
            description={access.error.message}
          />
        : <ErrorState error={access.error} onRetry={() => void access.refetch()} />)}
      {access.data && (
        <>
          <p className="muted">Liên kết hết hạn lúc {formatDateTime(access.data.expiresAt)}.</p>
          <iframe
            title={`Xem trước ${document.title}`}
            src={access.data.url}
            sandbox="allow-same-origin"
            style={{ width: '100%', height: '70vh', border: '1px solid var(--border, #ddd)', borderRadius: 8 }}
          />
          <div className="modal-actions">
            <a className="btn btn-secondary" href={access.data.url} target="_blank" rel="noopener noreferrer">Mở trong thẻ mới</a>
          </div>
        </>
      )}
    </Modal>
  );
}

// A42 duyệt / A43 từ chối / A44 ẩn — ModerationAction { action, reason (REJECT/HIDE >= 10), expectedVersion }.
function DocumentDecisionModal({
  document, decision, onClose,
}: { document: AdminDocument; decision: Decision; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const submit = useSubmit();
  const [reason, setReason] = useState('');
  const needsReason = decision !== 'APPROVE';
  useRefreshOnConflict(submit.error, contentKeys.document(document.id));
  const valid = !needsReason || reason.trim().length >= 10;
  const copy = {
    APPROVE: { title: 'Duyệt tài liệu', body: 'Tài liệu sẽ được công khai theo chế độ hiển thị người đăng chọn và tác giả nhận được thông báo.', done: 'Đã duyệt tài liệu.' },
    REJECT: { title: 'Từ chối tài liệu', body: 'Tác giả sẽ thấy lý do từ chối trong mục Tài liệu của tôi.', done: 'Đã từ chối tài liệu.' },
    HIDE: { title: 'Ẩn tài liệu công khai', body: 'Tài liệu sẽ không còn được xem hoặc tải xuống.', done: 'Đã ẩn tài liệu.' },
  }[decision];

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const result = await submit.run(() =>
      api.request<AdminDocument>(`/admin/documents/${document.id}/moderation`, {
        method: 'PATCH',
        body: {
          action: decision,
          ...(needsReason ? { reason: reason.trim() } : {}),
          expectedVersion: document.version,
        },
      }),
    );
    if (!result) return;
    queryClient.setQueryData(contentKeys.document(document.id), result);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.stats.all }),
    ]);
    toast(copy.done);
    onClose();
  };

  const conflict = submit.error?.code === 'VERSION_CONFLICT';
  return (
    <Modal title={copy.title} onClose={onClose} dirty={reason !== ''}>
      <form className="form" onSubmit={save} noValidate>
        <p className="muted">{copy.body}</p>
        {needsReason && (
          <TextArea
            label="Lý do"
            value={reason}
            onChange={event => setReason(event.target.value)}
            maxLength={1000}
            error={submit.fields.reason}
            hint="Tối thiểu 10 ký tự."
            autoFocus
          />
        )}
        {submit.message && (
          <div className="form-error" role="alert">
            {submit.message}
            {conflict && <> <Button variant="ghost" small type="button" onClick={() => { void queryClient.invalidateQueries({ queryKey: contentKeys.document(document.id) }); onClose(); }}>Tải lại</Button></>}
          </div>
        )}
        <div className="modal-actions">
          <ModalCancel />
          <Button type="submit" variant={decision === 'APPROVE' ? 'primary' : 'danger'} loading={submit.pending} disabled={!valid}>
            {copy.title}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
