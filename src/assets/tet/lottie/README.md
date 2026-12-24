# Chỗ gắn Lottie cho giao diện Chúc mừng năm mới & Tết

Hiện App vẽ trang trí Tết bằng SVG (`src/shared/theme/tet/decorations.tsx`), không cần thư viện thêm.

Muốn dùng hoạt ảnh Lottie:

1. Đặt file vào thư mục này, ví dụ `tet-greeting.json` (khuyến nghị dưới 100 KB, không nhúng ảnh bitmap).
2. Cài `lottie-react-native` (cần `pod install` cho iOS và build lại Android) — việc thêm thư viện native cần thống nhất với nhóm trước.
3. Trong `src/shared/theme/tet/decorations.tsx`, thay `<GreetingArt />` bằng:

   ```tsx
   <LottieView source={require('../../../assets/tet/lottie/tet-greeting.json')} autoPlay loop style={{ width: 44, height: 44 }} />
   ```

Bật/tắt vẫn chỉ theo `SEASON_MODE` trong `src/shared/theme/noel/noelConfig.ts`.

Logo trong app mùa Tết không đặt ở đây: xem `src/assets/tet/logo-mark-tet.png` (176×176, tạo từ `logo-tet-source.png`).
