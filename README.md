# StudySpace (G1)

Ứng dụng tìm nơi học, chia sẻ tài liệu và cộng đồng học tập. Nhóm 3 người; repo gồm ba phần:

| Thư mục | Nội dung | Công nghệ | Cổng |
| --- | --- | --- | --- |
| `/` (gốc), `src/`, `android/`, `ios/` | App di động | React Native CLI 0.88, TypeScript | Metro 8081 |
| `backend/` | API `/api/v1` | NestJS 11, MongoDB 7 (Mongoose 9) | 3000 |
| `web-admin/` | Web quản trị ([hướng dẫn](web-admin/README.md)) | React 19 + Vite 8 | 5173 |

Phạm vi G1: màn Welcome + 5 tab, không Drawer. Không có booking, thanh toán, gói đăng ký, chat realtime.

## Yêu cầu

- Node.js >= 22.11
- Docker Desktop (để chạy MongoDB), hoặc MongoDB 7 cài sẵn / Atlas: xem [docs/MONGODB_SETUP.md](docs/MONGODB_SETUP.md)
- App Android: JDK 17+, Android Studio + SDK, theo
  [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment). iOS chưa được kiểm tra (nhóm dùng Windows).

## Chạy nhanh

```sh
git clone https://github.com/07edev/Studyspace.git
cd Studyspace

# 1. Cài thư viện (một lần)
npm install                          # App
cd backend && npm install && cd ..   # Backend
cd web-admin && npm install && cd .. # Web Admin

# 2. MongoDB (replica set 1 node, tự khởi tạo)
docker compose up -d mongo

# 3. Cấu hình backend (một lần)
cd backend
cp .env.example .env                 # Windows PowerShell: copy .env.example .env
#   điền JWT_ACCESS_SECRET, BREVO_API_KEY, BREVO_SENDER_EMAIL (xem bên dưới)

# 4. Dữ liệu ban đầu (một lần)
npm run seed:taxonomy
npm run seed:admin                   # in mật khẩu Super Admin nếu để trống SEED_ADMIN_PASSWORD

# 5. Chạy toàn bộ dự án (MongoDB + Backend + Web Admin + App Android) bằng 1 lệnh ở gốc repo
cd ..
npm run dev

# Hoặc chỉ chạy Backend + Web Admin + Metro (không build lại Android):
# npm run dev:services
```

Kiểm tra: Backend `http://localhost:3000/api/v1/health` (`status: ok`), Swagger `http://localhost:3000/api/docs`, Web Admin `http://localhost:5173`.

Hoặc nếu muốn chạy từng phần riêng trong các terminal khác nhau, xem các mục [Backend](#backend), [Web Admin](#web-admin) và [App (Android)](#app-android) bên dưới.

## MongoDB

| Lệnh (ở gốc repo) | Việc |
| --- | --- |
| `docker compose up -d mongo` | Bật MongoDB ở `127.0.0.1:27017` |
| `docker compose ps` | Xem trạng thái (đợi `healthy`) |
| `docker compose stop` | Tắt, giữ dữ liệu |
| `docker compose down -v` | Tắt và **xóa toàn bộ dữ liệu** |

Backend chạy trên máy dùng `MONGODB_URI=mongodb://127.0.0.1:27017/studyspace`. Dữ liệu nằm trong volume Docker
`studyspace-mongo`. Đã có container `studyspace-mongo` tạo bằng `docker run` từ trước thì xóa nó trước
(`docker rm -f studyspace-mongo`); dữ liệu vẫn giữ.

Bắt buộc replica set vì một số nghiệp vụ dùng transaction; compose đã cấu hình sẵn.
Không dùng Docker: [docs/MONGODB_SETUP.md](docs/MONGODB_SETUP.md) (cài trên Windows hoặc Atlas).

## Backend

Các biến bắt buộc trong `backend/.env` (file này **không được commit**, mỗi người tự tạo từ `.env.example`):

| Biến | Giá trị |
| --- | --- |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/studyspace` |
| `JWT_ACCESS_SECRET` | Chuỗi >= 32 ký tự: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Gửi email OTP; bắt buộc để server khởi động. Xem [docs/EMAIL_SETUP.md](docs/EMAIL_SETUP.md) |

Tùy chọn: đăng nhập Google ([docs/GOOGLE_SIGNIN_SETUP.md](docs/GOOGLE_SIGNIN_SETUP.md)), nhà cung cấp địa điểm
([docs/PLACES_PROVIDERS_SETUP.md](docs/PLACES_PROVIDERS_SETUP.md)). Ở dev, không cấu hình S3 thì file tải lên lưu vào `backend/.uploads`.

| Lệnh (trong `backend/`) | Việc |
| --- | --- |
| `npm run start:dev` | Chạy dev, tự tải lại khi sửa code |
| `npm run build && npm start` | Build rồi chạy bản build |
| `npm run seed:taxonomy` | Tạo danh mục/thuộc tính địa điểm |
| `npm run seed:admin` | Tạo Super Admin `admin@studyspace.local` (thêm `-- --reset-password` để đặt lại mật khẩu) |
| `npm run migrate:places` | Cập nhật index địa điểm |
| `npm run typecheck`, `npm test` | Kiểm tra kiểu, chạy test (cần MongoDB) |

### Chạy backend bằng Docker (tùy chọn)

```sh
docker compose up -d --build         # ở gốc repo: MongoDB + backend, đọc backend/.env
docker compose logs -f backend
```

Trong container, backend tự dùng `mongodb://mongo:27017/studyspace?directConnection=true` (không cần sửa `.env`).
Backend trong Docker và `npm run start:dev` cùng dùng cổng 3000: chỉ chạy một trong hai.

## Web Admin

```sh
cd web-admin
npm run dev                          # http://localhost:5173
```

Đăng nhập bằng `admin@studyspace.local` và mật khẩu từ `npm run seed:admin`. Dev server chuyển `/api` sang
`http://localhost:3000`. Chi tiết: [web-admin/README.md](web-admin/README.md).

## App (Android)

```sh
npm start                            # Terminal 1: Metro
npm run android                      # Terminal 2: build và cài lên emulator/thiết bị
```

App tự tìm backend theo máy chạy Metro:

- Emulator: `http://10.0.2.2:3000/api/v1`.
- Thiết bị thật qua USB: `adb reverse tcp:8081 tcp:8081` và `adb reverse tcp:3000 tcp:3000`.
- Thiết bị cùng Wi-Fi: dùng IP LAN của máy chạy Metro.

Xem `src/shared/config.ts` và [docs/MOBILE_BASE_VERIFICATION.md](docs/MOBILE_BASE_VERIFICATION.md).
Đăng nhập Google cần emulator có **Google Play** (image `google_apis_playstore`) và email thử nằm trong **Test users**
của project Google Cloud.

Khi dùng chung cấu hình Backend, `GOOGLE_CLIENT_IDS` trong `backend/.env` phải chứa Web Client ID mà App dùng trong `src/shared/config.ts`. Có thể khai báo nhiều ID, phân cách bằng dấu phẩy như `.env.example`. Sau khi sửa `.env`, khởi động lại Backend. Các máy Android cần dùng đúng package `com.studyspace` và SHA-1 đã đăng ký trong dự án Google Cloud.

## Lỗi thường gặp

| Lỗi | Cách xử lý |
| --- | --- |
| `npm error Missing script: "seed:..."` | Chạy trong thư mục `backend/`, không phải gốc repo |
| `failed to connect to the docker API` | Docker Desktop chưa bật |
| `MONGODB_URI is required` | Thiếu `backend/.env` hoặc thiếu biến |
| `BREVO_API_KEY is required` | Điền Brevo trong `backend/.env` ([docs/EMAIL_SETUP.md](docs/EMAIL_SETUP.md)) |
| `Transaction numbers are only allowed on a replica set member` | MongoDB chưa chạy dạng replica set: dùng `docker compose up -d mongo` |
| `EADDRINUSE :3000` | Backend đang chạy ở nơi khác (container `studyspace-backend` hoặc terminal khác) |
| App không gọi được API | Kiểm tra backend chạy, `adb reverse tcp:3000 tcp:3000` với thiết bị USB |

## Kiểm tra trước khi tạo PR

```sh
npm run lint && npm run typecheck && npm test            # App
cd backend && npm run typecheck && npm test              # Backend (cần MongoDB)
cd web-admin && npm run typecheck && npm test            # Web Admin
```

## Tài liệu

- [docs/TEAM_WORKFLOW.md](docs/TEAM_WORKFLOW.md): cách làm việc nhóm với Git (đọc đầu tiên)
- [docs/MONGODB_SETUP.md](docs/MONGODB_SETUP.md): cài MongoDB, seed, lỗi thường gặp
- [docs/COMPONENTS.md](docs/COMPONENTS.md): component và công cụ dùng chung của App (đọc trước khi viết giao diện)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): kiến trúc App, điều hướng, modal, API client
- [backend/README.md](backend/README.md): decorator và dịch vụ dùng chung cho TV2/TV3
- [docs/TV1_API_CHECKLIST.md](docs/TV1_API_CHECKLIST.md): danh sách API của TV1 và trạng thái
- [docs/TV1_IMPLEMENTATION_PLAN.md](docs/TV1_IMPLEMENTATION_PLAN.md): kế hoạch và nhật ký tiến độ của TV1

## Phân công

| Người | Phụ trách |
| --- | --- |
| TV1 | Core/Identity: đăng nhập, người dùng, quản trị viên, nhật ký, base Backend/Web/App |
| TV2 | Địa điểm (Places) và phân loại (Taxonomy) |
| TV3 | Nội dung, tải file, báo cáo, thông báo |
