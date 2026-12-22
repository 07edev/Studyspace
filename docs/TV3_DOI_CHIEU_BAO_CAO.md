# Đối chiếu phần việc TV3 với báo cáo phân công (14/12/2026)

Nguồn yêu cầu: `StudySpace_G1_BaoCao_PhanTich_PhanCong_3Nguoi_Fullstack.docx` — mục 2.3 (C01–C09),
5.1–5.4 (cấu trúc base), 6.2 (collections TV3), 7.3 (48 API), 7.4 (query), 7.5 (DTO), 8.1/8.3/8.4
(ADM, Admin Modal, App Modal), 9.1–9.4 (ranh giới, interface, luồng tích hợp).

## 1. Kết luận trước khi sửa

Khung TV3 đã có đủ module, nhưng **chưa đạt** yêu cầu báo cáo ở các điểm sau:

| Nhóm | Hiện trạng trước khi sửa | Yêu cầu báo cáo |
| --- | --- | --- |
| Reports USER | `GET /reports/mine`, `GET /reports/{id}` | `GET /users/me/reports`, `GET /users/me/reports/{id}` |
| AdminReports | `PATCH …/assignment`, `PATCH …/decision`; thiếu `eligible-assignees` | `PUT …/assignment`, `POST …/decision`, `GET /admin/reports/eligible-assignees` (5 API) |
| Report DTO | `reasonCode` (có MISINFORMATION), trạng thái PENDING/DISMISSED, quyết định TAKE_DOWN/NO_VIOLATION, `assigneeId` | `reason` (INACCURATE_INFO…), OPEN/ASSIGNED/RESOLVED/REJECTED, RESOLVE/REJECT + `resolution`, `adminId` + `note`, trả `ReportResolutionResult` |
| Report target | Chỉ POST/COMMENT/DOCUMENT | PLACE/REVIEW/POST/COMMENT/DOCUMENT/USER; thao tác qua service của owner |
| PublicAuthor | Post/Comment/Report chỉ trả `authorId`/`reporterId` | `author`/`reporter: PublicAuthor` |
| Post | `liked`/`saved` | `isLiked`/`isSaved` |
| ContentModerate | Bắt buộc `expectedVersion`; sai trạng thái trả `VERSION_CONFLICT` | `{action, reason}`; sai trạng thái `INVALID_STATE_TRANSITION` |
| Mã HTTP | `/files/uploads/{id}/complete`, `download-access`, `read-all` trả 201; upload sai MIME/size trả 422 | 200; 413 `FILE_TOO_LARGE`, 415 `FILE_TYPE_UNSUPPORTED` |
| Notifications | `{unreadCount}`, read-all `{updatedCount}`, type `POST_RESULT` ngoài enum, không có consumer cho TV2 | `UnreadCount {count}`, `StatusMessage`, enum G1, nhận `SuggestionDecided`/NotificationEvent |
| Files | TTL `expiresAt` không được tạo (index khai báo 2 lần) | TTL file tạm |
| Admin comments | Không có `q` | `q, postId, status` |
| Web Admin | ADM-19, ADM-23 không có trang; không có A41 preview, A45 chọn người, A46 resolution, A48; chỉ lọc theo trạng thái | Đủ 6 trang + 15 modal, lọc theo bảng 7.4 |
| App | Thiếu U28, U30 (chi tiết), U31 nháp, U37, U42, U44, U45 badge/điều hướng, U55; lý do báo cáo sai enum | Đủ 20 modal U28–U45, U54, U55 |
| Test | Không có test Documents; test like/save mâu thuẫn idempotency | Test theo từng hạng mục |

## 2. Sau khi sửa — bao phủ

- **API (48/48)**: Posts 11, Comments 4, Documents 6, Uploads 5, Reports 3, Notifications 4,
  AdminPosts 3, AdminComments 3, AdminDocuments 4, AdminReports 5 — đúng method/path/mã HTTP.
- **Web Admin**: ADM-16 (A35–A37), ADM-17 (A38–A40), ADM-18, ADM-19 (A41–A44, route
  `documents/:documentId`), ADM-22 (A45), ADM-23 (A46–A49, route `reports/:reportId`; A48 dùng
  `UserStatusDialog` + API của TV1).
- **App**: tab Cộng đồng (USR-18, U28, U29), U30 (route `post-comments`), U31–U36; tab Tài liệu
  (USR-23, U37), U38–U44; U45; U54/U55.

## 3. Ranh giới với TV1/TV2 (không sửa phần của người khác)

- Không sửa file nào của TV1 trong `backend/src/common`, `auth`, `identity`, `users`, `admin-users`,
  `audit`, `outbox`, `stats`, `idempotency`, và không sửa `src/shared/*`, `web-admin/src/{lib,ui,auth}`.
- Chỉ chạm 3 file dùng chung ở đúng mục của TV3:
  - `web-admin/src/app/registry.tsx`: thêm `extraRoutes` cho mục ADM-18 và ADM-22 (TV3).
  - `src/navigation/types.ts`: mở rộng `targetType` của route `report-content` (TV3) để TV2/TV1 mở U54.
  - `src/navigation/ModalHost.tsx`: đổi tiêu đề route `post-comments` (TV3) thành "Chi tiết bài viết".
- TV3 gọi TV1 qua interface: `UsersService.publicProfile` (PublicAuthor), `AdminUsersService.changeStatus`
  (SUSPEND_USER, vẫn kiểm `USERS.UPDATE`), `AuditService`, `OutboxService`, `StatsRegistry`.
- Kiểu dữ liệu TV3 cho Web Admin nằm ở `web-admin/src/features/content/types.ts`; `AdminPost/AdminComment/
  AdminDocument/AdminReport` cũ trong `src/shared/contracts/admin.ts` (của TV1) không còn được dùng —
  TV1 có thể xóa khi tiện.

## 4. Việc bàn giao cho thành viên khác

- **TV2**: đăng ký handler PLACE/REVIEW vào `ReportTargetRegistry` (export từ `ReportsModule`, ví dụ
  trong `backend/src/modules/reports/ports.ts`); phát outbox `SUGGESTION_DECIDED`
  `{ recipientId, suggestionId, action: 'APPROVE' | 'REJECT', reason? }`; mở U54 bằng
  `open({ name: 'report-content', targetType: 'REVIEW', targetId })`.
- **TV1**: (1) áp `tv1-tests-after-tv3-integration.patch` — 2 test cũ giả định TV3 chưa kết nối
  (dashboard chỉ có số của TV1, avatar trả 503); (2) thêm lối vào U45 "Thông báo" và "Báo cáo của tôi"
  ở tab Cá nhân (TV3 đã có lối vào trong tab Cộng đồng); (3) sửa đường dẫn TV3 trong `.github/CODEOWNERS`
  (`/backend/src/modules/{posts,comments,documents,files,reports,notifications,authors}/`,
  `/src/features/{community,documents,reports,notifications}/`, `/web-admin/src/features/content/`).
- **Dữ liệu cũ**: `ReportsService` tự chuyển các báo cáo đã lưu theo tên cũ (`reasonCode`, PENDING,
  DISMISSED, MISINFORMATION) sang tên G1 khi khởi động; chạy nhiều lần không ảnh hưởng.

## 5. Kiểm chứng

| Phần | Lệnh | Kết quả |
| --- | --- | --- |
| Backend | `npm --prefix backend run typecheck && npm --prefix backend run build` | Đạt |
| Backend E2E TV3 | `TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npx vitest run test/posts-comments.e2e.spec.ts test/files.e2e.spec.ts test/documents.e2e.spec.ts test/reports-notifications.e2e.spec.ts` (MongoDB 7, replica set 1 node) | 18/18 đạt |
| Web Admin | `npm --prefix web-admin run build`; `npx vitest run src/features/content` | Đạt; 7/7 |
| App | `npm run typecheck`; `npx eslint src/features/{community,documents,reports,notifications}`; `npx jest __tests__/tv3Content.test.tsx` | Đạt; 0 lỗi; 5/5 |

Chưa kiểm được: thiết bị Android/iOS thật, S3 + ClamAV thật (test dùng storage/scanner giả lập).
