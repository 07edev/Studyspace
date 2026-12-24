/**
 * Cấu hình giao diện sự kiện Chúc mừng năm mới & Tết Nguyên Đán (chỉ App).
 *
 * Thời gian tự động:
 *   - Bắt đầu: 00:00 ngày 26/12 dương lịch (ngay sau khi hết Noel 25/12)
 *   - Kết thúc: hết ngày Rằm tháng Giêng (15/01 âm lịch, tự động đổi theo lịch âm Việt Nam UTC+7)
 *
 * Muốn ép bật/tắt khi dev, đổi 1 dòng `SEASON_MODE` trong `src/shared/theme/noel/noelConfig.ts`.
 */

export const TET_WINDOW = {
  /** Ngày bắt đầu theo dương lịch (tính từ 00:00). */
  startSolar: { day: 26, month: 12 },
  /** Ngày kết thúc theo âm lịch (tính hết ngày 23:59:59). */
  endLunar: { day: 15, month: 1 },
} as const;

/**
 * Bảng màu cả app khi giao diện Tết bật:
 *   'red'  → đỏ son – vàng mai, nổi bật không khí Tết
 *   'gold' → vàng ấm – đỏ nhẹ, dịu mắt hơn
 */
export const TET_PALETTE: 'red' | 'gold' = 'red';

/** Hoa mai & hoa đào rơi nhẹ. Tự tắt khi bật "Giảm chuyển động". */
export const TET_BLOSSOMS = {
  enabled: true,
  /** Số bông hoa/cánh hoa cùng lúc; giữ khoảng 18–26 để nhẹ máy. */
  petalCount: 22,
} as const;

/**
 * Đèn lồng bay ngang phía trên màn hình và thả 1 phong bao lì xì, mỗi lần vào app một lần.
 * Bao lì xì rơi xuống thì mở modal lời chúc năm mới ngẫu nhiên; modal chỉ đóng khi người dùng bấm X.
 */
export const TET_FLYBY = {
  enabled: true,
  firstDelaySeconds: 5,
  flightSeconds: 8,
  replayOnReturn: true,
  minAwaySeconds: 30,
} as const;

/** Lời chúc đầu năm trong phong bao lì xì; chọn ngẫu nhiên, không lặp lại câu ngay trước đó. */
export const TET_WISH_MESSAGES: readonly string[] = [
  'Chúc mừng năm mới! Chúc bạn một năm bình an, nhiều sức khỏe, học đâu nhớ đó và chạm tới mọi mục tiêu đã đặt ra. 🧧',

  'Năm mới rực rỡ niềm vui, vạn sự hanh thông! Mong rằng mỗi buổi học trên StudySpace đều mang lại cho bạn thêm nhiều cảm hứng mới. 🌸',

  'Khai xuân đại cát! Chúc bạn thi đâu đỗ đó, điểm số thật đẹp, deadline luôn xong sớm và ví tiền lúc nào cũng rủng rỉnh. 🌼',

  'Chúc bạn một năm mới đủ kiên trì để đi đường dài, đủ tự tin để thử điều mới và đủ bình yên để tận hưởng từng ngày trẻ trung. ✨',

  'Mở phong bao lì xì đầu năm: gửi tặng bạn thật nhiều may mắn, sự minh mẫn trong mỗi kỳ thi và những người bạn đồng hành tuyệt vời. 🧧',

  'Năm mới đến rồi, hãy bỏ lại những áp lực năm cũ và đón chào một khởi đầu thật nhẹ nhàng, tích cực và đầy năng lượng bạn nhé! 🏮',

  'Chúc bạn luôn tìm được một góc học tập thật êm ái, một ly nước thật ngon và một tinh thần luôn sẵn sàng chinh phục tri thức. ☕',

  'Xuân sang an khang, học hành tấn tới! Mong rằng mọi nỗ lực âm thầm của bạn trong năm nay đều nở hoa thành trái ngọt. 🌸',

  'Chúc bạn năm mới không còn thức khuya chạy deadline, luôn giữ được nhịp sống cân bằng giữa học tập, nghỉ ngơi và yêu thương bản thân. 🌿',

  'Gửi bạn một chút lộc xuân từ StudySpace: chúc bạn đọc sách là hiểu, ôn bài là trúng, làm bài là chuẩn và luôn mỉm cười rạng rỡ. 📚',

  'Chúc gia đình bạn một năm mới dồi dào sức khỏe, sum vầy ấm áp và ngập tràn tiếng cười hạnh phúc. 🏡',

  'Năm mới vạn điều may! Mong rằng những ước mơ bạn còn ấp ủ sẽ dần trở thành hiện thực trong từng tháng ngày phía trước. 🌟',

  'Chúc bạn bước vào năm mới với trái tim ấm áp, đôi chân vững vàng và một danh sách thật nhiều trải nghiệm đáng nhớ. 🚀',

  'Hoa mai nở rộ, năm mới sang trang! Chúc bạn học tập thuận lợi, tình bạn bền lâu và lúc nào cũng gặp những người tử tế. 🌼',

  'Lì xì bạn một túi động lực không bao giờ cạn: cứ tiến từng bước nhỏ mỗi ngày, bạn sẽ bất ngờ với phiên bản của mình cuối năm đấy! 💪',

  'Chúc bạn năm mới tâm an, trí sáng, mỗi ngày đến lớp hay tự học đều là một ngày vui và đầy ý nghĩa. 📖',

  'Đầu xuân chúc bạn sức khỏe dồi dào, tinh thần phơi phới, gặp nhiều cơ hội tốt và gặt hái thật nhiều thành tích xuất sắc. 🏆',

  'Chúc mừng năm mới! Mong rằng ánh đèn lồng rực rỡ sẽ mang đến cho bạn thật nhiều hy vọng, niềm vui và những bất ngờ ngọt ngào. 🏮',

  'Năm mới chúc bạn luôn giữ được sự tò mò để khám phá điều hay và lòng can đảm để bước ra khỏi vùng an toàn của mình. 🌈',

  'Cảm ơn bạn đã đồng hành cùng StudySpace. Chúc bạn một năm mới thật rực rỡ, bình an và trọn vẹn mọi điều tốt đẹp nhất! ❤️',
];

/** Trang trí điểm nhấn Tết. */
export const TET_DECORATIONS = {
  /** Đổi logo trong app sang `src/assets/tet/logo-mark-tet.png` (Welcome, Trang chủ). */
  logoImage: true,
  /** Bông hoa mai vẽ bằng SVG gắn góc logo gốc; chỉ dùng khi `logoImage` là false. */
  logoEmblem: true,
  /** Thẻ lời chúc năm mới dưới thanh trên cùng của Trang chủ. */
  homeGreeting: true,
} as const;
