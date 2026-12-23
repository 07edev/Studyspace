# Kế hoạch triển khai TV1

Kế hoạch tiếp nối bản đã lưu trong lịch sử Git trước commit `41364e3`. TV1 phụ trách Core/Identity, nền tảng App, Backend và Web Admin. Các tính năng Places/Taxonomy và Content thuộc phạm vi TV2/TV3.

## Công việc tiếp theo

- I01 (U01–U04) — hoàn thiện trải nghiệm đăng ký, đăng nhập, Google, xác minh email và quên mật khẩu. Đã triển khai đợt sửa ngày 23/12/2026.
- Kiểm tra đăng nhập Google bằng tài khoản thật trên Android của các thành viên và nhận OTP qua email thật.
- REL01 — kiểm tra luồng demo tích hợp App, Backend, Web Admin, cùng các chức năng TV2/TV3 đã bàn giao.

## Nhật ký tiến độ và quyết định

| Ngày | Task | Việc thực hiện | Bằng chứng và giới hạn |
| --- | --- | --- | --- |
| 23/12/2026 | I01 | Gọn form xác thực, thêm hiện/ẩn mật khẩu và chuyển ô nhập bằng bàn phím. Khóa modal, yêu cầu API và thao tác gửi lại OTP trong khi xử lý. | Đã xem giao diện đăng nhập và đăng ký trên Android emulator. |
| 23/12/2026 | I01 | Gắn OTP với thông tin đăng ký tương ứng. Khi kích hoạt đăng ký chưa xác minh bằng Google, loại bỏ mật khẩu và số điện thoại chưa được tin cậy. Chỉ tự liên kết tài khoản email hiện có khi Google có thẩm quyền xác minh địa chỉ, hoặc tài khoản đã liên kết. | Backend typecheck/build đạt. 76/76 bài kiểm thử auth, giới hạn yêu cầu, mail và quản trị đạt trên MongoDB kiểm thử riêng. App typecheck, lint các file đã sửa và 43/43 bài kiểm thử auth/modal/gate đạt. Chưa thử bằng tài khoản Google hoặc hộp thư thật. Cần khởi động lại Backend local để sử dụng bản mới. |
