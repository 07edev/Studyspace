# Chỗ gắn Lottie cho giao diện Noel

Hiện App vẽ trang trí Noel bằng SVG (`src/shared/theme/noel/decorations.tsx`), không cần thư viện thêm.

Muốn dùng hoạt ảnh Lottie:

1. Đặt file vào thư mục này, ví dụ `noel-greeting.json` (khuyến nghị dưới 100 KB, không nhúng ảnh bitmap).
2. Cài `lottie-react-native` (cần `pod install` cho iOS và build lại Android) — việc thêm thư viện native cần thống nhất với nhóm trước.
3. Trong `decorations.tsx`, thay `<GreetingArt />` bằng:

   ```tsx
   <LottieView source={require('../../../assets/noel/lottie/noel-greeting.json')} autoPlay loop style={{ width: 44, height: 44 }} />
   ```

Bật/tắt vẫn chỉ theo `src/shared/theme/noel/noelConfig.ts`.

Logo trong app mùa Noel không đặt ở đây: xem `src/assets/noel/logo-mark-noel.png` (176×176, tạo từ `logo-noel-source.png`).
