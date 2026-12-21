# Cài MongoDB cho StudySpace (máy dev)

Backend tự tạo **mọi collection và index** khi khởi động (`MongooseModule.forRoot(..., { autoIndex: true })`).
Không cần import file `.json`/dump nào. Chỉ cần: MongoDB chạy dạng **replica set**, `.env` đúng,
rồi chạy các script seed.

> Vì sao bắt buộc replica set? Việc duyệt đề xuất địa điểm (TV2, `place-suggestions`) dùng
> transaction (`session.withTransaction`). MongoDB chạy đơn lẻ (standalone) sẽ báo lỗi
> `Transaction numbers are only allowed on a replica set member or mongos`.
> Replica set 1 node là đủ, không cần 3 máy.

## 1. Chạy MongoDB 7 dạng replica set 1 node

### Cách A — Docker (đơn giản nhất)

```bash
docker run -d --name studyspace-mongo -p 27017:27017 -v studyspace-mongo:/data/db \
  mongo:7 --replSet rs0 --bind_ip_all

# Khởi tạo replica set một lần (host phải là 127.0.0.1:27017 để backend chạy ngoài Docker kết nối được)
docker exec studyspace-mongo mongosh --quiet --eval \
  "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
```

Lần sau chỉ cần `docker start studyspace-mongo`.

### Cách B — MongoDB Community cài trên Windows

1. Cài MongoDB Community Server 7 và `mongosh`.
2. Mở `C:\Program Files\MongoDB\Server\7.0\bin\mongod.cfg` (quyền Administrator), thêm:
   ```yaml
   replication:
     replSetName: rs0
   ```
3. Khởi động lại service: `net stop MongoDB` rồi `net start MongoDB`.
4. Khởi tạo một lần: `mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"`

(macOS/Linux: thêm cùng đoạn `replication` vào `/etc/mongod.conf` hoặc `/opt/homebrew/etc/mongod.conf`, khởi động lại, rồi `rs.initiate` như trên.)

### Cách C — MongoDB Atlas

Atlas luôn là replica set. Dùng chuỗi kết nối Atlas, thêm tên database:
`MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/studyspace?retryWrites=true&w=majority`
và thêm IP máy bạn vào Network Access.

Kiểm tra: `mongosh --eval "rs.status().ok"` phải in `1`.

## 2. Cấu hình `backend/.env`

```bash
cd backend
cp .env.example .env
```

Các biến bắt buộc để server khởi động:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/studyspace
JWT_ACCESS_SECRET=<chuỗi >= 32 ký tự>      # node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
BREVO_API_KEY=<API key v3 của Brevo>        # xem docs/EMAIL_SETUP.md; key sai thì server vẫn chạy nhưng email OTP không gửi được
BREVO_SENDER_EMAIL=<email người gửi đã xác minh>
```

- `/studyspace` ở cuối URI là tên database; MongoDB tự tạo khi ghi lần đầu.
- URI mẫu `mongodb://127.0.0.1:27017/studyspace` dùng được với replica set ở trên (đã chạy thử).
  Nếu driver báo không tìm thấy server (thường do host trong `rs.initiate` khác `127.0.0.1`),
  dùng `mongodb://127.0.0.1:27017/studyspace?directConnection=true`.
- Để trống `FILE_S3_BUCKET` và `CLAMAV_HOST` khi dev: tệp upload lưu ở `backend/.uploads`, không cần S3/ClamAV.

## 3. Tạo dữ liệu ban đầu (theo thứ tự)

```bash
cd backend
npm install
npm run seed:taxonomy     # tỉnh/phường, trường, ngành, môn học, loại địa điểm, tiện ích (chạy lại an toàn)
npm run seed:admin        # tạo SUPER_ADMIN (SEED_ADMIN_EMAIL); để trống SEED_ADMIN_PASSWORD thì mật khẩu in ra MỘT lần
npm run migrate:places    # chỉ cần khi đã có dữ liệu places cũ: đồng bộ index 2dsphere/text + điền searchText
npm run start:dev
```

Tùy chọn — nhập địa điểm từ dữ liệu mở (cần tải file trước, xem `docs/PLACES_PROVIDERS_SETUP.md`):

```bash
npm run import:places -- --source=overture --file=C:\data\vn-overture.geojsonseq --province=01 --status=DRAFT
```

Kiểm tra:

- `GET http://localhost:3000/api/v1/health` → `{"status":"ok","database":"up"}`
- `GET http://localhost:3000/api/v1/taxonomies/subjects` → có danh sách môn học
- Đăng nhập Web Admin bằng tài khoản `seed:admin`.

## 4. Collection được tạo

| Nhóm | Collection |
| --- | --- |
| TV1 | users, admin_profiles, sessions, otp_challenges, user_devices, audit_logs, idempotency_keys, outbox_events |
| TV2 | taxonomy_items, places, place_files, place_history, place_import_jobs, place_attribute_definitions, place_suggestions, reviews, favorites |
| TV3 | posts, post_likes, post_saves, comments, documents, files, reports, notifications |

Index quan trọng của TV3 được tạo tự động: `files.expiresAt` (TTL — tự xóa phiên upload tạm hết hạn),
`reports.activeKey` (unique — chặn báo cáo trùng), `notifications.sourceEventId` (unique — một sự kiện một thông báo).

## 5. Việc hay gặp

| Việc | Lệnh |
| --- | --- |
| Xem dữ liệu | MongoDB Compass, kết nối `mongodb://127.0.0.1:27017/?directConnection=true` |
| Xóa sạch để làm lại | `mongosh studyspace --eval "db.dropDatabase()"` rồi chạy lại mục 3 |
| Sao lưu / khôi phục | `mongodump --db studyspace --out backup/` · `mongorestore --db studyspace backup/studyspace` |
| Chạy test backend | `npm test` (tự tạo rồi xóa DB `studyspace_test_*`); đổi máy bằng `TEST_MONGODB_URI=mongodb://127.0.0.1:27017` (chỉ phần host) |
| Lỗi `Transaction numbers are only allowed on a replica set member` | MongoDB đang chạy standalone → làm lại mục 1 |
| Lỗi `MONGODB_URI is required` | Thiếu `backend/.env` hoặc thiếu biến |
