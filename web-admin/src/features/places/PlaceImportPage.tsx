import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Page } from '@contracts/api';
import type { PlaceCandidate, PlaceCategory, TaxonomyItem } from '@contracts/places';
import { ForbiddenPage, PermissionGate } from '../../auth/guards';
import { formatDateTime, useDebounced } from '../../lib/format';
import { queryKeys, useApiQuery, usePagedQuery } from '../../lib/query';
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
import { DuplicateCheckModal } from './components/DuplicateCheckModal';
import { MapPicker } from './components/MapPicker';
import {
  formatCoords,
  PLACE_CATEGORY_LABEL,
  PLACE_CATEGORY_OPTIONS,
  PLACE_ORIGIN_LABEL,
  VN_PROVINCE_CENTERS,
} from './placeLabels';

// ADM-08 - Tu dong tai danh sach ung vien tu tat ca nguon (OSM / Wikidata / Google Places)
// + bo loc truc tiep theo tu khoa, danh muc, Tinh/Phuong Viet Nam (API v2), ban kinh
// + A15 kiem tra trung + A17 xem truoc ban do
export function PlaceImportPage() {
  return (
    <PermissionGate access={{ module: 'PLACES', action: 'CREATE' }} fallback={<ForbiddenPage />}>
      <PlaceImportContent />
    </PermissionGate>
  );
}

function PlaceImportContent() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<PlaceCategory | ''>('');
  const [provinceCode, setProvinceCode] = useState('');
  const [wardCode, setWardCode] = useState('');
  const [radiusText, setRadiusText] = useState('');
  const [previewCandidate, setPreviewCandidate] = useState<PlaceCandidate>();
  const [dupCandidate, setDupCandidate] = useState<PlaceCandidate>();

  const debouncedSearch = useDebounced(search.trim(), 400);
  const debouncedRadiusText = useDebounced(radiusText.trim(), 400);

  const provincesQuery = useApiQuery<Page<TaxonomyItem>>(
    queryKeys.taxonomies.provinces,
    '/locations/provinces',
    { query: { limit: 100 } },
  );
  const wardsQuery = useApiQuery<Page<TaxonomyItem>>(
    queryKeys.taxonomies.wards(provinceCode),
    '/locations/wards',
    { enabled: provinceCode !== '', query: { provinceCode, limit: 500 } },
  );

  const provinces = provincesQuery.data?.items ?? [];
  const wards = wardsQuery.data?.items ?? [];
  const provinceOptions = provinces.map(p => ({ value: p.code, label: p.name }));
  const wardOptions = wards.map(w => ({ value: w.code, label: w.name }));

  const selectedProvince = provinces.find(p => p.code === provinceCode);
  const selectedWard = wards.find(w => w.code === wardCode);
  const center = provinceCode ? VN_PROVINCE_CENTERS[provinceCode] : undefined;

  const parsedRadius =
    provinceCode && debouncedRadiusText !== '' ? Number(debouncedRadiusText) : undefined;
  const radiusInvalid =
    parsedRadius !== undefined &&
    (!Number.isFinite(parsedRadius) || parsedRadius < 100 || parsedRadius > 25_000);
  const effectiveRadius =
    parsedRadius !== undefined && !radiusInvalid ? Math.round(parsedRadius) : undefined;
  const shortSearchHint = search.trim().length === 1;

  const filters = {
    q: debouncedSearch.length >= 2 ? debouncedSearch : undefined,
    category: category || undefined,
    province: selectedProvince?.name,
    ward: selectedWard?.name,
    lat: center?.lat,
    lng: center?.lng,
    radiusMeters: effectiveRadius,
  };

  const list = usePagedQuery<PlaceCandidate>(
    queryKeys.places.candidates(filters),
    '/admin/place-candidates/search',
    filters,
    20,
  );

  const hasActiveFilters =
    search.trim() !== '' ||
    category !== '' ||
    provinceCode !== '' ||
    wardCode !== '' ||
    radiusText.trim() !== '';

  const resetFilters = () => {
    setSearch('');
    setCategory('');
    setProvinceCode('');
    setWardCode('');
    setRadiusText('');
  };

  const useCandidate = (c: PlaceCandidate) => {
    navigate('/places/new', {
      state: {
        candidate: c,
        provinceCode: provinceCode || undefined,
        wardCode: wardCode || undefined,
      },
    });
  };

  const columns: Column<PlaceCandidate>[] = [
    {
      key: 'candidate',
      header: 'Ứng viên',
      render: c => (
        <div>
          <strong>{c.name}</strong>
          {c.addressText && <div className="muted">{c.addressText}</div>}
        </div>
      ),
    },
    {
      key: 'provider',
      header: 'Nguồn & Bản quyền',
      render: c => (
        <div>
          <Badge tone="info">{PLACE_ORIGIN_LABEL[c.provider]}</Badge>
          {c.licenseNotice && (
            <div className="muted" style={{ fontSize: 12 }}>
              {c.licenseNotice}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Danh mục gợi ý',
      render: c => (c.category ? PLACE_CATEGORY_LABEL[c.category] : '—'),
    },
    {
      key: 'coords',
      header: 'Tọa độ',
      render: c => formatCoords(c.location),
    },
    {
      key: 'expiresAt',
      header: 'Hết hạn token',
      render: c => formatDateTime(c.expiresAt),
    },
    {
      key: 'actions',
      header: '',
      render: c => (
        <div className="row-actions">
          <Button variant="secondary" small onClick={() => setPreviewCandidate(c)}>
            Bản đồ
          </Button>
          <Button variant="secondary" small onClick={() => setDupCandidate(c)}>
            Kiểm tra trùng
          </Button>
          <Button small onClick={() => useCandidate(c)}>
            Dùng dữ liệu này
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      <Link to="/places">← Danh sách địa điểm</Link>
      <PageHeader
        title="Nhập địa điểm từ nguồn ngoài"
        description="Tự động tải ứng viên từ OpenStreetMap, Wikidata và Google Places (nếu máy chủ cấu hình khóa). Dùng bộ lọc bên dưới để thu hẹp, kiểm tra trùng rồi chuyển sang biểu mẫu chuẩn hóa."
      />

      <Card>
        <div className="form" role="search">
          <div className="form-grid">
            <TextField
              label="Tìm kiếm"
              placeholder="Tên địa điểm, tên đường…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              maxLength={160}
            />
            <SelectField
              label="Danh mục"
              placeholder="Tất cả danh mục"
              value={category}
              onChange={e => setCategory(e.target.value as PlaceCategory | '')}
              options={PLACE_CATEGORY_OPTIONS}
            />
            <SelectField
              label="Tỉnh / Thành phố"
              placeholder={provincesQuery.isPending ? 'Đang tải tỉnh/thành…' : 'Toàn quốc'}
              value={provinceCode}
              onChange={e => {
                const next = e.target.value;
                setProvinceCode(next);
                setWardCode('');
                if (!next) setRadiusText('');
              }}
              options={provinceOptions}
            />
            <SelectField
              label="Phường / Xã"
              placeholder={
                !provinceCode
                  ? 'Chọn tỉnh/thành trước'
                  : wardsQuery.isPending
                    ? 'Đang tải phường/xã…'
                    : 'Tất cả phường/xã'
              }
              value={wardCode}
              onChange={e => setWardCode(e.target.value)}
              options={wardOptions}
              disabled={!provinceCode || wardsQuery.isPending}
            />
            <TextField
              label="Bán kính (mét)"
              type="number"
              min={100}
              max={25000}
              placeholder={!provinceCode ? 'Chọn tỉnh/thành trước' : 'Không giới hạn (vd: 5000)'}
              value={radiusText}
              onChange={e => setRadiusText(e.target.value)}
              disabled={!provinceCode}
            />
          </div>

          {(hasActiveFilters || list.isFetching || shortSearchHint || radiusInvalid) && (
            <div className="toolbar">
              {hasActiveFilters && (
                <Button variant="ghost" onClick={resetFilters}>
                  Xóa bộ lọc
                </Button>
              )}
              {list.isFetching && !list.isPending && (
                <span className="muted" style={{ fontSize: 13 }}>
                  Đang cập nhật danh sách…
                </span>
              )}
              {shortSearchHint && (
                <span className="muted" style={{ fontSize: 13 }}>
                  Nhập tối thiểu 2 ký tự để lọc theo từ khóa.
                </span>
              )}
              {radiusInvalid && (
                <span className="form-error" role="alert">
                  Bán kính lọc phải nằm trong khoảng 100 đến 25.000 mét.
                </span>
              )}
            </div>
          )}
        </div>
      </Card>

      <DataTable
        query={list}
        columns={columns}
        rowKey={c => c.candidateToken}
        page={list.page}
        onPageChange={list.setPage}
        caption="Danh sách ứng viên từ nguồn ngoài"
        emptyTitle={hasActiveFilters ? 'Không tìm thấy ứng viên phù hợp' : 'Chưa có ứng viên nào từ nguồn ngoài'}
        emptyDescription={
          hasActiveFilters
            ? 'Thử thay đổi từ khóa, chọn danh mục/khu vực khác hoặc xóa bộ lọc.'
            : 'Hệ thống đang tải dữ liệu từ nguồn ngoài; bạn có thể thử lại hoặc chọn bộ lọc cụ thể.'
        }
      />

      {/* A17 - Xem truoc ban do ung vien */}
      {previewCandidate && (
        <Modal title={`Vị trí ứng viên: ${previewCandidate.name}`} size="L" onClose={() => setPreviewCandidate(undefined)}>
          <MapPicker lat={previewCandidate.location.lat} lng={previewCandidate.location.lng} height={320} />
          <dl className="facts">
            <dt>Nguồn</dt>
            <dd>
              {PLACE_ORIGIN_LABEL[previewCandidate.provider]}{' '}
              {previewCandidate.providerPlaceId ? `(${previewCandidate.providerPlaceId})` : ''}
            </dd>
            <dt>Địa chỉ gốc</dt>
            <dd>{previewCandidate.addressText ?? '—'}</dd>
            <dt>Bản quyền</dt>
            <dd>{previewCandidate.licenseNotice ?? '—'}</dd>
          </dl>
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setPreviewCandidate(undefined)}>Đóng</Button>
            <Button onClick={() => useCandidate(previewCandidate)}>
              Dùng dữ liệu này
            </Button>
          </div>
        </Modal>
      )}

      {/* A15 - Kiem tra trung lap */}
      {dupCandidate && (
        <DuplicateCheckModal
          payload={{ name: dupCandidate.name, location: dupCandidate.location }}
          onClose={() => setDupCandidate(undefined)}
        />
      )}
    </div>
  );
}
