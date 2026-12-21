import { useState } from 'react';
import type { Place } from '@contracts/places';
import { useModals } from '../../app/modalStack';
import { PermissionGate } from '../../auth/guards';
import { formatDateTime, useDebounced } from '../../lib/format';
import { queryKeys, usePagedQuery } from '../../lib/query';
import {
  Badge,
  Button,
  Card,
  DataTable,
  Modal,
  PageHeader,
  SelectField,
  TextField,
  type Column,
} from '../../ui';
import { PlaceStatusDialog, type PlaceStatusAction } from './components/PlaceStatusDialog';
import {
  formatAddress,
  PLACE_CATEGORY_LABEL,
  PLACE_CATEGORY_OPTIONS,
  PLACE_ORIGIN_LABEL,
  PLACE_ORIGIN_OPTIONS,
  PLACE_STATUS_LABEL,
  PLACE_STATUS_OPTIONS,
  PLACE_STATUS_TONE,
} from './placeLabels';

type ActiveModal =
  | { kind: 'add' }
  | { kind: 'status'; place: Place; targetStatus: PlaceStatusAction };

// ADM-06 - Danh sach dia diem (+ A12 chon cach them, A13 xuat ban/an, A14 xoa mem).
// Xem, them, sua, nhap tu nguon ngoai deu la modal: xem app/ModalHost.tsx.
export function PlacesPage() {
  const { open } = useModals();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [origin, setOrigin] = useState('');
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState<ActiveModal>();

  const q = useDebounced(search.trim());
  const filters = { q, category, origin, status };
  const list = usePagedQuery<Place>(queryKeys.places.list(filters), '/admin/places', filters);
  const filtered = q !== '' || category !== '' || origin !== '' || status !== '';

  const columns: Column<Place>[] = [
    {
      key: 'name',
      header: 'Địa điểm',
      render: p => {
        const cover = p.images.find(i => i.isCover)?.url ?? p.images[0]?.url;
        return (
          <div className="place-row-media">
            {cover && <img className="place-row-thumb" src={cover} alt={p.name} />}
            <div>
              <strong>{p.name}</strong>
              <div className="muted">{formatAddress(p.address)}</div>
            </div>
          </div>
        );
      },
    },
    { key: 'category', header: 'Danh mục', render: p => PLACE_CATEGORY_LABEL[p.category] },
    { key: 'origin', header: 'Nguồn', render: p => <Badge tone="neutral">{PLACE_ORIGIN_LABEL[p.origin]}</Badge> },
    {
      key: 'status',
      header: 'Trạng thái',
      render: p => <Badge tone={PLACE_STATUS_TONE[p.status]}>{PLACE_STATUS_LABEL[p.status]}</Badge>,
    },
    {
      key: 'rating',
      header: 'Đánh giá',
      render: p => (p.ratingCount > 0 ? `${p.ratingAverage.toFixed(1)} ★ (${p.ratingCount})` : 'Chưa có'),
    },
    { key: 'updated', header: 'Cập nhật', render: p => formatDateTime(p.updatedAt) },
    {
      key: 'actions',
      header: '',
      render: p => (
        <div className="row-actions">
          <Button variant="secondary" small onClick={() => open('place', p.id)} aria-label={`Xem ${p.name}`}>
            Xem
          </Button>
          <PermissionGate access={{ module: 'PLACES', action: 'UPDATE' }}>
            <Button variant="secondary" small onClick={() => open('place-edit', p.id)} aria-label={`Sửa ${p.name}`}>
              Sửa
            </Button>
            {p.status === 'PUBLISHED' ? (
              <Button
                variant="secondary"
                small
                onClick={() => setModal({ kind: 'status', place: p, targetStatus: 'HIDDEN' })}
                aria-label={`Ẩn ${p.name}`}
              >
                Ẩn
              </Button>
            ) : p.status !== 'DELETED' ? (
              <Button
                variant="primary"
                small
                onClick={() => setModal({ kind: 'status', place: p, targetStatus: 'PUBLISHED' })}
                aria-label={`Xuất bản ${p.name}`}
              >
                Xuất bản
              </Button>
            ) : null}
            {p.status !== 'DELETED' && (
              <Button
                variant="danger"
                small
                onClick={() => setModal({ kind: 'status', place: p, targetStatus: 'DELETED' })}
                aria-label={`Xóa ${p.name}`}
              >
                Xóa
              </Button>
            )}
          </PermissionGate>
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader
        title="Địa điểm học tập"
        description="Quản lý danh mục, thông tin, nguồn dữ liệu và trạng thái hiển thị địa điểm."
        actions={
          <PermissionGate access={{ module: 'PLACES', action: 'CREATE' }}>
            <Button onClick={() => setModal({ kind: 'add' })}>+ Thêm địa điểm</Button>
          </PermissionGate>
        }
      />

      <Card>
        <div className="toolbar" role="search">
          <TextField
            label="Tìm kiếm"
            placeholder="Tên địa điểm hoặc địa chỉ"
            value={search}
            onChange={e => setSearch(e.target.value)}
            maxLength={120}
          />
          <SelectField
            label="Danh mục"
            value={category}
            onChange={e => setCategory(e.target.value)}
            options={PLACE_CATEGORY_OPTIONS}
            placeholder="Tất cả"
          />
          <SelectField
            label="Nguồn dữ liệu"
            value={origin}
            onChange={e => setOrigin(e.target.value)}
            options={PLACE_ORIGIN_OPTIONS}
            placeholder="Tất cả"
          />
          <SelectField
            label="Trạng thái"
            value={status}
            onChange={e => setStatus(e.target.value)}
            options={PLACE_STATUS_OPTIONS}
            placeholder="Tất cả"
          />
          {filtered && (
            <Button variant="ghost" onClick={() => { setSearch(''); setCategory(''); setOrigin(''); setStatus(''); }}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
      </Card>

      <DataTable
        query={list}
        columns={columns}
        rowKey={p => p.id}
        page={list.page}
        onPageChange={list.setPage}
        caption="Danh sách địa điểm học tập"
        onRowClick={p => open('place', p.id)}
        emptyTitle={filtered ? 'Không có địa điểm phù hợp' : 'Chưa có địa điểm nào'}
        emptyDescription={filtered ? 'Thử thay đổi từ khóa hoặc bỏ bớt bộ lọc.' : 'Nhấn "Thêm địa điểm" để khởi tạo dữ liệu đầu tiên.'}
      />

      {/* A12 - Chon cach them dia diem */}
      {modal?.kind === 'add' && (
        <Modal title="Thêm địa điểm mới" size="C" onClose={() => setModal(undefined)}>
          <p className="muted">Chọn phương thức tạo địa điểm học tập:</p>
          <div className="choice-grid">
            <button
              type="button"
              className="choice-card"
              onClick={() => { setModal(undefined); open('place-new'); }}
            >
              <strong>Nhập thủ công</strong>
              <span className="muted">Điền trực tiếp biểu mẫu thông tin, tọa độ, tiện ích và giờ mở cửa.</span>
            </button>
            <button
              type="button"
              className="choice-card"
              onClick={() => { setModal(undefined); open('place-import'); }}
            >
              <strong>Nhập từ API nguồn ngoài</strong>
              <span className="muted">Tìm ứng viên từ OpenStreetMap, Wikidata (hoặc Google Places) rồi rà soát trước khi lưu.</span>
            </button>
          </div>
        </Modal>
      )}

      {/* A13 / A14 */}
      {modal?.kind === 'status' && (
        <PlaceStatusDialog
          place={modal.place}
          targetStatus={modal.targetStatus}
          onClose={() => setModal(undefined)}
        />
      )}
    </div>
  );
}
