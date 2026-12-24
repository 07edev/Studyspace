/**
 * Giao diện HTML của email StudySpace: bản thường (xanh thương hiệu) và bản Noel (đỏ, vàng, tuyết).
 * Viết bằng bảng và style nội tuyến để hiển thị đúng trên Gmail, Outlook, Apple Mail.
 * Phần đầu là ảnh GIF động (logo + tuyết/đốm sáng, sinh bằng scripts/generate-mail-banners.py) qua URL
 * công khai (`MAIL_PUBLIC_BASE_URL`); thiếu URL thì dùng huy hiệu chữ tĩnh thay logo.
 * Không dùng CSS animation: Gmail bỏ qua, còn GIF chạy trên hầu hết hộp thư (Outlook desktop hiện khung đầu).
 */

export type MailTheme = 'default' | 'noel' | 'tet';

export const MAIL_BANNER_FILES: Record<MailTheme, string> = {
  default: 'banner.gif',
  noel: 'banner-noel.gif',
  tet: 'banner-tet.gif',
};

export const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string,
  );

type Palette = {
  page: string;
  card: string;
  headerBg: string;
  headerText: string;
  headerSub: string;
  accent: string;
  ink: string;
  muted: string;
  codeBg: string;
  codeBorder: string;
  codeText: string;
  footerBg: string;
};

const PALETTES: Record<MailTheme, Palette> = {
  default: {
    page: '#EEF3F0',
    card: '#FFFFFF',
    headerBg: '#285C49',
    headerText: '#FFFFFF',
    headerSub: '#CFE5DA',
    accent: '#285C49',
    ink: '#182E28',
    muted: '#66766E',
    codeBg: '#F1F7F4',
    codeBorder: '#CFE5DA',
    codeText: '#1F4A3A',
    footerBg: '#F7FAF8',
  },
  noel: {
    page: '#F6EDE8',
    card: '#FFF8F2',
    headerBg: '#B3262D',
    headerText: '#FFFFFF',
    headerSub: '#FFE7A3',
    accent: '#B3262D',
    ink: '#2A1714',
    muted: '#7A625C',
    codeBg: '#FFFFFF',
    codeBorder: '#E9B949',
    codeText: '#8E1B22',
    footerBg: '#FBEFE6',
  },
  tet: {
    page: '#FBF1E4',
    card: '#FFF9F0',
    headerBg: '#C41E24',
    headerText: '#FFFFFF',
    headerSub: '#FFE799',
    accent: '#C41E24',
    ink: '#2A1812',
    muted: '#73594F',
    codeBg: '#FFFFFF',
    codeBorder: '#F5B82E',
    codeText: '#9B181E',
    footerBg: '#FDF0DF',
  },
};

const FONT = `'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

export type LayoutInput = {
  theme: MailTheme;
  /** Dòng xem trước trong hộp thư, không hiện trong thân mail. */
  preheader: string;
  heading: string;
  /** HTML đã escape. */
  bodyHtml: string;
  /** Ảnh GIF động đầu mail; không có thì vẽ huy hiệu chữ. */
  bannerUrl?: string;
};

/** Huy hiệu chữ khi chưa có URL công khai cho ảnh đầu mail. */
function badge(theme: MailTheme, p: Palette) {
  const emblem =
    theme === 'noel'
      ? `<div style="font-size:20px;line-height:20px;margin-bottom:-6px">🎅</div>`
      : theme === 'tet'
        ? `<div style="font-size:20px;line-height:20px;margin-bottom:-6px">🏮</div>`
        : '';
  return `${emblem}<div style="width:64px;height:64px;line-height:64px;border-radius:16px;background:#FFFFFF;color:${p.accent};font:800 30px ${FONT};text-align:center">S</div>`;
}

export function renderLayout({ theme, preheader, heading, bodyHtml, bannerUrl }: LayoutInput): string {
  const p = PALETTES[theme];
  const festive = theme !== 'default';
  const topOrnament =
    !bannerUrl && theme === 'noel'
      ? `<div style="color:#FFFFFF;opacity:.7;font-size:14px;letter-spacing:14px;line-height:14px;margin-bottom:14px">❄ ✦ ❄ ✦ ❄</div>`
      : !bannerUrl && theme === 'tet'
        ? `<div style="color:#FFE799;opacity:.85;font-size:14px;letter-spacing:14px;line-height:14px;margin-bottom:14px">✦ ✿ ✦ ✿ ✦</div>`
        : '';
  const kicker =
    theme === 'noel'
      ? `<div style="color:${p.headerSub};font:700 12px ${FONT};letter-spacing:2px;text-transform:uppercase;margin-top:14px">Giáng sinh an lành</div>`
      : theme === 'tet'
        ? `<div style="color:${p.headerSub};font:700 12px ${FONT};letter-spacing:2px;text-transform:uppercase;margin-top:14px">Chúc mừng năm mới</div>`
        : '';
  const garland =
    theme === 'noel'
      ? `<tr><td style="height:6px;line-height:6px;font-size:0;background:repeating-linear-gradient(90deg,#E9B949 0 18px,#2E8B57 18px 36px,#B3262D 36px 54px);background-color:#E9B949">&nbsp;</td></tr>`
      : theme === 'tet'
        ? `<tr><td style="height:6px;line-height:6px;font-size:0;background:repeating-linear-gradient(90deg,#F5B82E 0 22px,#C41E24 22px 44px,#F48FB1 44px 66px);background-color:#F5B82E">&nbsp;</td></tr>`
        : '';
  const footerNote =
    theme === 'noel'
      ? 'Chúc bạn một mùa Giáng sinh ấm áp và học đâu nhớ đó! 🎄'
      : theme === 'tet'
        ? 'Chúc bạn một năm mới bình an, nhiều sức khỏe và học đâu nhớ đó! 🧧'
        : 'Tìm góc học phù hợp với bạn.';
  return (
    `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>${escapeHtml(heading)}</title></head>` +
    `<body style="margin:0;padding:0;background:${p.page}">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeHtml(preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${p.page}">` +
    `<tr><td align="center" style="padding:32px 16px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${p.card};border-radius:20px;overflow:hidden;box-shadow:0 6px 24px rgba(0,0,0,.08)">` +
    (bannerUrl
      ? `<tr><td style="background:${p.headerBg};padding:0;line-height:0;font-size:0">` +
        `<img src="${escapeHtml(bannerUrl)}" width="520" alt="StudySpace" style="display:block;width:100%;max-width:520px;height:auto;border:0">` +
        `</td></tr>` +
        `<tr><td align="center" style="background:${p.headerBg};padding:0 24px 24px">` +
        kicker.replace('margin-top:14px', 'margin-top:0') +
        `<div style="color:${p.headerText};font:800 22px/30px ${FONT};margin-top:${festive ? 4 : 0}px">StudySpace</div>` +
        `</td></tr>`
      : `<tr><td align="center" style="background:${p.headerBg};padding:28px 24px 26px">` +
        topOrnament +
        badge(theme, p) +
        kicker +
        `<div style="color:${p.headerText};font:800 22px/30px ${FONT};margin-top:${festive ? 4 : 14}px">StudySpace</div>` +
        `</td></tr>`) +
    garland +
    `<tr><td style="padding:32px 32px 8px;font:16px/25px ${FONT};color:${p.ink}">` +
    `<h1 style="margin:0 0 12px;font:700 20px/28px ${FONT};color:${p.ink}">${escapeHtml(heading)}</h1>` +
    bodyHtml +
    `</td></tr>` +
    `<tr><td style="padding:24px 32px;background:${p.footerBg};font:13px/20px ${FONT};color:${p.muted};text-align:center">` +
    `${escapeHtml(footerNote)}<br>Email tự động từ StudySpace, vui lòng không trả lời.` +
    `</td></tr></table></td></tr></table></body></html>`
  );
}

export function renderOtpCode(theme: MailTheme, code: string): string {
  const p = PALETTES[theme];
  const icon =
    theme === 'noel'
      ? `<div style="font-size:26px;line-height:30px;margin-bottom:6px">🎁</div>`
      : theme === 'tet'
        ? `<div style="font-size:26px;line-height:30px;margin-bottom:6px">🧧</div>`
        : '';
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0">` +
    `<tr><td align="center" style="background:${p.codeBg};border:2px dashed ${p.codeBorder};border-radius:16px;padding:20px 12px">` +
    icon +
    `<div style="font:800 34px/40px 'Courier New',Consolas,monospace;letter-spacing:10px;color:${p.codeText};padding-left:10px">${escapeHtml(code)}</div>` +
    `</td></tr></table>`
  );
}

export const paragraph = (theme: MailTheme, html: string, muted = false) =>
  `<p style="margin:0 0 12px;color:${muted ? PALETTES[theme].muted : PALETTES[theme].ink};font-size:${muted ? 14 : 16}px">${html}</p>`;
