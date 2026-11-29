import type { PlaceSourceStats } from '@contracts/places';
import { queryKeys, useApiQuery } from '../../../lib/query';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState } from '../../../ui';
import {
  PLACE_CATEGORY_LABEL,
  PLACE_ORIGIN_LABEL,
  PLACE_STATUS_LABEL,
  PLACE_STATUS_TONE,
} from '../placeLabels';

export function SourceStatsPanel() {
  const statsQuery = useApiQuery<PlaceSourceStats>(
    queryKeys.places.sourceAnalytics,
    '/admin/places/analytics/sources',
  );

  if (statsQuery.isPending) return <LoadingState label="Đang tải thống kê địa điểm theo nguồn & khu vực…" />;
  if (statsQuery.error) return <ErrorState error={statsQuery.error} onRetry={() => void statsQuery.refetch()} />;
  const data = statsQuery.data;
  if (!data) return null;

  return (
    <div className="stack">
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <strong>Tổng quan dữ liệu địa điểm trong hệ thống</strong>
            <div className="muted" style={{ fontSize: 13 }}>
              Tổng số địa điểm đang hoạt động (không tính đã xóa): <strong>{data.total}</strong>
            </div>
          </div>
          <Button variant="secondary" small onClick={() => void statsQuery.refetch()} loading={statsQuery.isFetching}>
            Cập nhật thống kê
          </Button>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          {data.byStatus.map(row => (
            <Badge key={row.status} tone={PLACE_STATUS_TONE[row.status]}>
              {PLACE_STATUS_LABEL[row.status]}: {row.count}
            </Badge>
          ))}
          {data.byCategory.map(row => (
            <Badge key={row.category} tone="info">
              {PLACE_CATEGORY_LABEL[row.category]}: {row.count}
            </Badge>
          ))}
        </div>
      </Card>

      {data.total === 0 ? (
        <EmptyState
          title="Chưa có địa điểm nào trong cơ sở dữ liệu"
          description="Hãy chọn ứng viên ở tab Tìm & nhập từ API hoặc chạy nhập dữ liệu mở hàng loạt để xây dựng dữ liệu."
        />
      ) : (
        <div className="form-grid">
          <Card>
            <strong style={{ display: 'block', marginBottom: 10 }}>Phân bố theo nguồn dữ liệu</strong>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Nguồn</th>
                    <th>Số địa điểm</th>
                    <th>Tỷ lệ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byOrigin.map(row => (
                    <tr key={row.origin}>
                      <td><Badge tone="neutral">{PLACE_ORIGIN_LABEL[row.origin] ?? row.origin}</Badge></td>
                      <td><strong>{row.count}</strong></td>
                      <td>{data.total > 0 ? `${Math.round((row.count / data.total) * 100)}%` : '0%'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <strong style={{ display: 'block', marginBottom: 10 }}>Phân bố theo khu vực (Tỉnh / Thành phố)</strong>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tỉnh / Thành phố</th>
                    <th>Số địa điểm</th>
                    <th>Tỷ lệ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byProvince.map(row => (
                    <tr key={row.provinceCode}>
                      <td>{row.provinceName ?? row.provinceCode}</td>
                      <td><strong>{row.count}</strong></td>
                      <td>{data.total > 0 ? `${Math.round((row.count / data.total) * 100)}%` : '0%'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
