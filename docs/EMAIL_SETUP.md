# Cấu hình email (Brevo) cho StudySpace

Toàn bộ email của hệ thống (OTP xác minh đăng ký, đặt lại mật khẩu, đổi email liên hệ và email mời quản trị viên) được gửi qua **Brevo Transactional Email API (HTTP REST v3)** tại `https://api.brevo.com/v3/smtp/email`.

- Bắt buộc cấu hình `BREVO_API_KEY` và `BREVO_SENDER_EMAIL` ở cả `development` và `production`. Thiếu hoặc sai định dạng email người gửi thì backend sẽ từ chối khởi động (không fallback in OTP ra console).
- Chỉ trong môi trường test tự động (`NODE_ENV=test`) backend mới dùng `TestMailService` trong bộ nhớ để không gửi email thật ra ngoài.

## Thiết lập Brevo

1. Đăng ký tài khoản tại [brevo.com](https://www.brevo.com/) và xác minh email tài khoản.
   - Gói miễn phí hỗ trợ 300 email/ngày, không cần thẻ thanh toán và không bắt buộc sở hữu tên miền riêng.
2. Xác minh người gửi: vào **Senders, Domains & Dedicated IPs → Senders**, thêm địa chỉ email người gửi và nhấn link xác nhận trong hộp thư.
3. Tạo API key v3: vào **SMTP & API → API Keys**, nhấn **Generate a new API key** (khóa bắt đầu bằng `xkeysib-...`; lưu lại ngay vì Brevo chỉ hiển thị một lần).
4. Điền vào `backend/.env`:

```dotenv
BREVO_API_KEY=xkeysib-<API key vừa tạo>
BREVO_SENDER_EMAIL=<email người gửi đã xác minh trên Brevo>
BREVO_SENDER_NAME=StudySpace
```

Biến tùy chọn (thường không cần đổi):
- `BREVO_API_URL`: mặc định `https://api.brevo.com/v3/smtp/email`.
- `BREVO_TIMEOUT_MS`: mặc định `15000` (15 giây).

## Kiểm tra gửi mail thật

```powershell
cd backend
npm run mail:test -- <email nhận thử>
```

Lệnh sẽ gửi một email OTP mẫu (mã giả `000000`) qua Brevo bằng cấu hình trong `backend/.env`.
Nếu nhận được email là cấu hình đã hoạt động (nếu vào thư rác, đánh dấu "Không phải thư rác").

### Lỗi thường gặp

- `HTTP 401 (unauthorized)`: `BREVO_API_KEY` sai, bị thu hồi hoặc copy nhầm SMTP key thay vì API key v3.
- `HTTP 400 (invalid_parameter)`: `BREVO_SENDER_EMAIL` chưa được xác minh trong mục **Senders** của Brevo.
- `503 MAIL_DELIVERY_FAILED`: xem log backend để biết mã HTTP/chi tiết từ Brevo (log không bao giờ in mã OTP hay API key).

Không commit `backend/.env`. Nếu lộ `BREVO_API_KEY`, hãy thu hồi và tạo khóa mới ngay trên bảng điều khiển Brevo.

## SMS (số điện thoại)

Chưa tích hợp, có chủ đích:

- Số điện thoại là tùy chọn trong G1; mọi luồng chính (đăng ký, đặt lại mật khẩu) dùng email.
- Gửi SMS OTP ở Việt Nam cần đăng ký thương hiệu (brandname) với nhà mạng và trả phí theo tin.
- Vì vậy đổi số điện thoại (`/auth/contact/change-request` với `channel: PHONE`) trả `503 SMS_NOT_CONFIGURED` kèm thông báo tiếng Việt, thay vì giả vờ gửi.

Khi cần hỗ trợ SMS, hiện thực `sendOtp({ phone })` và trả `canSendSms() = true` trong `backend/src/modules/auth/mail.service.ts`.
