/**
 * FILE CẤU HÌNH DUY NHẤT của giao diện sự kiện Noel (chỉ App).
 *
 * Bật/tắt chỉ bằng code, không có nút ngoài giao diện. Muốn test, đổi đúng 1 dòng `NOEL_MODE` bên dưới:
 *   'auto'      → tự động theo khoảng ngày giờ NOEL_WINDOW (giá trị khi chạy thật)
 *   'force-on'  → ép bật giao diện Noel
 *   'force-off' → ép tắt, luôn dùng giao diện gốc
 *
 * Khi tắt hoặc ngoài khoảng thời gian, App dùng nguyên vẹn bảng màu gốc trong `theme/tokens.ts`
 * và không vẽ bất kỳ hiệu ứng/trang trí Noel nào. Không có dữ liệu hay chức năng nào phụ thuộc vào đây.
 */

export type NoelMode = 'auto' | 'force-on' | 'force-off';

/** Chế độ hiện tại. Chạy thật để 'auto'. */
export const NOEL_MODE: NoelMode = 'auto';

export type NoelMoment = {
  /** Ngày trong tháng, 1–31. */
  day: number;
  /** Tháng, 1–12. */
  month: number;
  /** Giờ, 0–23. */
  hour: number;
  /** Phút, 0–59. */
  minute: number;
};

/**
 * Khoảng thời gian Noel theo giờ của thiết bị, không gắn năm nên năm nào cũng tự áp dụng lại.
 * Tính cả phút kết thúc (23:59 nghĩa là đến hết 23:59:59).
 * Khoảng vắt qua năm mới cũng được, ví dụ từ 20/12 đến 02/01.
 */
export const NOEL_WINDOW: { start: NoelMoment; end: NoelMoment } = {
  start: { day: 15, month: 12, hour: 0, minute: 0 },
  end: { day: 26, month: 12, hour: 23, minute: 59 },
};

/**
 * Bảng màu cả app khi Noel bật (nút, tab, link, icon, nền, viền):
 *   'red'  → đỏ Noel, nổi bật
 *   'pine' → xanh thông, nhẹ nhàng gần bảng gốc
 * Bảng màu áp dụng khi mở app (hoặc reload JS khi dev), không đổi giữa chừng.
 */
export const NOEL_PALETTE: 'red' | 'pine' = 'red';

/** Tuyết rơi. Tự tắt khi người dùng bật "Giảm chuyển động" trong cài đặt máy. */
export const NOEL_SNOW = {
  enabled: true,
  /** Số bông tuyết cùng lúc; giữ khoảng 15–30 để nhẹ máy. */
  flakeCount: 24,
} as const;

/**
 * Ông già Noel cưỡi xe tuần lộc bay ngang phía trên màn hình và thả 1 hộp quà, mỗi lần vào app một lần.
 * Quà rơi xuống thì mở modal thông điệp (chọn ngẫu nhiên trong NOEL_GIFT_MESSAGES); modal chỉ đóng khi
 * người dùng bấm. Đang mở modal khác thì chờ đóng xong. Tự tắt khi bật "Giảm chuyển động".
 */
export const NOEL_SANTA = {
  enabled: true,
  /** Bay sau khi vào app bao lâu (giây). */
  firstDelaySeconds: 5,
  /** Thời gian bay ngang màn hình (giây). */
  flightSeconds: 8,
  /** Ra ngoài rồi quay lại app thì thả quà lần nữa. */
  replayOnReturn: true,
  /**
   * Phải rời app ít nhất bấy nhiêu giây mới tính là "vào lại", để mở chọn ảnh, xin quyền hay đăng nhập
   * Google (app cũng bị đưa xuống nền) không làm ông già Noel bay lại.
   */
  minAwaySeconds: 30,
} as const;

/** Thông điệp trong hộp quà; mỗi lần chọn ngẫu nhiên 1 câu, không lặp lại câu ngay trước đó. */
export const NOEL_GIFT_MESSAGES: readonly string[] = [
  'Chúc bạn một mùa Giáng sinh ấm áp và học đâu nhớ đó!',
  'Món quà hôm nay: thêm một chút kiên nhẫn cho bài khó nhất.',
  'Nghỉ năm phút, uống ngụm nước ấm rồi học tiếp nhé.',
  'Mỗi trang sách hôm nay là một món quà cho bạn của ngày mai.',
  'Chúc bạn tìm được góc học thật yên tĩnh và đầy cảm hứng.',
  'Giáng sinh an lành! Đừng quên khen bản thân vì đã cố gắng.',
  'Ông già Noel tin bạn sẽ qua môn thật nhẹ nhàng.',
  'Học ít mà chắc còn hơn học nhiều mà vội. Chúc bạn tập trung!',
  'Gửi bạn một chiếc tất Noel đầy điểm cao!',
  'Hôm nay rủ bạn bè cùng học đi, vui gấp đôi đấy.',
  'Một tách cà phê, một góc yên tĩnh, một mùa đông thật đẹp.',
  'Chúc bạn ngủ đủ giấc, bộ não cũng cần được nghỉ lễ.',
  'Kiến thức là món quà không ai lấy mất được.',
  'Mỗi bước nhỏ hôm nay đều đáng giá. Cứ đi tiếp nhé!',
  'Chúc bạn hạn nộp bài nhẹ nhàng như tuyết rơi.',
  'Giáng sinh này, hãy dành thời gian cho cả việc học lẫn người thân.',
  'Bạn đã làm tốt hơn bạn nghĩ đấy.',
  'Ông già Noel đã ghi tên bạn vào danh sách "chăm ngoan".',
  'Chúc bạn tìm ra lời giải cho câu hỏi khó nhất tuần này.',
  'Hít thở sâu, mỉm cười, rồi bắt đầu thôi!',
  'Một góc học tốt là một nửa thành công.',
  'Chúc bạn mùa thi thuận lợi và thật nhiều niềm vui.',
  'Nhớ chia sẻ góc học yêu thích của bạn với mọi người nhé.',
  'Mùa đông lạnh nhưng tinh thần học tập của bạn luôn ấm.',
  'Quà hôm nay: một buổi học không xao nhãng.',
  'Chúc mọi điều ước Giáng sinh của bạn đều thành hiện thực.',
  'Học xong nhớ thưởng cho mình một món ngon nhé.',
  'Từng chút một, bạn đang tiến gần đến mục tiêu.',
  'Chúc bạn luôn có những người bạn học thật tuyệt vời.',
  'Tắt thông báo, bật tập trung: món quà dành cho chính bạn.',
  'Giáng sinh vui vẻ! Mong bạn có một kỳ nghỉ thật trọn vẹn.',
  'Ông già Noel gửi bạn thêm một chút động lực mỗi ngày.',
  'Làm sai cũng không sao, quan trọng là bạn đã thử.',
  'Chúc bạn khám phá được một quán học mới thật ưng ý.',
  'Tri thức là ngọn đèn sáng nhất trong đêm đông.',
  'Một kế hoạch nhỏ cho ngày mai sẽ giúp bạn nhẹ nhõm hơn.',
  'Chúc bạn và gia đình một mùa lễ an lành, hạnh phúc.',
  'Hãy tự hào về những gì bạn đã học được trong năm nay.',
  'Đọc thêm một trang nữa thôi, rồi nghỉ ngơi thật xứng đáng.',
  'Năm mới sắp đến, chúc bạn thêm nhiều mục tiêu mới để chinh phục!',
];

/** Trang trí điểm nhấn. */
export const NOEL_DECORATIONS = {
  /** Đổi logo trong app sang `src/assets/noel/logo-mark-noel.png` (Welcome, Trang chủ). */
  logoImage: true,
  /** Mũ Noel vẽ bằng SVG đội lên logo gốc; chỉ dùng khi `logoImage` là false. */
  logoHat: true,
  /** Thẻ lời chúc dưới thanh trên cùng của Trang chủ. */
  homeGreeting: true,
} as const;
