import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { AdminUserView, UserAdminDetail } from '@contracts/admin';
import { useAdmin } from '../../auth/AuthProvider';
import { PermissionGate } from '../../auth/guards';
import { can } from '../../auth/permissions';
import { useModals } from '../../app/modalStack';
import { api, ApiError } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { queryKeys, useApiQuery, usePagedQuery } from '../../lib/query';
import {
  Button, Card, DataTable, EmptyState, ErrorState, LoadingState, Modal, ModalCancel, PageHeader, SelectField,
  TextArea, TextField, useSubmit, useToast, type Column,
} from '../../ui';
import { UserStatusDialog } from '../users/UserStatusDialog';
import {
  AuthorLabel, StatusBadge, compact, openFileAccess, statusOptions, useDebounced, useRefreshOnConflict,
} from './common';
import {
  contentKeys,
  type AdminReport,
  type AdminReportDetail,
  type EligibleAssignee,
  type ReportResolution,
  type ReportResolutionResult,
} from './types';

const TARGET_LABEL: Record<string, string> = {
  PLACE: 'Địa điểm', REVIEW: 'Đánh giá', POST: 'Bài viết', COMMENT: 'Bình luận', DOCUMENT: 'Tài liệu', USER: 'Người dùng',
};
const REASON_LABEL: Record<string, string> = {
  SPAM: 'Spam', HARASSMENT: 'Quấy rối', INACCURATE_INFO: 'Thông tin sai', INAPPROPRIATE: 'Không phù hợp',
  COPYRIGHT: 'Bản quyền', OTHER: 'Khác',
};
const RESOLUTION_LABEL: Record<ReportResolution, string> = {
  HIDE_CONTENT: 'Ẩn nội dung',
  REMOVE_CONTENT: 'Gỡ nội dung',
  WARN_USER: 'Cảnh cáo người dùng',
  SUSPEND_USER: 'Khóa tài khoản người dùng',
  NO_ACTION: 'Ghi nhận, không xử lý thêm',
};
const isOpen = (report: AdminReport) => report.status === 'OPEN' || report.status === 'ASSIGNED';

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;

// Report dates are filtered by whole days in Vietnam time (UTC+7), inclusive at both ends.
const dayStart = (day: string) => (day ? `${day}T00:00:00.000+07:00` : '');
const dayEnd = (day: string) => (day ? `${day}T23:59:59.999+07:00` : '');

/**
 * Names for assignee ids. The eligible list needs REPORTS.ASSIGN; without it the id is shown
 * shortened, which is still enough to tell "me" from someone else.
 */
function useAssigneeName() {
  const admin = useAdmin();
  const allowed = can(admin, { module: 'REPORTS', action: 'ASSIGN' });
  const assignees = useApiQuery<{ items: EligibleAssignee[] }>(
    contentKeys.assignees,
    '/admin/reports/eligible-assignees',
    { query: { limit: 100 }, enabled: allowed },
  );
  return (id?: string) => {
    if (!id) return undefined;
    if (id === admin.id) return 'Tôi';
    return assignees.data?.items.find(item => item.id === id)?.displayName ?? `#${id.slice(-8)}`;
  };
}

// ---------------------------------------------------------------- ADM-22 Danh sách báo cáo

// `embedded`: shown inside the dashboard queue modal (TV1 ModalHost), which already has the title.
export function ReportsAdminPage({ embedded, initialStatus = 'OPEN' }: { embedded?: boolean; initialStatus?: string }) {
  const navigate = useNavigate();
  const admin = useAdmin();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [targetType, setTargetType] = useState('');
  const [targetId, setTargetId] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [assigning, setAssigning] = useState<AdminReport>();
  const assigneeName = useAssigneeName();
  const badRange = from !== '' && to !== '' && from > to;
  const badTargetId = targetId !== '' && !OBJECT_ID.test(targetId);
  const filters = compact({
    q: useDebounced(q),
    status,
    targetType,
    targetId: badTargetId ? '' : targetId,
    assignedTo: assignedTo === 'me' ? admin.id : assignedTo,
    from: badRange ? '' : dayStart(from),
    to: badRange ? '' : dayEnd(to),
  });
  const list = usePagedQuery<AdminReport>(queryKeys.reports.list(filters), '/admin/reports', filters);

  const columns: Column<AdminReport>[] = [
    {
      key: 'target',
      header: 'Đối tượng',
      render: report => (
        <div>
          <strong>{TARGET_LABEL[report.targetType] ?? report.targetType}</strong>
          <div className="muted">{report.targetId}</div>
        </div>
      ),
    },
    { key: 'reason', header: 'Lý do', render: report => REASON_LABEL[report.reason] ?? report.reason },
    { key: 'reporter', header: 'Người báo cáo', render: report => <AuthorLabel author={report.reporter} /> },
    { key: 'status', header: 'Trạng thái', render: report => <StatusBadge status={report.status} /> },
    {
      key: 'assignee',
      header: 'Người xử lý',
      render: report => assigneeName(report.assignedTo) ?? <span className="muted">Chưa phân công</span>,
    },
    { key: 'created', header: 'Ngày gửi', render: report => formatDateTime(report.createdAt) },
    {
      key: 'actions',
      header: '',
      render: report => (
        <div className="row-actions">
          <Button variant="secondary" small onClick={() => navigate(`/reports/${report.id}`)}>Xử lý</Button>
          <PermissionGate access={{ module: 'REPORTS', action: 'ASSIGN' }}>
            {isOpen(report) && <Button small variant="ghost" onClick={() => setAssigning(report)}>Phân công</Button>}
          </PermissionGate>
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      {!embedded && <PageHeader title="Danh sách báo cáo" description="Lọc theo đối tượng, trạng thái, người xử lý; phân công trước khi ra quyết định." />}
      <Card>
        <div className="toolbar" role="search">
          <TextField label="Tìm kiếm" value={q} onChange={event => setQ(event.target.value)} placeholder="Mã báo cáo/đối tượng hoặc mô tả" maxLength={100} />
          <SelectField label="Trạng thái" value={status} onChange={event => setStatus(event.target.value)} options={statusOptions(['OPEN', 'ASSIGNED', 'RESOLVED', 'REJECTED'])} placeholder="Tất cả" />
          <SelectField label="Đối tượng" value={targetType} onChange={event => setTargetType(event.target.value)} options={Object.entries(TARGET_LABEL).map(([value, label]) => ({ value, label }))} placeholder="Tất cả" />
          <TextField
            label="Mã đối tượng"
            value={targetId}
            onChange={event => setTargetId(event.target.value.trim())}
            maxLength={24}
            error={badTargetId ? 'Mã gồm 24 ký tự 0-9, a-f.' : undefined}
          />
          <SelectField
            label="Người xử lý"
            value={assignedTo}
            onChange={event => setAssignedTo(event.target.value)}
            options={[{ value: 'me', label: 'Giao cho tôi' }, { value: 'none', label: 'Chưa phân công' }]}
            placeholder="Tất cả"
          />
          <TextField label="Từ ngày" type="date" value={from} onChange={event => setFrom(event.target.value)} />
          <TextField
            label="Đến ngày"
            type="date"
            value={to}
            onChange={event => setTo(event.target.value)}
            error={badRange ? 'Ngày kết thúc phải sau ngày bắt đầu.' : undefined}
          />
        </div>
      </Card>
      <DataTable query={list} columns={columns} rowKey={report => report.id} page={list.page} onPageChange={list.setPage} caption="Danh sách báo cáo" emptyTitle="Không có báo cáo phù hợp" />
      {assigning && <AssignReportModal report={assigning} onClose={() => setAssigning(undefined)} />}
    </div>
  );
}

// A45 — Phân công báo cáo: GET eligible-assignees → PUT assignment { adminId, note, expectedVersion }.
function AssignReportModal({ report, onClose, onDone }: { report: AdminReport; onClose: () => void; onDone?: () => void }) {
  const admin = useAdmin();
  const queryClient = useQueryClient();
  const toast = useToast();
  const submit = useSubmit();
  const assignees = useApiQuery<{ items: EligibleAssignee[] }>(contentKeys.assignees, '/admin/reports/eligible-assignees', { query: { limit: 100 } });
  const [adminId, setAdminId] = useState(report.assignedTo ?? admin.id);
  const [note, setNote] = useState('');
  useRefreshOnConflict(submit.error, contentKeys.report(report.id));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const updated = await submit.run(() =>
      api.request<AdminReport>(`/admin/reports/${report.id}/assignment`, {
        method: 'PUT',
        body: { adminId, ...(note.trim() ? { note: note.trim() } : {}), expectedVersion: report.version },
      }),
    );
    await queryClient.invalidateQueries({ queryKey: queryKeys.reports.all });
    if (!updated) return;
    toast('Đã phân công báo cáo.');
    onDone?.();
    onClose();
  };

  return (
    <Modal title="Phân công báo cáo" onClose={onClose} dirty={note !== ''}>
      {assignees.isPending && <LoadingState />}
      {assignees.error && <ErrorState error={assignees.error} onRetry={() => void assignees.refetch()} />}
      {assignees.data && (
        <form className="form" onSubmit={save} noValidate>
          <SelectField
            label="Người xử lý"
            value={adminId}
            onChange={event => setAdminId(event.target.value)}
            options={assignees.data.items.map(item => ({ value: item.id, label: item.id === admin.id ? `${item.displayName} (tôi)` : item.displayName }))}
            error={submit.fields.adminId}
            hint="Chỉ quản trị viên đang hoạt động có quyền xử lý báo cáo."
          />
          <TextArea label="Ghi chú (không bắt buộc)" value={note} onChange={event => setNote(event.target.value)} maxLength={500} />
          {submit.message && <div className="form-error" role="alert">{submit.message}</div>}
          <div className="modal-actions">
            <ModalCancel />
            <Button type="submit" loading={submit.pending} disabled={!adminId}>Phân công</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- ADM-23 Xử lý báo cáo

export function ReportDetailPage() {
  const { reportId = '' } = useParams();
  const query = useApiQuery<AdminReportDetail>(contentKeys.report(reportId), `/admin/reports/${reportId}`);
  const evidence = useSubmit();
  const assigneeName = useAssigneeName();
  const modals = useModals();
  const [dialog, setDialog] = useState<'assign' | 'resolve' | 'reject' | 'user'>();

  if (query.isPending) return <LoadingState />;
  if (query.error || !query.data) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="page">
        <Link to="/reports">← Danh sách báo cáo</Link>
        {missing
          ? <EmptyState title="Không tìm thấy báo cáo" />
          : <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      </div>
    );
  }
  const report = query.data;
  const open = isOpen(report);
  const summary = report.target.summary ?? {};
  const summaryText = [summary.title, summary.content, summary.displayName].find(value => typeof value === 'string') as string | undefined;

  return (
    <div className="page">
      <Link to="/reports">← Danh sách báo cáo</Link>
      <PageHeader
        title={`Báo cáo ${TARGET_LABEL[report.targetType]?.toLocaleLowerCase('vi') ?? report.targetType}`}
        description={`${REASON_LABEL[report.reason] ?? report.reason} · gửi ${formatDateTime(report.createdAt)}`}
        actions={
          open && (
            <>
              <PermissionGate access={{ module: 'REPORTS', action: 'ASSIGN' }}>
                <Button variant="secondary" onClick={() => setDialog('assign')}>Phân công</Button>
              </PermissionGate>
              <PermissionGate access={{ module: 'REPORTS', action: 'MODERATE' }}>
                <Button onClick={() => setDialog('resolve')}>Chấp nhận & xử lý</Button>
                <Button variant="danger" onClick={() => setDialog('reject')}>Bác bỏ</Button>
              </PermissionGate>
            </>
          )
        }
      />
      <Card>
        <dl className="facts">
          <dt>Trạng thái</dt><dd><StatusBadge status={report.status} /> <span className="muted">phiên bản {report.version}</span></dd>
          <dt>Người báo cáo</dt><dd><AuthorLabel author={report.reporter} /></dd>
          <dt>Người xử lý</dt><dd>{assigneeName(report.assignedTo) ?? 'Chưa phân công'}{report.assignmentNote ? ` — ${report.assignmentNote}` : ''}</dd>
          <dt>Mô tả</dt><dd>{report.description || '—'}</dd>
          {report.resolution && <><dt>Hình thức xử lý</dt><dd>{RESOLUTION_LABEL[report.resolution]}</dd></>}
          {report.decisionReason && <><dt>Kết luận</dt><dd>{report.decisionReason}</dd></>}
          {report.resolvedAt && <><dt>Xử lý lúc</dt><dd>{formatDateTime(report.resolvedAt)}</dd></>}
        </dl>
      </Card>
      <Card>
        <h2>Đối tượng bị báo cáo</h2>
        {report.target.available ? (
          <dl className="facts">
            <dt>Loại / mã</dt><dd>{TARGET_LABEL[report.targetType]} · {report.targetId}</dd>
            {summaryText && <><dt>Nội dung</dt><dd>{summaryText}</dd></>}
            {typeof summary.status === 'string' && <><dt>Trạng thái hiện tại</dt><dd><StatusBadge status={summary.status} /></dd></>}
            {report.target.version !== undefined && <><dt>Phiên bản</dt><dd>{report.target.version}</dd></>}
          </dl>
        ) : (
          <p className="muted">Không thể tải thông tin đối tượng (đã bị xóa hoặc module sở hữu chưa kết nối). Mã: {report.targetId}</p>
        )}
        {/* Open the reported item in its own screen (owner's page or modal). */}
        <div className="toolbar">
          {report.targetType === 'DOCUMENT' && (
            <PermissionGate access={{ module: 'DOCUMENTS', action: 'READ' }}>
              <Link className="btn btn-ghost btn-sm" to={`/documents/${report.targetId}`}>Mở tài liệu</Link>
            </PermissionGate>
          )}
          {report.targetType === 'PLACE' && (
            <PermissionGate access={{ module: 'PLACES', action: 'READ' }}>
              <Button small variant="ghost" onClick={() => modals.open('place', report.targetId)}>Mở địa điểm</Button>
            </PermissionGate>
          )}
          {report.targetType === 'USER' && (
            <PermissionGate access={{ module: 'USERS', action: 'READ' }}>
              <Button small variant="ghost" onClick={() => modals.open('user', report.targetId)}>Mở hồ sơ người dùng</Button>
            </PermissionGate>
          )}
        </div>
        {report.targetOwnerId && report.targetType !== 'USER' && (
          <PermissionGate access={{ module: 'USERS', action: 'READ' }}>
            <div className="toolbar">
              <Button small variant="ghost" onClick={() => modals.open('user', report.targetOwnerId!)}>Hồ sơ người dùng liên quan</Button>
            </div>
          </PermissionGate>
        )}
        {report.targetOwnerId && (
          // A48: TV1's own dialog and API; shown only with USERS.UPDATE.
          <PermissionGate access={{ module: 'USERS', action: 'UPDATE' }}>
            <div className="toolbar">
              <Button small variant="secondary" onClick={() => setDialog('user')}>Khóa / mở khóa tài khoản liên quan</Button>
            </div>
          </PermissionGate>
        )}
      </Card>
      <Card>
        <h2>Bằng chứng</h2>
        {report.evidenceFileIds.length === 0 ? <p className="muted">Người báo cáo không đính kèm tệp.</p> : (
          <div className="toolbar">
            {report.evidenceFileIds.map((fileId, index) => (
              <Button key={fileId} variant="secondary" small loading={evidence.pending} onClick={() => void evidence.run(() => openFileAccess(`/files/${fileId}/access`))}>
                Mở tệp {index + 1}
              </Button>
            ))}
          </div>
        )}
        {evidence.message && <div className="form-error" role="alert">{evidence.message}</div>}
      </Card>
      {dialog === 'assign' && <AssignReportModal report={report} onClose={() => setDialog(undefined)} onDone={() => void query.refetch()} />}
      {(dialog === 'resolve' || dialog === 'reject') && (
        <ReportDecisionModal report={report} action={dialog === 'resolve' ? 'RESOLVE' : 'REJECT'} onClose={() => setDialog(undefined)} />
      )}
      {dialog === 'user' && report.targetOwnerId && (
        <RelatedUserStatus userId={report.targetOwnerId} reportId={report.id} onClose={() => setDialog(undefined)} />
      )}
    </div>
  );
}

// A46 chấp nhận (RESOLVE + resolution) / A47 bác bỏ (REJECT) — ReportDecision with expectedVersion.
function ReportDecisionModal({
  report, action, onClose,
}: { report: AdminReportDetail; action: 'RESOLVE' | 'REJECT'; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const submit = useSubmit();
  const [resolution, setResolution] = useState<ReportResolution | ''>('');
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 10 && (action === 'REJECT' || resolution !== '');
  // A 409 (someone decided first, or the version moved) reloads the report under the dialog.
  useRefreshOnConflict(submit.error, contentKeys.report(report.id));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const result = await submit.run(() =>
      api.request<ReportResolutionResult>(`/admin/reports/${report.id}/decision`, {
        method: 'POST',
        body: {
          action,
          ...(action === 'RESOLVE' ? { resolution } : {}),
          reason: reason.trim(),
          expectedVersion: report.version,
        },
      }),
    );
    if (!result) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.reports.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.posts.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.comments.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.stats.all }),
    ]);
    toast(action === 'RESOLVE' ? 'Đã xử lý báo cáo.' : 'Đã bác bỏ báo cáo.');
    onClose();
  };

  return (
    <Modal title={action === 'RESOLVE' ? 'Chấp nhận báo cáo' : 'Bác bỏ báo cáo'} size={action === 'RESOLVE' ? 'L' : 'C'} onClose={onClose} dirty={reason !== '' || resolution !== ''}>
      <form className="form" onSubmit={save} noValidate>
        {action === 'RESOLVE' && (
          <SelectField
            label="Hình thức xử lý"
            value={resolution}
            onChange={event => setResolution(event.target.value as ReportResolution)}
            options={report.availableResolutions.map(value => ({ value, label: RESOLUTION_LABEL[value] }))}
            placeholder="Chọn hình thức"
            error={submit.fields.resolution}
            hint="Thao tác trên đối tượng do module sở hữu thực hiện và được ghi nhật ký."
          />
        )}
        <TextArea
          label="Lý do quyết định"
          value={reason}
          onChange={event => setReason(event.target.value)}
          maxLength={1000}
          error={submit.fields.reason}
          hint="Tối thiểu 10 ký tự. Người báo cáo chỉ nhận kết quả, không thấy lý do nội bộ."
        />
        {submit.message && <div className="form-error" role="alert">{submit.message}</div>}
        <div className="modal-actions">
          <ModalCancel />
          <Button type="submit" variant={action === 'RESOLVE' ? 'primary' : 'danger'} loading={submit.pending} disabled={!valid}>
            Xác nhận
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// A48 — Xử lý tài khoản liên quan: TV1's own dialog and API (PATCH /admin/users/{id}/status).
function RelatedUserStatus({ userId, reportId, onClose }: { userId: string; reportId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const detail = useApiQuery<UserAdminDetail>(queryKeys.users.detail(userId), `/admin/users/${userId}`);
  if (detail.isPending) return <Modal title="Tài khoản liên quan" onClose={onClose}><LoadingState /></Modal>;
  if (detail.error || !detail.data) {
    return <Modal title="Tài khoản liên quan" onClose={onClose}><ErrorState error={detail.error} onRetry={() => void detail.refetch()} /></Modal>;
  }
  return (
    <UserStatusDialog
      user={detail.data.user as AdminUserView}
      onClose={onClose}
      onDone={() => void queryClient.invalidateQueries({ queryKey: contentKeys.report(reportId) })}
    />
  );
}
