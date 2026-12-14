# TV3 Progress

## 2026-11-22 – C01 Posts / Feed
- Status: implementation package prepared; not yet merged into repository branch.
- Added NestJS Posts module, Post/PostLike/PostSave schemas, DTO validation, controller and service.
- Added integration patch for `AppModule`.
- Pending: install dependencies, run `npm run typecheck` and `npm run build`, add integration tests, wire upload READY checks, stats contribution, and verify exact REST DTO mapping against the team's canonical G1 API spec.
- Reason: GitHub App connection returned 403 `Resource not accessible by integration` when creating `feature/tv3-posts`; no write was made to `nguyenphuc` or `main`.

## 2026-12-14 – Đối chiếu với báo cáo phân công và bổ sung
- 48/48 API đúng method + path theo bảng 7.3 (Reports USER chuyển sang `/users/me/reports`; AdminReports dùng `PUT …/assignment`, `POST …/decision`, thêm `eligible-assignees`).
- Contract trả về theo data dictionary G1 (PublicAuthor, isLiked/isSaved, Report.reason/resolution, UnreadCount.count, StatusMessage).
- Web Admin đủ 6 trang ADM-16/17/18/19/22/23 và 15 modal A35–A49; App đủ 2 tab + 20 modal U28–U45, U54, U55.
- Bằng chứng: xem nhật ký mục 4 trong `TV3_IMPLEMENTATION_PLAN.md`.
