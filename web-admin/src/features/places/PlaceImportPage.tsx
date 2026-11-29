import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Page } from '@contracts/api';
import type {
  BatchImportResult,
  PlaceCandidate,
  PlaceCategory,
  PlaceSearchProvider,
  ProviderHealthItem,
  TaxonomyItem,
} from '@contracts/places';
import { ForbiddenPage, PermissionGate } from '../../auth/guards';
import { api } from '../../lib/api';
import { formatDateTime, useDebounced } from '../../lib/format';
import { queryKeys, useApiQuery, usePagedQuery } from '../../lib/query';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DataTable,
  Modal,
  PageHeader,
  SelectField,
  TextField,
  useToast,
  type Column,
} from '../../ui';
import { DuplicateCheckModal } from './components/DuplicateCheckModal';
import { MapPicker } from './components/MapPicker';
import { OpenDataImportPanel } from './components/OpenDataImportPanel';
import { SourceStatsPanel } from './components/SourceStatsPanel';
import {
  formatCoords,
  PLACE_CATEGORY_LABEL,
  PLACE_CATEGORY_OPTIONS,
  PLACE_ORIGIN_LABEL,
  PROVIDER_ENGINE_LABEL,
  PROVIDER_HEALTH_LABEL,
  PROVIDER_HEALTH_TONE,
  VN_PROVINCE_CENTERS,
} from './placeLabels';

type ImportTab = 'search' | 'open-data' | 'stats';

const ALL_PROVIDERS: PlaceSearchProvider[] = [
  'OVERPASS',
  'PHOTON',
  'OSM',
  'WIKIDATA',
  'GEOAPIFY',
  'GOONG',
  'GOOGLE_PLACES',
];

// ADM-08 - Da nguon API (Overpass / Photon / Nominatim / Wikidata / Geoapify / Goong / Google Places)
// + chon nhieu nguon & xem suc khoe provider + chon tat ca & nhap hang loat + nhap du lieu mo + thong ke nguon/khu vuc
export function PlaceImportPage() {
  return (
    <PermissionGate access={{ module: 'PLACES', action: 'CREATE' }} fallback={<ForbiddenPage />}>
      <PlaceImportContent />
    </PermissionGate>
  );
}

function PlaceImportContent() {
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();

  const [tab, setTab] = useState<ImportTab>('search');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<PlaceCategory | ''>('');
  const [provinceCode, setProvinceCode] = useState('');
  const [wardCode, setWardCode] = useState('');
  const [radiusText, setRadiusText] = useState('');
  // Empty array means "tất cả nguồn khả dụng" (default auto-load all configured providers)
  const [selectedProviders, setSelectedProviders] = useState<PlaceSearchProvider[]>([]);
  const [selectedTokens, setSelectedTokens] = useState<Record<string, PlaceCandidate>>({});
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchStatus, setBatchStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');
  const [batchUpdateExisting, setBatchUpdateExisting] = useState(true);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchReport, setBatchReport] = useState<BatchImportResult>();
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
  const healthQuery = useApiQuery<ProviderHealthItem[]>(
    queryKeys.places.providersHealth,
    '/admin/place-providers/health',
  );

  const provinces = provincesQuery.data?.items ?? [];
  const wards = wardsQuery.data?.items ?? [];
  const healthItems = healthQuery.data ?? [];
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

  const filters = useMemo(
    () => ({
      q: debouncedSearch.length >= 2 ? debouncedSearch : undefined,
      category: category || undefined,
      provinceCode: provinceCode || undefined,
      province: selectedProvince?.name,
      wardCode: wardCode || undefined,
      ward: selectedWard?.name,
      lat: center?.lat,
      lng: center?.lng,
      radiusMeters: effectiveRadius,
      providers: selectedProviders.length > 0 ? selectedProviders.join(',') : undefined,
    }),
    [
      debouncedSearch,
      category,
      provinceCode,
      selectedProvince?.name,
      wardCode,
      selectedWard?.name,
      center?.lat,
      center?.lng,
      effectiveRadius,
      selectedProviders,
    ],
  );

  const list = usePagedQuery<PlaceCandidate>(
    queryKeys.places.candidates(filters),
    '/admin/place-candidates/search',
    filters,
    20,
  );

  const pageItems = list.data?.items ?? [];
  const importablePageItems = pageItems.filter(c => c.bulkImportAllowed !== false && c.provider !== 'GOOGLE_PLACES');
  const selectedList = Object.values(selectedTokens);
  const allPageSelected =
    importablePageItems.length > 0 &&
    importablePageItems.every(c => Boolean(selectedTokens[c.candidateToken]));

  const toggleProvider = (code: PlaceSearchProvider) => {
    setSelectedProviders(prev => {
      if (prev.includes(code)) return prev.filter(p => p !== code);
      return [...prev, code];
    });
  };

  const toggleCandidate = (c: PlaceCandidate) => {
    if (c.bulkImportAllowed === false || c.provider === 'GOOGLE_PLACES') return;
    setSelectedTokens(prev => {
      const next = { ...prev };
      if (next[c.candidateToken]) delete next[c.candidateToken];
      else next[c.candidateToken] = c;
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    setSelectedTokens(prev => {
      const next = { ...prev };
      if (allPageSelected) {
        for (const item of importablePageItems) delete next[item.candidateToken];
      } else {
        for (const item of importablePageItems) next[item.candidateToken] = item;
      }
      return next;
    });
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    category !== '' ||
    provinceCode !== '' ||
    wardCode !== '' ||
    radiusText.trim() !== '' ||
    selectedProviders.length > 0;

  const resetFilters = () => {
    setSearch('');
    setCategory('');
    setProvinceCode('');
    setWardCode('');
    setRadiusText('');
    setSelectedProviders([]);
  };

  const useCandidate = (c: PlaceCandidate) => {
    navigate('/places/new', {
      state: {
        candidate: c,
        provinceCode: provinceCode || c.provinceCode || undefined,
        wardCode: wardCode || c.wardCode || undefined,
      },
    });
  };

  const runBatchImport = async () => {
    if (selectedList.length === 0) return;
    setBatchRunning(true);
    try {
      const res = await api.request<BatchImportResult>('/admin/place-candidates/batch-import', {
        method: 'POST',
        body: {
          items: selectedList.map(c => ({
            candidateToken: c.candidateToken,
            name: c.name,
            category: c.category ?? 'CAFE',
            addressText: c.addressText,
            provinceCode: provinceCode || c.provinceCode,
            wardCode: wardCode || c.wardCode,
            location: c.location,
            phone: c.phone,
            website: c.website,
            hours: c.hours,
            amenities: c.amenities,
          })),
          defaultStatus: batchStatus,
          updateExisting: batchUpdateExisting,
        },
      });
      setBatchReport(res);
      setSelectedTokens({});
      toast(
        `Hoàn tất nhập hàng loạt: ${res.created} tạo mới, ${res.updated} cập nhật, ${res.duplicates} trùng, ${res.failed} lỗi.`,
        'info',
      );
      await qc.invalidateQueries({ queryKey: queryKeys.places.all });
      await qc.invalidateQueries({ queryKey: queryKeys.places.sourceAnalytics });
      await qc.invalidateQueries({ queryKey: queryKeys.places.importJobs });
      void list.refetch();
    } catch (err) {
      toast((err as Error)?.message ?? 'Không thể nhập hàng loạt địa điểm.', 'error');
    } finally {
      setBatchRunning(false);
    }
  };

  const columns: Column<PlaceCandidate>[] = [
    {
      key: 'select',
      header: (
        <Checkbox
          label=""
          aria-label="Chọn tất cả ứng viên trên trang"
          checked={allPageSelected}
          onChange={toggleSelectAllOnPage}
          disabled={importablePageItems.length === 0}
        />
      ),
      render: c => {
        const blocked = c.bulkImportAllowed === false || c.provider === 'GOOGLE_PLACES';
        return (
          <Checkbox
            label=""
            aria-label={`Chọn ${c.name}`}
            checked={Boolean(selectedTokens[c.candidateToken])}
            onChange={() => toggleCandidate(c)}
            disabled={blocked}
            title={
              blocked
                ? 'Theo điều khoản Google Maps Platform, không nhập hàng loạt từ Google Places — hãy dùng "Dùng dữ liệu này".'
                : 'Chọn để nhập hàng loạt'
            }
          />
        );
      },
    },
    {
      key: 'candidate',
      header: 'Ứng viên',
      render: c => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong>{c.name}</strong>
            {c.subcategory && <Badge tone="neutral">{c.subcategory}</Badge>}
            {c.existingPlaceId && (
              <Badge tone="warning">
                Đã có trong hệ thống{c.duplicateScore ? ` (${Math.round(c.duplicateScore * 100)}%)` : ''}
              </Badge>
            )}
          </div>
          {c.addressText && <div className="muted">{c.addressText}</div>}
          {(c.phone || c.website || c.openingHoursRaw || (c.amenities && c.amenities.length > 0)) && (
            <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
              {[
                c.phone ? `ĐT: ${c.phone}` : '',
                c.openingHoursRaw ? `Giờ: ${c.openingHoursRaw}` : '',
                c.amenities && c.amenities.length > 0 ? `Tiện ích: ${c.amenities.join(', ')}` : '',
                c.website ? 'Có website' : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'provider',
      header: 'Nguồn & Bản quyền',
      render: c => (
        <div>
          <Badge tone="info">
            {c.sourceEngine ? PROVIDER_ENGINE_LABEL[c.sourceEngine] : PLACE_ORIGIN_LABEL[c.provider]}
          </Badge>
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
      header: 'Danh mục',
      render: c => (c.category ? PLACE_CATEGORY_LABEL[c.category] : '—'),
    },
    {
      key: 'coords',
      header: 'Tọa độ',
      render: c => (
        <div>
          <div>{formatCoords(c.location)}</div>
          {c.distanceMeters !== undefined && (
            <div className="muted" style={{ fontSize: 12 }}>
              {c.distanceMeters < 1000
                ? `${c.distanceMeters} m`
                : `${(c.distanceMeters / 1000).toFixed(1)} km`}
            </div>
          )}
        </div>
      ),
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

  const diagnosticWarnings = healthItems.filter(
    h => h.configured && (h.status === 'PERMISSION_DENIED' || h.status === 'OPEN' || h.status === 'RATE_LIMITED'),
  );

  return (
    <div className="page">
      <Link to="/places">← Danh sách địa điểm</Link>
      <PageHeader
        title="Nhập địa điểm từ nguồn ngoài"
        description="Tự động tổng hợp địa điểm thực tế tại Việt Nam từ OpenStreetMap (Overpass, Photon, Nominatim), Wikidata, Geoapify, Goong và Google Places (nếu cấu hình). Hỗ trợ chọn nhiều nguồn, nhập hàng loạt, kiểm duyệt và nhập dữ liệu mở."
      />

      <div className="toolbar" role="tablist" aria-label="Chế độ nhập địa điểm">
        <Button
          variant={tab === 'search' ? 'primary' : 'secondary'}
          role="tab"
          aria-selected={tab === 'search'}
          onClick={() => setTab('search')}
        >
          Tìm & nhập từ API
        </Button>
        <Button
          variant={tab === 'open-data' ? 'primary' : 'secondary'}
          role="tab"
          aria-selected={tab === 'open-data'}
          onClick={() => setTab('open-data')}
        >
          Nhập hàng loạt dữ liệu mở
        </Button>
        <Button
          variant={tab === 'stats' ? 'primary' : 'secondary'}
          role="tab"
          aria-selected={tab === 'stats'}
          onClick={() => setTab('stats')}
        >
          Thống kê nguồn & khu vực
        </Button>
      </div>

      {tab === 'open-data' && (
        <OpenDataImportPanel provinces={provinces} provincesLoading={provincesQuery.isPending} />
      )}

      {tab === 'stats' && <SourceStatsPanel />}

      {tab === 'search' && (
        <>
          {/* Trang thai hoat dong cua tung provider + chon nhieu nguon */}
          {healthItems.length > 0 && (
            <Card>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <strong style={{ fontSize: 14 }}>
                  Nguồn dữ liệu & trạng thái hoạt động{' '}
                  <span className="muted" style={{ fontWeight: 400 }}>
                    ({selectedProviders.length === 0 ? 'Đang dùng tất cả nguồn khả dụng' : `Đang lọc ${selectedProviders.length} nguồn`})
                  </span>
                </strong>
                <Button variant="ghost" small onClick={() => void healthQuery.refetch()}>
                  Kiểm tra lại trạng thái
                </Button>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                {ALL_PROVIDERS.filter(code => {
                  const info = healthItems.find(h => h.provider === code);
                  return !info || info.configured;
                }).map(code => {
                  const info = healthItems.find(h => h.provider === code);
                  const status = info?.status ?? 'HEALTHY';
                  const checked = selectedProviders.includes(code);
                  return (
                    <div
                      key={code}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 8px',
                        border: '1px solid var(--border, #e2e8f0)',
                        borderRadius: 8,
                      }}
                      title={info?.diagnosticHint || info?.lastError || info?.licenseNotice}
                    >
                      <Checkbox
                        label={PROVIDER_ENGINE_LABEL[code]}
                        checked={checked}
                        onChange={() => toggleProvider(code)}
                      />
                      <Badge tone={PROVIDER_HEALTH_TONE[status]}>
                        {PROVIDER_HEALTH_LABEL[status]}
                        {info?.lastLatencyMs ? ` · ${info.lastLatencyMs}ms` : ''}
                      </Badge>
                    </div>
                  );
                })}
              </div>
              {healthItems.some(h => !h.configured) && (
                <div style={{ marginTop: 6, fontSize: 12 }} className="muted">
                  Nguồn tùy chọn chưa cấu hình API key (tự động bỏ qua):{' '}
                  {healthItems
                    .filter(h => !h.configured)
                    .map(h => h.label)
                    .join(', ')}
                  {' '}— bổ sung key vào <code>backend/.env</code> để kích hoạt lại.
                </div>
              )}
              {diagnosticWarnings.length > 0 && (
                <div style={{ marginTop: 8, fontSize: 12 }} className="muted">
                  {diagnosticWarnings.map(w => (
                    <div key={w.provider}>
                      <strong>{w.label}:</strong> {w.lastError} {w.diagnosticHint ? `— ${w.diagnosticHint}` : ''}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Bo loc truc tiep */}
          <Card>
            <div className="form" role="search">
              <div className="form-grid">
                <TextField
                  label="Tìm kiếm"
                  placeholder="Tên quán, trà sữa, cà phê sách, nhà sách, Cầu Giấy, Sài Gòn…"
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

              {(hasActiveFilters || list.isFetching || shortSearchHint || radiusInvalid || selectedList.length > 0) && (
                <div className="toolbar">
                  {selectedList.length > 0 && (
                    <>
                      <Button onClick={() => { setBatchReport(undefined); setBatchModalOpen(true); }}>
                        Xem trước & nhập hàng loạt ({selectedList.length})
                      </Button>
                      <Button variant="ghost" onClick={() => setSelectedTokens({})}>
                        Bỏ chọn
                      </Button>
                    </>
                  )}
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
                  {list.data && !list.isPending && (
                    <span className="muted" style={{ fontSize: 13 }}>
                      Tìm thấy <strong>{list.data.pagination.total}</strong> ứng viên
                      {pageItems.filter(i => i.existingPlaceId).length > 0
                        ? ` · ${pageItems.filter(i => i.existingPlaceId).length} trùng trên trang này`
                        : ''}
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
        </>
      )}

      {/* Modal xem truoc & nhap hang loat */}
      {batchModalOpen && (
        <Modal
          title={batchReport ? 'Kết quả nhập hàng loạt' : `Xem trước & nhập hàng loạt (${selectedList.length} địa điểm)`}
          size="L"
          onClose={() => setBatchModalOpen(false)}
        >
          {!batchReport ? (
            <div className="stack">
              <div className="form-grid">
                <SelectField
                  label="Trạng thái sau khi nhập (kiểm duyệt)"
                  value={batchStatus}
                  onChange={e => setBatchStatus(e.target.value as 'DRAFT' | 'PUBLISHED')}
                  options={[
                    { value: 'DRAFT', label: 'Bản nháp (chờ kiểm duyệt)' },
                    { value: 'PUBLISHED', label: 'Xuất bản ngay' },
                  ]}
                />
                <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 8 }}>
                  <Checkbox
                    label="Cập nhật nếu đã tồn tại (không ghi đè trường đã xác minh)"
                    checked={batchUpdateExisting}
                    onChange={e => setBatchUpdateExisting(e.target.checked)}
                  />
                </div>
              </div>
              <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Tên địa điểm</th>
                      <th>Danh mục</th>
                      <th>Nguồn</th>
                      <th>Tình trạng trùng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedList.map(c => (
                      <tr key={c.candidateToken}>
                        <td>
                          <strong>{c.name}</strong>
                          {c.addressText && <div className="muted" style={{ fontSize: 12 }}>{c.addressText}</div>}
                        </td>
                        <td>{c.category ? PLACE_CATEGORY_LABEL[c.category] : 'Quán cà phê'}</td>
                        <td><Badge tone="info">{PLACE_ORIGIN_LABEL[c.provider]}</Badge></td>
                        <td>
                          {c.existingPlaceId ? (
                            <Badge tone="warning">Đã có (sẽ {batchUpdateExisting ? 'cập nhật an toàn' : 'bỏ qua'})</Badge>
                          ) : (
                            <Badge tone="success">Mới</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="modal-actions">
                <Button variant="ghost" onClick={() => setBatchModalOpen(false)}>Hủy</Button>
                <Button onClick={() => void runBatchImport()} loading={batchRunning}>
                  Xác nhận nhập ({selectedList.length})
                </Button>
              </div>
            </div>
          ) : (
            <div className="stack">
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Badge tone="info">Tổng xử lý: {batchReport.total}</Badge>
                <Badge tone="success">Tạo mới: {batchReport.created}</Badge>
                <Badge tone="info">Cập nhật: {batchReport.updated}</Badge>
                <Badge tone="warning">Trùng lặp: {batchReport.duplicates}</Badge>
                <Badge tone={batchReport.failed > 0 ? 'danger' : 'neutral'}>Thất bại: {batchReport.failed}</Badge>
              </div>
              <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Địa điểm</th>
                      <th>Kết quả</th>
                      <th>Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchReport.results.map((r, idx) => (
                      <tr key={`${r.name}-${idx}`}>
                        <td>
                          {r.placeId ? (
                            <Link to={`/places/${r.placeId}`} onClick={() => setBatchModalOpen(false)}>
                              {r.name}
                            </Link>
                          ) : (
                            r.name
                          )}
                        </td>
                        <td>
                          <Badge
                            tone={
                              r.status === 'CREATED'
                                ? 'success'
                                : r.status === 'UPDATED'
                                  ? 'info'
                                  : r.status === 'DUPLICATE'
                                    ? 'warning'
                                    : 'danger'
                            }
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className="muted">{r.message ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="modal-actions">
                <Button onClick={() => setBatchModalOpen(false)}>Đóng</Button>
              </div>
            </div>
          )}
        </Modal>
      )}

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
            <dt>Điện thoại / Website</dt>
            <dd>{[previewCandidate.phone, previewCandidate.website].filter(Boolean).join(' · ') || '—'}</dd>
            <dt>Giờ mở cửa gốc</dt>
            <dd>{previewCandidate.openingHoursRaw ?? '—'}</dd>
            <dt>Bản quyền</dt>
            <dd>{previewCandidate.licenseNotice ?? '—'}</dd>
            <dt>Hết hạn token</dt>
            <dd>{formatDateTime(previewCandidate.expiresAt)}</dd>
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
