# Hướng dẫn cấu hình nhà cung cấp địa điểm & nhập dữ liệu mở (StudySpace G1)

Tài liệu này hướng dẫn thiết lập các nguồn API địa điểm thực tế tại Việt Nam, xử lý lỗi `403` của Google Places API (New), đồng bộ index MongoDB và chạy bộ nhập dữ liệu mở hàng loạt (`Overture Maps`, `Foursquare Open Source Places`, `Geofabrik Vietnam`).

---

## 1. Kiến trúc nguồn dữ liệu & tuân thủ giấy phép

| Nguồn | Biến `.env` | Cần API Key | Cache | Nhập hàng loạt vào DB | Giấy phép / Điều khoản |
|---|---|---:|---:|---:|---|
| **OSM Overpass** (đa mirror) | `OSM_OVERPASS_URL`, `OSM_OVERPASS_MIRRORS` | Không | Có (5 phút) | Có | ODbL 1.0 (`© OpenStreetMap contributors`) |
| **Photon (Komoot OSM)** | `PHOTON_API_URL` | Không | Có (5 phút) | Có | ODbL 1.0 |
| **OSM Nominatim** (Geocode / Reverse) | `OSM_NOMINATIM_URL`, `OSM_USER_AGENT` | Không | Có (5 phút) | Có | ODbL 1.0 · giới hạn ≤ 1 req/giây |
| **Wikidata** (tìm kiếm + làm giàu ảnh/website) | `WIKIDATA_API_URL` | Không | Có (5 phút) | Có | CC0 1.0 Public Domain |
| **Geoapify Places API v2** | `GEOAPIFY_API_KEY` | Tùy chọn (Free 3.000 req/ngày) | Có | Có | © Geoapify · ODbL 1.0 |
| **Goong Maps Vietnam API** | `GOONG_API_KEY` | Tùy chọn (Free tier VN) | Có | Có | Goong Maps Vietnam API Terms |
| **Google Places API (New)** | `GOOGLE_PLACES_API_KEY` | Tùy chọn | **KHÔNG** | **KHÔNG** (bị chặn ở Backend) | Google Maps Platform TOS (chỉ lưu `providerPlaceId` & link nguồn) |
| **Overture Maps Places** (Open Data) | CLI / Web Admin | Không | — | Có (Stream) | CDLA-Permissive-2.0 / ODbL 1.0 |
| **Foursquare Open Source Places** | CLI / Web Admin | Không | — | Có (Stream) | Apache License 2.0 |
| **Geofabrik Vietnam OSM** | CLI / Web Admin | Không | — | Có (Stream) | ODbL 1.0 |

> **An toàn mặc định:** mọi provider không cấu hình API Key sẽ tự động được bỏ qua. Lỗi của một provider (403, 429, timeout, 502) **không bao giờ** làm thất bại toàn bộ tìm kiếm; circuit breaker sẽ tự tạm ngắt nguồn lỗi và hiển thị trạng thái chi tiết tại `ADM-08`.

---

## 2. Hướng dẫn lấy API Key & khắc phục lỗi 403 Google Places API (New)

### 2.1. Khắc phục lỗi `403 PERMISSION_DENIED` của Google Places API (New)
Backend gọi đúng endpoint mới `POST https://places.googleapis.com/v1/places:searchText` kèm `X-Goog-FieldMask` hợp lệ. Nếu nhận lỗi `403 PERMISSION_DENIED`, hãy kiểm tra đúng 4 mục trên [Google Cloud Console](https://console.cloud.google.com/):

1. **Bật đúng API mới:** vào **APIs & Services → Library**, tìm **`Places API (New)`** (`places.googleapis.com`) và bấm **Enable** *(không dùng Places API bản cũ/Legacy)*.
2. **Gắn Billing cho Project:** vào **Billing** và liên kết tài khoản thanh toán cho project (Google cấp hạn mức miễn phí hàng tháng cho Places API New, nhưng vẫn bắt buộc gắn Billing trước khi mở quyền gọi API).
3. **Kiểm tra giới hạn API Key:** vào **APIs & Services → Credentials → chọn API Key**:
   - **Application restrictions:** chọn **None** (khi chạy local dev) hoặc **IP addresses** (IP của máy chủ Backend). **KHÔNG** chọn *Websites / HTTP Referrers* vì Backend gọi trực tiếp server-to-server không có `Referer` header → luôn bị `403`.
   - **API restrictions:** chọn **Restrict key** → tích chọn **`Places API (New)`** (hoặc chọn *Don't restrict key* để thử trước).
4. **Dán vào `backend/.env`** (không commit `.env`) và khởi động lại Backend:
   ```env
   GOOGLE_PLACES_API_KEY=AIza...
   ```

### 2.2. Lấy `GEOAPIFY_API_KEY` (miễn phí 3.000 lượt/ngày, không cần thẻ tín dụng)
1. Đăng ký tài khoản miễn phí tại [myprojects.geoapify.com](https://myprojects.geoapify.com/).
2. Bấm **Add a new project** → đặt tên `StudySpace` → copy **API Key**.
3. Thêm vào `backend/.env`:
   ```env
   GEOAPIFY_API_KEY=your_geoapify_key
   ```

### 2.3. Lấy `GOONG_API_KEY` (bản đồ chuyên sâu địa chỉ & hẻm Việt Nam)
1. Đăng ký tại [account.goong.io](https://account.goong.io/).
2. Vào mục **API Keys** → tạo **REST API Key** (bật quyền *Place AutoComplete* và *Place Detail*).
3. Thêm vào `backend/.env`:
   ```env
   GOONG_API_KEY=your_goong_rest_key
   ```

---

## 3. Migration & đồng bộ Index MongoDB

StudySpace G1 sử dụng **MongoDB 7 + Mongoose**. Sau khi cập nhật mã nguồn, chạy lệnh sau để đồng bộ toàn bộ index (`2dsphere`, `sources.provider + providerPlaceId`, full-text `searchText`, compound `provinceCode + wardCode`, `origin`) và điền lại trường `searchText` không dấu + địa danh cũ/mới cho toàn bộ địa điểm hiện có:

```bash
cd backend
npm run migrate:places
```

---

## 4. Nhập dữ liệu mở hàng loạt (Streaming — không tốn RAM)

Hệ thống hỗ trợ 2 cách nhập hàng loạt: trực tiếp trên Web Admin (`ADM-08` → tab **Nhập hàng loạt dữ liệu mở**) hoặc chạy qua CLI (phù hợp cron job định kỳ hàng tuần/tháng). Mọi lần chạy lại đều **idempotent** (không tạo bản ghi trùng, không ghi đè các trường đã được admin khóa hoặc xác minh `VERIFIED`).

### 4.1. Overture Maps Places (Việt Nam)
Cài `overturemaps` CLI (`pip install overturemaps`) và tải theo bounding box Việt Nam dạng GeoJSONSeq:
```bash
overturemaps download --bbox=102.1,8.1,109.5,23.4 -f geojsonseq --type=place -o vietnam-overture.geojsonseq
cd backend
npm run import:places -- --source=overture --file=../vietnam-overture.geojsonseq --province=01 --status=DRAFT --update=true
```

### 4.2. Foursquare Open Source Places (Việt Nam)
Trích xuất các bản ghi `country = 'VN'` từ S3 Parquet sang CSV/NDJSON bằng DuckDB (nhanh, miễn phí):
```sql
COPY (
  SELECT fsq_place_id, name, latitude, longitude, address, locality, region, country, tel, website, fsq_category_labels
  FROM read_parquet('s3://fsq-os-places-us-east-1/release/dt=*/places/parquet/*.parquet')
  WHERE country = 'VN' AND date_closed IS NULL
) TO 'vietnam-foursquare.csv' (HEADER, DELIMITER ',');
```
Sau đó nhập streaming vào StudySpace:
```bash
cd backend
npm run import:places -- --source=foursquare --file=../vietnam-foursquare.csv --status=DRAFT --update=true
```

### 4.3. Geofabrik Vietnam OpenStreetMap (`vietnam-latest.osm.pbf`)
Tải từ [download.geofabrik.de/asia/vietnam-latest.osm.pbf](https://download.geofabrik.de/asia/vietnam-latest.osm.pbf), lọc POI học tập bằng `osmium`:
```bash
osmium tags-filter vietnam-latest.osm.pbf nwr/amenity=cafe,library,coworking_space,study_centre nwr/office=coworking nwr/shop=books,coffee,tea -o vn-study.osm.pbf
osmium export vn-study.osm.pbf -f geojsonseq -o vn-study.geojsonseq
cd backend
npm run import:places -- --source=geofabrik --file=../vn-study.geojsonseq --status=DRAFT --update=true
```

---

## 5. Kiểm tra nhanh các endpoint mới

- `GET /api/v1/admin/place-providers/health` — trạng thái, độ trễ, circuit breaker và gợi ý chẩn đoán của từng provider.
- `GET /api/v1/admin/place-candidates/search` — tìm kiếm đa nguồn (Overpass, Photon, Nominatim, Wikidata, Geoapify, Goong, Google Places), tự khử trùng & đánh dấu địa điểm đã tồn tại trong DB nội bộ.
- `POST /api/v1/admin/place-candidates/batch-import` — nhập hàng loạt ứng viên đã chọn (tự chặn `GOOGLE_PLACES` theo TOS).
- `POST /api/v1/admin/place-imports/open-data` & `GET /api/v1/admin/place-imports/jobs` — khởi chạy và theo dõi tiến độ nhập dữ liệu mở streaming.
- `GET /api/v1/admin/places/analytics/sources` — thống kê số lượng địa điểm trong CSDL theo nguồn, Tỉnh/Thành phố, danh mục và trạng thái.
