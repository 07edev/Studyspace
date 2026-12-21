import { useState } from 'react';
import type { Suggestion } from '@contracts/places';
import { useModals } from '../../app/modalStack';
import { formatDateTime, useDebounced } from '../../lib/format';
import { queryKeys, usePagedQuery } from '../../lib/query';
import {
  Badge,
  Button,
  Card,
  DataTable,
  PageHeader,
  SelectField,
  TextField,
  type Column,
} from '../../ui';
import {
  PLACE_CATEGORY_LABEL,
  SUGGESTION_STATUS_LABEL,
  SUGGESTION_STATUS_TONE,
  SUGGESTION_TYPE_LABEL,
} from '../places/placeLabels';

const TYPE_OPTIONS = [
  { value: 'CREATE', label: SUGGESTION_TYPE_LABEL.CREATE },
  { value: 'UPDATE', label: SUGGESTION_TYPE_LABEL.UPDATE },
];
const STATUS_OPTIONS = [
  { value: 'PENDING', label: SUGGESTION_STATUS_LABEL.PENDING },
  { value: 'APPROVED', label: SUGGESTION_STATUS_LABEL.APPROVED },
  { value: 'REJECTED', label: SUGGESTION_STATUS_LABEL.REJECTED },
];

// ADM-13 - Danh sach de xuat dia diem. Xem va duyet = modal `suggestion` (A28 + ADM-14).
// `embedded`: shown inside a modal (dashboard queue), which already has the title.
export function SuggestionsPage({ embedded, initialStatus = '' }: { embedded?: boolean; initialStatus?: string }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const { open } = useModals();

  const q = useDebounced(search.trim());
  const filters = { q, type, status };
  const list = usePagedQuery<Suggestion>(queryKeys.suggestions.list(filters), '/admin/place-suggestions', filters);
  const filtered = q !== '' || type !== '' || status !== '';

  const columns: Column<Suggestion>[] = [
    {
      key: 'target',
      header: 'Đề xuất',
      render: s => (
        <div>
          <strong>{s.proposedPlace?.name ?? s.placeName ?? (s.placeId ? `Địa điểm #${s.placeId.slice(-6)}` : 'Đề xuất địa điểm')}</strong>
          <div className="muted">{SUGGESTION_TYPE_LABEL[s.type]}</div>
        </div>
      ),
    },
    {
      key: 'author',
      header: 'Người gửi',
      render: s => s.submittedBy.displayName,
    },
    {
      key: 'summary',
      header: 'Nội dung',
      render: s =>
        s.type === 'CREATE' && s.proposedPlace
          ? `${PLACE_CATEGORY_LABEL[s.proposedPlace.category]} · ${s.proposedPlace.address.line1}`
          : `${s.changes?.length ?? 0} trường đề xuất sửa`,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: s => <Badge tone={SUGGESTION_STATUS_TONE[s.status]}>{SUGGESTION_STATUS_LABEL[s.status]}</Badge>,
    },
    { key: 'createdAt', header: 'Ngày gửi', render: s => formatDateTime(s.createdAt) },
    {
      key: 'actions',
      header: '',
      render: s => (
        <div className="row-actions">
          <Button
            variant={s.status === 'PENDING' ? 'primary' : 'secondary'}
            small
            onClick={() => open('suggestion', s.id)}
            aria-label={`Xem đề xuất ${s.id}`}
          >
            {s.status === 'PENDING' ? 'Xem & duyệt' : 'Xem'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      {!embedded && (
        <PageHeader
          title="Đề xuất địa điểm"
          description="Tiếp nhận, đối chiếu và phê duyệt các đề xuất thêm mới hoặc chỉnh sửa thông tin địa điểm từ người dùng."
        />
      )}

      <Card>
        <div className="toolbar" role="search">
          <TextField
            label="Tìm kiếm"
            placeholder="Tên địa điểm hoặc lý do"
            value={search}
            onChange={e => setSearch(e.target.value)}
            maxLength={120}
          />
          <SelectField label="Loại đề xuất" value={type} onChange={e => setType(e.target.value)} options={TYPE_OPTIONS} placeholder="Tất cả" />
          <SelectField label="Trạng thái" value={status} onChange={e => setStatus(e.target.value)} options={STATUS_OPTIONS} placeholder="Tất cả" />
          {filtered && (
            <Button variant="ghost" onClick={() => { setSearch(''); setType(''); setStatus(''); }}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
      </Card>

      <DataTable
        query={list}
        columns={columns}
        rowKey={s => s.id}
        page={list.page}
        onPageChange={list.setPage}
        caption="Danh sách đề xuất địa điểm"
        onRowClick={s => open('suggestion', s.id)}
        emptyTitle={filtered ? 'Không có đề xuất phù hợp' : 'Chưa có đề xuất nào'}
        emptyDescription={filtered ? 'Thử bỏ bớt bộ lọc để xem toàn bộ danh sách.' : undefined}
      />
    </div>
  );
}
