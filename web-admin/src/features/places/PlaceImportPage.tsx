import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Page } from '@contracts/api';
import type { PlaceCandidate, PlaceCategory, TaxonomyItem } from '@contracts/places';
import { ForbiddenPage, PermissionGate } from '../../auth/guards';
import { formatDateTime } from '../../lib/format';
import { queryKeys, useApiQuery } from '../../lib/query';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  SelectField,
  TextField,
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

type ProviderCode = 'OSM' | 'WIKIDATA' | 'GOOGLE_PLACES';

type SearchParams = {
  q?: string;
  category: PlaceCategory;
  province?: string;
  ward?: string;
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  providers: string;
};

// ADM-08 - Tim & nhap dia diem tu nguon API ngoai (OSM / Wikidata / Google Places tuy chon)
// + chon Tinh/Thanh pho & Phuong/Xa Viet Nam tu API v2 + A15 kiem tra trung + A17 xem truoc ban do
export function PlaceImportPage() {
  return (
    <PermissionGate access={{ module: 'PLACES', action: 'CREATE' }} fallback={<ForbiddenPage />}>
      <PlaceImportContent />
    </PermissionGate>
  );
}

function PlaceImportContent() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<PlaceCategory | ''>('');
  const [provinceCode, setProvinceCode] = useState('');
  const [wardCode, setWardCode] = useState('');
  const [radiusText, setRadiusText] = useState('5000');
  const [providers, setProviders] = useState<ProviderCode[]>(['OSM', 'WIKIDATA']);
  const [formError, setFormError] = useState<string>();
  const [submitted, setSubmitted] = useState<SearchParams>();
  const [previewCandidate, setPreviewCandidate] = useState<PlaceCandidate>();
  const [dupCandidate, setDupCandidate] = useState<PlaceCandidate>();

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

  const query = useApiQuery<Page<PlaceCandidate>>(
    queryKeys.places.candidates(submitted ?? {}),
    '/admin/place-candidates/search',
    {
      enabled: Boolean(submitted),
      query: submitted
        ? {
            q: submitted.q,
            category: submitted.category,
            province: submitted.province,
            ward: submitted.ward,
            lat: submitted.lat,
            lng: submitted.lng,
            radiusMeters: submitted.radiusMeters,
            providers: submitted.providers,
            limit: 20,
          }
        : undefined,
    },
  );

  const toggleProvider = (code: ProviderCode) => {
    setProviders(prev => (prev.includes(code) ? prev.filter(p => p !== code) : [...prev, code]));
  };

  const onSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!category) {
      setFormError('Vui lòng chọn gợi ý danh mục.');
      return;
    }
    const trimmed = q.trim();
    if (trimmed.length > 0 && trimmed.length < 2) {
      setFormError('Nếu nhập từ khóa tìm kiếm, vui lòng nhập tối thiểu 2 ký tự.');
      return;
    }
    if (providers.length === 0) {
      setFormError('Chọn ít nhất 1 nguồn dữ liệu (OSM, Wikidata hoặc Google Places).');
      return;
    }
    const radiusMeters = radiusText.trim() !== '' ? Number(radiusText) : undefined;
    if (radiusMeters !== undefined && (!Number.isFinite(radiusMeters) || radiusMeters < 100 || radiusMeters > 25000)) {
      setFormError('Bán kính tìm kiếm phải nằm trong khoảng 100 đến 25.000 mét.');
      return;
    }
    const selectedProvince = provinces.find(p => p.code === provinceCode);
    const selectedWard = wards.find(w => w.code === wardCode);
    const center = provinceCode ? VN_PROVINCE_CENTERS[provinceCode] : undefined;

    setFormError(undefined);
    setSubmitted({
      q: trimmed || undefined,
      category,
      province: selectedProvince?.name,
      ward: selectedWard?.name,
      lat: center?.lat,
      lng: center?.lng,
      radiusMeters,
      providers: providers.join(','),
    });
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

  return (
    <div className="page">
      <Link to="/places">← Danh sách địa điểm</Link>
      <PageHeader
        title="Nhập địa điểm từ nguồn ngoài"
        description="Tìm kiếm ứng viên từ OpenStreetMap, Wikidata (và Google Places nếu máy chủ có cấu hình khóa), kiểm tra trùng rồi chuyển sang biểu mẫu chuẩn hóa."
      />

      <Card>
        <form className="form" onSubmit={onSearch} noValidate>
          <div className="form-grid">
            <SelectField
              label="Gợi ý danh mục *"
              placeholder="Chọn danh mục"
              value={category}
              onChange={e => setCategory(e.target.value as PlaceCategory | '')}
              options={PLACE_CATEGORY_OPTIONS}
            />
            <TextField
              label="Từ khóa tìm kiếm (tùy chọn)"
              placeholder="vd: Khoa học Tổng hợp, Highlands Coffee…"
              value={q}
              onChange={e => setQ(e.target.value)}
              maxLength={160}
            />
            <SelectField
              label="Tỉnh / Thành phố"
              placeholder={provincesQuery.isPending ? 'Đang tải tỉnh/thành…' : 'Toàn quốc'}
              value={provinceCode}
              onChange={e => {
                setProvinceCode(e.target.value);
                setWardCode('');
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
              value={radiusText}
              onChange={e => setRadiusText(e.target.value)}
            />
          </div>

          <div className="toolbar">
            <Checkbox label="OpenStreetMap (Nominatim)" checked={providers.includes('OSM')} onChange={() => toggleProvider('OSM')} />
            <Checkbox label="Wikidata" checked={providers.includes('WIKIDATA')} onChange={() => toggleProvider('WIKIDATA')} />
            <Checkbox label="Google Places (tùy chọn)" checked={providers.includes('GOOGLE_PLACES')} onChange={() => toggleProvider('GOOGLE_PLACES')} />
            <Button type="submit" loading={query.isFetching}>Tìm ứng viên</Button>
          </div>
          {formError && <div className="form-error" role="alert">{formError}</div>}
        </form>
      </Card>

      {!submitted && (
        <EmptyState
          title="Chọn danh mục để tìm ứng viên địa điểm"
          description="Chọn Gợi ý danh mục (kèm Tỉnh/Thành phố, Phường/Xã hoặc từ khóa tùy chọn). Hệ thống truy vấn qua máy chủ backend và gắn ghi chú bản quyền nguồn."
        />
      )}

      {submitted && query.isPending && <LoadingState label="Đang truy vấn nguồn ngoài…" />}
      {submitted && query.error && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {submitted && !query.isPending && !query.error && query.data && (
        query.data.items.length === 0 ? (
          <EmptyState
            title="Không tìm thấy ứng viên nào"
            description="Thử từ khóa khác, chọn tỉnh/phường khác hoặc mở rộng danh sách nguồn dữ liệu."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Danh sách ứng viên từ nguồn ngoài</caption>
              <thead>
                <tr>
                  <th>Ứng viên</th>
                  <th>Nguồn & Bản quyền</th>
                  <th>Danh mục gợi ý</th>
                  <th>Tọa độ</th>
                  <th>Hết hạn token</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {query.data.items.map(c => (
                  <tr key={c.candidateToken}>
                    <td>
                      <strong>{c.name}</strong>
                      {c.addressText && <div className="muted">{c.addressText}</div>}
                    </td>
                    <td>
                      <Badge tone="info">{PLACE_ORIGIN_LABEL[c.provider]}</Badge>
                      {c.licenseNotice && <div className="muted" style={{ fontSize: 12 }}>{c.licenseNotice}</div>}
                    </td>
                    <td>{c.category ? PLACE_CATEGORY_LABEL[c.category] : '—'}</td>
                    <td>{formatCoords(c.location)}</td>
                    <td>{formatDateTime(c.expiresAt)}</td>
                    <td>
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* A17 - Xem truoc ban do ung vien */}
      {previewCandidate && (
        <Modal title={`Vị trí ứng viên: ${previewCandidate.name}`} size="L" onClose={() => setPreviewCandidate(undefined)}>
          <MapPicker lat={previewCandidate.location.lat} lng={previewCandidate.location.lng} height={320} />
          <dl className="facts">
            <dt>Nguồn</dt>
            <dd>{PLACE_ORIGIN_LABEL[previewCandidate.provider]} {previewCandidate.providerPlaceId ? `(${previewCandidate.providerPlaceId})` : ''}</dd>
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
