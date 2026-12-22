import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { PermissionGate } from '../../auth/guards';
import { api } from '../../lib/api';
import { queryKeys, useApiQuery } from '../../lib/query';
import { Badge, Button, Modal, ModalCancel, SelectField, TextArea, TextField, useSubmit, useToast } from '../../ui';
import type { PublicAuthor } from './types';

// Shared bits of the TV3 admin pages (ADM-16/17/18/19/22/23).

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Bản nháp',
  PENDING: 'Chờ duyệt',
  PUBLISHED: 'Đã đăng',
  APPROVED: 'Đã duyệt',
  HIDDEN: 'Đã ẩn',
  REJECTED: 'Từ chối / bác bỏ',
  DELETED: 'Đã xóa',
  OPEN: 'Mới',
  ASSIGNED: 'Đã phân công',
  RESOLVED: 'Đã xử lý',
};
export const statusLabel = (status: string) => STATUS_LABEL[status] ?? status;

export const statusTone = (status: string) =>
  ['PUBLISHED', 'APPROVED', 'RESOLVED'].includes(status)
    ? 'success'
    : ['PENDING', 'ASSIGNED', 'OPEN', 'DRAFT'].includes(status)
      ? 'warning'
      : ['HIDDEN', 'REJECTED'].includes(status)
        ? 'danger'
        : 'neutral';

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone(status)}>{statusLabel(status)}</Badge>;
}

export function AuthorLabel({ author }: { author?: PublicAuthor }) {
  if (!author) return <span className="muted">—</span>;
  return (
    <span className="who">
      <strong>{author.displayName}</strong> <span className="muted">· {author.id.slice(-8)}</span>
    </span>
  );
}

export const statusOptions = (values: string[]) => values.map(value => ({ value, label: statusLabel(value) }));

/** Delays a text filter so typing does not fire one request per key. */
export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Drops empty filters so the query string only carries what the admin picked. */
export const compact = (filters: Record<string, string>) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value.trim() !== ''));

/**
 * Subject / major picker from TV2's taxonomy. While TV2 has not delivered `/taxonomies/*`, it falls
 * back to typing the id, so the filter keeps working without inventing a local list.
 */
export function TaxonomyFilter({
  kind, value, onChange,
}: { kind: 'subjects' | 'majors'; value: string; onChange: (value: string) => void }) {
  const label = kind === 'subjects' ? 'Môn học' : 'Ngành';
  const query = useApiQuery<{ items: { id: string; name: string }[] }>(
    ['taxonomies', kind, 'admin-filter'],
    `/taxonomies/${kind}`,
    { query: { limit: 100 } },
  );
  if (query.data?.items.length) {
    return (
      <SelectField
        label={label}
        value={value}
        onChange={event => onChange(event.target.value)}
        options={query.data.items.map(item => ({ value: item.id, label: item.name }))}
        placeholder="Tất cả"
      />
    );
  }
  return (
    <TextField
      label={`Mã ${label.toLocaleLowerCase('vi')}`}
      value={value}
      onChange={event => onChange(event.target.value.trim())}
      placeholder="24 ký tự"
      maxLength={24}
    />
  );
}

/**
 * After a 409 (someone else changed the item, or it is no longer in the expected state) the screen
 * reloads the item so the admin decides on fresh data instead of retrying a stale version.
 */
export function useRefreshOnConflict(error: { status?: number } | null | undefined, queryKey: readonly unknown[]) {
  const queryClient = useQueryClient();
  const key = JSON.stringify(queryKey);
  useEffect(() => {
    if (error?.status === 409) void queryClient.invalidateQueries({ queryKey: JSON.parse(key) as unknown[] });
  }, [error, key, queryClient]);
}

/** Opens a short-lived signed URL (FileAccess) in a new tab; never stores it. */
export async function openFileAccess(path: string, method: 'GET' | 'POST' = 'GET') {
  const access = await api.request<{ url: string }>(path, { method });
  window.open(access.url, '_blank', 'noopener,noreferrer');
  return access;
}

type Action = 'HIDE' | 'RESTORE';
/**
 * A36/A37 (posts) and A39/A40 (comments): ContentModerate { action, reason >= 10 }.
 * `expectedVersion` is sent so a stale screen gets 409 instead of overwriting someone else.
 */
export function ContentModerationDialog({
  kind, id, version, action, onClose, onDone,
}: {
  kind: 'posts' | 'comments';
  id: string;
  version: number;
  action: Action;
  onClose: () => void;
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const submit = useSubmit();
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 10;
  useRefreshOnConflict(submit.error, [kind]);
  const noun = kind === 'posts' ? 'bài viết' : 'bình luận';
  const title = action === 'HIDE' ? `Ẩn ${noun}` : `Khôi phục ${noun}`;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const result = await submit.run(() =>
      api.request(`/admin/${kind}/${id}/moderation`, {
        method: 'PATCH',
        body: { action, reason: reason.trim(), expectedVersion: version },
      }),
    );
    if (!result) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [kind] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.stats.all }),
    ]);
    toast(action === 'HIDE' ? `Đã ẩn ${noun}.` : `Đã khôi phục ${noun}.`);
    onDone?.();
    onClose();
  };

  return (
    <Modal title={title} onClose={onClose} dirty={reason !== ''}>
      <PermissionGate
        access={{ module: kind === 'posts' ? 'POSTS' : 'COMMENTS', action: 'MODERATE' }}
        fallback={<p className="muted">Bạn chỉ có quyền xem nội dung.</p>}
      >
        <form className="form" onSubmit={save} noValidate>
          <p className="muted">
            {action === 'HIDE'
              ? `Người dùng sẽ không còn thấy ${noun} này. Tác giả nhận được thông báo kèm lý do.`
              : `${noun[0].toUpperCase()}${noun.slice(1)} sẽ hiển thị lại như trước khi bị ẩn.`}
          </p>
          <TextArea
            label="Lý do (lưu vào nhật ký)"
            value={reason}
            onChange={event => setReason(event.target.value)}
            maxLength={1000}
            error={submit.fields.reason}
            hint="Tối thiểu 10 ký tự."
            autoFocus
          />
          {submit.message && <div className="form-error" role="alert">{submit.message}</div>}
          <div className="modal-actions">
            <ModalCancel />
            <Button type="submit" variant={action === 'HIDE' ? 'danger' : 'primary'} loading={submit.pending} disabled={!valid}>
              {title}
            </Button>
          </div>
        </form>
      </PermissionGate>
    </Modal>
  );
}
