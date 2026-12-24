/**
 * FILE CẤU HÌNH TRUNG TÂM của giao diện sự kiện (chỉ App).
 *
 * Bật/tắt chỉ bằng code, không có nút ngoài giao diện. Muốn test, đổi đúng 1 dòng `SEASON_MODE` bên dưới:
 *   'auto'       → tự động theo lịch (Noel: 20/12–25/12; Chúc mừng năm mới & Tết: 26/12 dương → hết 15/01 âm)
 *   'force-noel' → ép bật giao diện Noel
 *   'force-tet'  → ép bật giao diện Chúc mừng năm mới & Tết
 *   'force-off'  → ép tắt, luôn dùng giao diện gốc
 *
 * Khi tắt hoặc ngoài khoảng thời gian, App dùng nguyên vẹn bảng màu gốc trong `theme/tokens.ts`
 * và không vẽ bất kỳ hiệu ứng/trang trí sự kiện nào. Không có dữ liệu hay chức năng nào phụ thuộc vào đây.
 */

export type SeasonMode = 'auto' | 'force-noel' | 'force-tet' | 'force-off';

/** Chế độ sự kiện hiện tại. Chạy thật để 'auto'. */
export const SEASON_MODE: SeasonMode = 'auto';

export type NoelMode = 'auto' | 'force-on' | 'force-off';

/** Giữ tương thích ngược cho các bài test Noel; chạy thật để 'auto'. */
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
 * Từ 00:00 ngày 26/12 dương lịch sẽ chuyển sang giao diện Chúc mừng năm mới & Tết.
 */
export const NOEL_WINDOW: { start: NoelMoment; end: NoelMoment } = {
  start: { day: 20, month: 12, hour: 0, minute: 0 },
  end: { day: 25, month: 12, hour: 23, minute: 59 },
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
  'Chúc bạn một mùa Giáng sinh ngập tràn yêu thương, một trái tim luôn ấm áp và một hành trình học tập đầy những thành công đáng nhớ. Merry Christmas! 🎄',

  'Giáng sinh này, mong rằng mọi nỗ lực thầm lặng của bạn sẽ được đền đáp bằng những kết quả xứng đáng và những niềm vui bất ngờ. 🎁',

  'Chúc bạn có đủ kiên trì để vượt qua những bài học khó, đủ tự tin để theo đuổi ước mơ và đủ yêu thương để tận hưởng từng khoảnh khắc của cuộc sống. ❤️',

  'Mong rằng ánh đèn lung linh của đêm Giáng sinh sẽ soi sáng con đường bạn đang đi, mang đến thật nhiều hy vọng, may mắn và những cơ hội tuyệt vời. ✨',

  'Dù năm vừa qua có bao nhiêu khó khăn, hãy tự hào vì bạn vẫn luôn cố gắng. Chúc bạn một mùa Giáng sinh bình yên và một năm mới rực rỡ hơn bao giờ hết. 🌟',

  'Ông già Noel có thể không mang đến cho bạn tất cả đáp án, nhưng mong rằng ông sẽ gửi tặng bạn thật nhiều may mắn, sự thông minh và những điểm số tuyệt vời. 🎅',

  'Chúc bạn luôn tìm được một góc nhỏ bình yên để học tập, một người bạn để sẻ chia và một lý do để mỉm cười mỗi khi bắt đầu ngày mới. ☕',

  'Giáng sinh là dịp để nhìn lại những điều tốt đẹp đã qua và hy vọng vào những điều tuyệt vời phía trước. Chúc mọi ước mơ của bạn từng bước trở thành hiện thực. 🎄',

  'Mong rằng mùa đông này sẽ không còn lạnh khi bạn có những người bạn chân thành, những khoảnh khắc đáng nhớ và một trái tim luôn tràn đầy nhiệt huyết. ❄️',

  'Chúc bạn mở sách là hiểu, làm bài là đúng, đi thi là trúng tủ, nhận điểm là mỉm cười và luôn gặp may mắn trên hành trình chinh phục tri thức. 📚',

  'Mỗi ngày bạn cố gắng đều là một món quà dành cho tương lai. Chúc bạn luôn giữ được niềm tin vào bản thân và không ngừng tiến về phía trước. 🎁',

  'Giáng sinh này, hãy tạm gác lại những áp lực và dành một chút thời gian cho bản thân. Bạn xứng đáng có những phút giây thật bình yên sau tất cả những cố gắng. 💝',

  'Chúc bạn có một mùa lễ thật đẹp bên những người mình yêu thương, cùng những tiếng cười ấm áp và những kỷ niệm sẽ còn mãi theo thời gian. 🥰',

  'Mong rằng mỗi trang sách bạn đọc, mỗi bài tập bạn hoàn thành và mỗi thử thách bạn vượt qua đều đưa bạn đến gần hơn với phiên bản mà bạn mong muốn trở thành. 📖',

  'Chúc bạn một Giáng sinh không còn lo lắng về deadline, không còn áp lực vì điểm số, chỉ có niềm vui, sự bình yên và những điều ngọt ngào nhất. 🎄',

  'Nếu hôm nay bạn cảm thấy mệt mỏi, hãy cho mình một khoảng thời gian nghỉ ngơi. Chúc bạn tìm lại nguồn năng lượng tích cực để tiếp tục hành trình của mình. 🌿',

  'Mong rằng những bông tuyết tưởng tượng của đêm Noel sẽ mang đi mọi muộn phiền và để lại trong bạn thật nhiều niềm tin, hạnh phúc cùng những hy vọng mới. ❄️',

  'Chúc bạn không chỉ đạt được những mục tiêu trong học tập mà còn tìm thấy niềm vui trong từng trải nghiệm, từng tình bạn và từng khoảnh khắc trưởng thành. 🌈',

  'Giáng sinh này, StudySpace gửi đến bạn một món quà nhỏ mang tên động lực. Mong rằng bạn sẽ luôn vững vàng trước khó khăn và tự tin theo đuổi những điều mình yêu thích. 🎁',

  'Chúc bạn có những buổi học thật hiệu quả, những giờ nghỉ thật thư giãn, những người bạn thật tuyệt vời và một mùa Giáng sinh thật đáng nhớ. ☃️',

  'Hãy tin rằng những cố gắng hôm nay sẽ trở thành thành quả của ngày mai. Chúc bạn luôn đủ mạnh mẽ để vượt qua thử thách và đủ kiên nhẫn để chờ đợi thành công. 💪',

  'Mong rằng trong mùa Giáng sinh này, bạn sẽ nhận được nhiều hơn những món quà vật chất: đó là sự yêu thương, niềm hạnh phúc và những lời động viên chân thành. 💖',

  'Chúc bạn bước qua những ngày cuối năm với một nụ cười thật tươi, một tâm hồn thật nhẹ nhàng và một danh sách những ước mơ đang chờ được thực hiện. ✨',

  'Không cần trở thành người giỏi nhất, chỉ cần mỗi ngày bạn tốt hơn chính mình của ngày hôm qua. Chúc bạn luôn tìm thấy niềm vui trên hành trình hoàn thiện bản thân. 🌱',

  'Ông già Noel đã gửi đến bạn một lời chúc đặc biệt: mong bạn luôn khỏe mạnh, học tập thuận lợi, gặp được những người tử tế và có thật nhiều lý do để hạnh phúc. 🎅',

  'Chúc những buổi học khuya của bạn sẽ được đền đáp bằng thành tích xứng đáng, những ngày cố gắng sẽ trở thành kỷ niệm đẹp và mọi ước mơ sẽ dần thành hiện thực. 🌙',

  'Giáng sinh không chỉ là mùa của những món quà mà còn là mùa của hy vọng. Mong rằng bạn sẽ luôn nhìn thấy ánh sáng ngay cả trong những ngày khó khăn nhất. 🕯️',

  'Chúc bạn tìm được những người bạn cùng chung mục tiêu, những không gian học tập đầy cảm hứng và những cơ hội giúp bạn phát triển mỗi ngày. 🤝',

  'Mong rằng năm mới đang đến sẽ mang theo thật nhiều cơ hội, những trải nghiệm thú vị và những thành công mà bạn từng mong đợi từ rất lâu. 🎉',

  'Chúc bạn luôn giữ được sự tò mò để khám phá thế giới, sự nhiệt huyết để theo đuổi đam mê và sự can đảm để bước ra khỏi vùng an toàn của mình. 🚀',

  'Trong đêm Giáng sinh lung linh này, mong mọi điều tốt đẹp nhất sẽ tìm đến bạn, mọi nỗi buồn sẽ dần tan biến và mọi niềm vui sẽ ở lại thật lâu. 🎄',

  'Chúc bạn có đủ thời gian cho việc học, đủ yêu thương dành cho gia đình, đủ chân thành dành cho bạn bè và đủ bình yên dành cho chính mình. ❤️',

  'Mỗi người đều có một hành trình riêng và một thời điểm riêng để tỏa sáng. Chúc bạn luôn tin tưởng vào con đường mình đã chọn và kiên trì bước tiếp. ⭐',

  'Giáng sinh này, mong bạn nhận được những tin nhắn yêu thương, những cái ôm ấm áp, những món quà bất ngờ và thật nhiều khoảnh khắc khiến bạn mỉm cười. 🎁',

  'Chúc bạn học tập không chỉ vì điểm số mà còn vì niềm vui khám phá những điều mới, vì ước mơ của bản thân và vì một tương lai mà bạn luôn mong muốn. 📚',

  'Hãy để mùa Giáng sinh khép lại những muộn phiền của năm cũ và mở ra một chương mới với thật nhiều năng lượng tích cực, niềm tin và những khởi đầu tốt đẹp. 🌟',

  'Mong rằng dù cuộc sống có bận rộn đến đâu, bạn vẫn luôn tìm được thời gian để chăm sóc bản thân, tận hưởng những điều giản dị và trân trọng những người bên cạnh. 💗',

  'Chúc bạn có một năm mới với bảng điểm thật đẹp, sức khỏe thật tốt, tình bạn thật bền lâu, ví tiền luôn đầy và những chuyến đi thật đáng nhớ. 🥳',

  'Cảm ơn bạn vì đã không ngừng cố gắng trong suốt thời gian qua. StudySpace chúc bạn một mùa Giáng sinh an lành và mong sẽ tiếp tục đồng hành cùng bạn trên hành trình phía trước. 💚',

  'Merry Christmas! Chúc bạn và những người thân yêu luôn mạnh khỏe, bình an, hạnh phúc. Mong năm mới sẽ là một hành trình rực rỡ với vô vàn cơ hội, thành công và những điều kỳ diệu đang chờ đón bạn. 🎄',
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
