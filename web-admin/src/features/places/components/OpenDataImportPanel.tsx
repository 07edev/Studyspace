import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Page } from '@contracts/api';
import type {
  ImportJob,
  OpenDataImportRequest,
  OpenDataSource,
  PlaceCategory,
  TaxonomyItem,
} from '@contracts/places';
import { api } from '../../../lib/api';
import { formatDateTime } from '../../../lib/format';
import { queryKeys, useApiQuery } from '../../../lib/query';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  LoadingState,
  SelectField,
  TextField,
  useToast,
} from '../../../ui';
import {
  OPEN_DATA_SOURCE_OPTIONS,
  PLACE_CATEGORY_OPTIONS,
} from '../placeLabels';

type Props = {
  provinces: TaxonomyItem[];
  provincesLoading: boolean;
};

const JOB_STATUS_TONE: Record<ImportJob['status'], 'neutral' | 'info' | 'success' | 'danger'> = {
  PENDING: 'neutral',
  RUNNING: 'info',
  COMPLETED: 'success',
  FAILED: 'danger',
};

const JOB_STATUS_LABEL: Record<ImportJob['status'], string> = {
  PENDING: 'Đang chờ',
  RUNNING: 'Đang chạy',
  COMPLETED: 'Hoàn tất',
  FAILED: 'Lỗi',
};

export function OpenDataImportPanel({ provinces, provincesLoading }: Props) {
  const toast = useToast();
  const qc = useQueryClient();
  const [source, setSource] = useState<OpenDataSource>('OSM_OVERPASS');
  const [provinceCode, setProvinceCode] = useState('01');
  const [wardCode, setWardCode] = useState('');
  const [category, setCategory] = useState<PlaceCategory | ''>('');
  const [radiusText, setRadiusText] = useState('8000');
  const [filePath, setFilePath] = useState('');
  const [url, setUrl] = useState('');
  const [defaultStatus, setDefaultStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');
  const [updateExisting, setUpdateExisting] = useState(true);
  const [maxRecords, setMaxRecords] = useState('500');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string>();

  const wardsQuery = useApiQuery<Page<TaxonomyItem>>(
    queryKeys.taxonomies.wards(provinceCode),
    '/locations/wards',
    { enabled: provinceCode !== '', query: { provinceCode, limit: 500 } },
  );
  const jobsQuery = useApiQuery<Page<ImportJob>>(
    queryKeys.places.importJobs,
    '/admin/place-imports/jobs',
    { query: { limit: 15 } },
  );

  const provinceOptions = provinces.map(p => ({ value: p.code, label: p.name }));
  const wardOptions = (wardsQuery.data?.items ?? []).map(w => ({ value: w.code, label: w.name }));
  const needsFileOrUrl = source !== 'OSM_OVERPASS';

  const onStart = async (event: React.FormEvent) => {
    event.preventDefault();
    if (needsFileOrUrl && !filePath.trim() && !url.trim()) {
      setFormError('Vui lòng nhập đường dẫn tệp trên máy chủ hoặc URL dữ liệu mở (.geojsonseq / .ndjson / .csv / .gz).');
      return;
    }
    const payload: OpenDataImportRequest = {
      source,
      provinceCode: provinceCode || undefined,
      wardCode: wardCode || undefined,
      category: category || undefined,
      radiusMeters: radiusText.trim() ? Number(radiusText) : undefined,
      filePath: needsFileOrUrl && filePath.trim() ? filePath.trim() : undefined,
      url: needsFileOrUrl && url.trim() ? url.trim() : undefined,
      defaultStatus,
      updateExisting,
      maxRecords: maxRecords.trim() ? Number(maxRecords) : 500,
    };
    setFormError(undefined);
    setSubmitting(true);
    try {
      const job = await api.request<ImportJob>('/admin/place-imports/open-data', {
        method: 'POST',
        body: payload,
      });
      toast(`Đã khởi chạy tiến trình nhập dữ liệu mở (${job.source}).`, 'info');
      await qc.invalidateQueries({ queryKey: queryKeys.places.importJobs });
      await qc.invalidateQueries({ queryKey: queryKeys.places.sourceAnalytics });
    } catch (err) {
      setFormError((err as Error)?.message ?? 'Không thể khởi chạy tiến trình nhập dữ liệu mở.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack">
      <Card>
        <form className="form" onSubmit={onStart} noValidate>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>Nhập hàng loạt dữ liệu mở (Streaming · Không tốn RAM)</strong>
              <div className="muted" style={{ fontSize: 13 }}>
                Hỗ trợ quét trực tiếp OSM Overpass theo Tỉnh/Phường hoặc đọc luồng từng dòng tệp Overture Maps, Foursquare OS, Geofabrik Việt Nam. Tự động khử trùng và không ghi đè trường admin đã xác minh.
              </div>
            </div>
          </div>

          <div className="form-grid">
            <SelectField
              label="Nguồn dữ liệu mở *"
              value={source}
              onChange={e => setSource(e.target.value as OpenDataSource)}
              options={OPEN_DATA_SOURCE_OPTIONS}
            />
            <SelectField
              label="Tỉnh / Thành phố"
              placeholder={provincesLoading ? 'Đang tải…' : 'Toàn Việt Nam'}
              value={provinceCode}
              onChange={e => {
                setProvinceCode(e.target.value);
                setWardCode('');
              }}
              options={provinceOptions}
            />
            <SelectField
              label="Phường / Xã"
              placeholder={!provinceCode ? 'Chọn tỉnh/thành trước' : 'Tất cả phường/xã'}
              value={wardCode}
              onChange={e => setWardCode(e.target.value)}
              options={wardOptions}
              disabled={!provinceCode || wardsQuery.isPending}
            />
            <SelectField
              label="Lọc danh mục"
              placeholder="Tất cả danh mục học tập"
              value={category}
              onChange={e => setCategory(e.target.value as PlaceCategory | '')}
              options={PLACE_CATEGORY_OPTIONS}
            />
            <TextField
              label="Bán kính quét (mét)"
              type="number"
              min={500}
              max={25000}
              value={radiusText}
              onChange={e => setRadiusText(e.target.value)}
            />
            <TextField
              label="Giới hạn bản ghi"
              type="number"
              min={1}
              max={10000}
              value={maxRecords}
              onChange={e => setMaxRecords(e.target.value)}
            />
            <SelectField
              label="Trạng thái sau khi nhập"
              value={defaultStatus}
              onChange={e => setDefaultStatus(e.target.value as 'DRAFT' | 'PUBLISHED')}
              options={[
                { value: 'DRAFT', label: 'Bản nháp (chờ kiểm duyệt)' },
                { value: 'PUBLISHED', label: 'Xuất bản ngay' },
              ]}
            />
          </div>

          {needsFileOrUrl && (
            <div className="form-grid">
              <TextField
                label="Đường dẫn tệp trên máy chủ (.geojsonseq / .ndjson / .csv / .gz)"
                placeholder="vd: C:\data\vietnam-overture.geojsonseq.gz"
                value={filePath}
                onChange={e => setFilePath(e.target.value)}
              />
              <TextField
                label="Hoặc URL tải luồng dữ liệu mở"
                placeholder="https://..."
                value={url}
                onChange={e => setUrl(e.target.value)}
              />
            </div>
          )}

          <div className="toolbar">
            <Checkbox
              label="Cập nhật bản ghi trùng (giữ nguyên trường đã khóa / đã xác minh)"
              checked={updateExisting}
              onChange={e => setUpdateExisting(e.target.checked)}
            />
            <Button type="submit" loading={submitting}>
              Bắt đầu nhập dữ liệu mở
            </Button>
            <Button
              variant="secondary"
              type="button"
              onClick={() => void jobsQuery.refetch()}
              loading={jobsQuery.isFetching}
            >
              Làm mới tiến độ
            </Button>
          </div>
          {formError && <div className="form-error" role="alert">{formError}</div>}
        </form>
      </Card>

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <strong>Lịch sử & tiến độ tiến trình nhập dữ liệu</strong>
          <Button variant="ghost" small onClick={() => void jobsQuery.refetch()}>
            Tải lại
          </Button>
        </div>
        {jobsQuery.isPending && <LoadingState label="Đang tải tiến trình nhập…" />}
        {jobsQuery.error && <ErrorState error={jobsQuery.error} onRetry={() => void jobsQuery.refetch()} />}
        {jobsQuery.data && jobsQuery.data.items.length === 0 && (
          <EmptyState
            title="Chưa có tiến trình nhập nào"
            description="Chọn nguồn dữ liệu mở ở trên và bấm bắt đầu để đồng bộ hàng loạt vào cơ sở dữ liệu."
          />
        )}
        {jobsQuery.data && jobsQuery.data.items.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Nguồn</th>
                  <th>Trạng thái</th>
                  <th>Đã quét</th>
                  <th>Phù hợp</th>
                  <th>Tạo mới</th>
                  <th>Cập nhật</th>
                  <th>Trùng</th>
                  <th>Thất bại</th>
                  <th>Bắt đầu</th>
                </tr>
              </thead>
              <tbody>
                {jobsQuery.data.items.map(job => (
                  <tr key={job.id}>
                    <td>
                      <strong>{job.source}</strong>
                      {job.provinceCode && <div className="muted" style={{ fontSize: 12 }}>Tỉnh: {job.provinceCode}</div>}
                    </td>
                    <td>
                      <Badge tone={JOB_STATUS_TONE[job.status]}>{JOB_STATUS_LABEL[job.status]}</Badge>
                      {job.errors.length > 0 && (
                        <div className="muted" style={{ fontSize: 12 }} title={job.errors.join('\n')}>
                          {job.errors[0]}
                        </div>
                      )}
                    </td>
                    <td>{job.totalScanned}</td>
                    <td>{job.matchedStudy}</td>
                    <td><strong>{job.created}</strong></td>
                    <td>{job.updated}</td>
                    <td>{job.duplicatesSkipped}</td>
                    <td>{job.failed}</td>
                    <td>{formatDateTime(job.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
