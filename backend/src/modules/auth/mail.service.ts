import { Injectable, Logger } from '@nestjs/common';
import { ApiException } from '../../common/api-error';
import type { AppConfig, BrevoConfig } from '../../config/configuration';
import { getMailTheme } from './mail-noel.config';
import {
  MAIL_BANNER_FILES,
  escapeHtml,
  paragraph,
  renderLayout,
  renderOtpCode,
  type MailTheme,
} from './mail-templates';

export type OtpDestination = { email?: string; phone?: string };
export type FetchLike = typeof fetch;

// Delivery abstraction used by auth and admin invitations.
// All real emails (development and production) go through Brevo Transactional Email API.
// There is no SMS provider yet (see canSendSms), so phone-based codes are refused instead of faked.
export abstract class MailService {
  abstract sendOtp(to: OtpDestination, purpose: string, code: string): Promise<void>;
  /**
   * Tells a newly created admin how to set their first password. It carries no code and no
   * password: the person uses "Quên mật khẩu" on the admin site, which sends a fresh code.
   */
  abstract sendAdminInvite(
    to: { email: string },
    invitedBy: string,
    adminSiteUrl?: string,
  ): Promise<void>;
  /** False when no SMS gateway exists: callers must refuse phone flows up front. */
  abstract canSendSms(): boolean;
  /** Test-only helper: last code sent to an address. Always undefined for real deliveries. */
  abstract peekOtp(address: string, purpose: string): string | undefined;
}

const SUBJECTS: Record<string, string> = {
  EMAIL_VERIFY: 'Mã xác minh email StudySpace',
  PASSWORD_RESET: 'Mã đặt lại mật khẩu StudySpace',
  CONTACT_CHANGE: 'Mã xác nhận thay đổi thông tin liên hệ StudySpace',
};
const HEADINGS: Record<string, string> = {
  EMAIL_VERIFY: 'Xác minh email của bạn',
  PASSWORD_RESET: 'Đặt lại mật khẩu',
  CONTACT_CHANGE: 'Xác nhận thay đổi liên hệ',
};
const INTRO: Record<string, string> = {
  EMAIL_VERIFY: 'Dùng mã dưới đây để xác minh email của bạn',
  PASSWORD_RESET: 'Dùng mã dưới đây để đặt lại mật khẩu',
  CONTACT_CHANGE: 'Dùng mã dưới đây để xác nhận thay đổi thông tin liên hệ',
};

/** In-memory mail double used exclusively in NODE_ENV=test so automated tests never call Brevo. */
@Injectable()
export class TestMailService extends MailService {
  private readonly sent = new Map<string, string>();
  readonly invites: string[] = [];

  async sendOtp(to: OtpDestination, purpose: string, code: string): Promise<void> {
    const address = to.email ?? to.phone ?? '';
    this.sent.set(`${address}|${purpose}`, code);
  }

  async sendAdminInvite(to: { email: string }): Promise<void> {
    this.invites.push(to.email);
  }

  canSendSms() {
    return true;
  }

  peekOtp(address: string, purpose: string): string | undefined {
    return this.sent.get(`${address}|${purpose}`);
  }
}

@Injectable()
export class BrevoMailService extends MailService {
  private readonly logger = new Logger('Mail');
  private readonly brevo: BrevoConfig;
  private readonly httpFetch: FetchLike;
  private readonly resolveTheme: () => MailTheme;

  // `httpFetch` is injectable so tests can inspect requests and simulate responses without network;
  // `themeSelector` lets tests pick the mail theme instead of depending on today's date.
  constructor(
    private readonly config: AppConfig,
    httpFetch: FetchLike = fetch,
    themeSelector: () => MailTheme | boolean = () => getMailTheme(),
  ) {
    super();
    if (!config.brevo) {
      throw new Error('Brevo is not configured');
    }
    this.brevo = config.brevo;
    this.httpFetch = httpFetch;
    this.resolveTheme = () => {
      const value = themeSelector();
      if (typeof value === 'boolean') return value ? 'noel' : 'default';
      return value;
    };
  }

  /** Giao diện mail theo mùa (xem mail-noel.config.ts) và ảnh động đầu mail nếu có URL công khai. */
  private theme(): { theme: MailTheme; bannerUrl?: string } {
    const theme: MailTheme = this.resolveTheme();
    const base = this.config.mailPublicBaseUrl;
    return { theme, bannerUrl: base ? `${base}/api/v1/mail-assets/${MAIL_BANNER_FILES[theme]}` : undefined };
  }

  private async sendViaBrevo(payload: {
    to: string;
    subject: string;
    textContent: string;
    htmlContent: string;
    tags: string[];
    contextLabel: string;
  }): Promise<void> {
    let response: Response;
    try {
      response = await this.httpFetch(this.brevo.apiUrl, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': this.brevo.apiKey,
        },
        body: JSON.stringify({
          sender: {
            name: this.brevo.senderName,
            email: this.brevo.senderEmail,
          },
          to: [{ email: payload.to }],
          subject: payload.subject,
          textContent: payload.textContent,
          htmlContent: payload.htmlContent,
          tags: payload.tags,
        }),
        signal: AbortSignal.timeout(this.brevo.timeoutMs),
      });
    } catch (error) {
      // Log the transport failure but never the OTP code or API key.
      this.logger.error(
        `Brevo request failed while sending ${payload.contextLabel}: ${(error as Error).message}`,
      );
      throw new ApiException(
        503,
        'MAIL_DELIVERY_FAILED',
        'Không thể gửi email lúc này. Vui lòng thử lại sau.',
      );
    }

    if (!response.ok) {
      const raw = await response.text().catch(() => '');
      let detail = `HTTP ${response.status}`;
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as { code?: string; message?: string };
          if (parsed?.code || parsed?.message) {
            detail = `HTTP ${response.status} (${parsed.code ?? 'error'}: ${parsed.message ?? 'unknown'})`;
          } else {
            detail = `HTTP ${response.status} (${raw.slice(0, 200)})`;
          }
        } catch {
          detail = `HTTP ${response.status} (${raw.slice(0, 200)})`;
        }
      }
      this.logger.error(`Brevo rejected ${payload.contextLabel}: ${detail}`);
      throw new ApiException(
        503,
        'MAIL_DELIVERY_FAILED',
        'Không thể gửi email lúc này. Vui lòng thử lại sau.',
      );
    }
  }

  async sendOtp(to: OtpDestination, purpose: string, code: string): Promise<void> {
    if (!to.email) {
      throw new ApiException(
        503,
        'SMS_NOT_CONFIGURED',
        'Chưa hỗ trợ gửi mã qua tin nhắn SMS. Vui lòng dùng email.',
      );
    }
    const minutes = Math.max(1, Math.round(this.config.otpTtlSeconds / 60));
    const intro = INTRO[purpose] ?? 'Mã xác minh của bạn';
    const subject = SUBJECTS[purpose] ?? 'Mã xác minh StudySpace';
    const { theme, bannerUrl } = this.theme();
    const subjectPrefix = theme === 'noel' ? '🎄 ' : theme === 'tet' ? '🧧 ' : '';
    const textGreeting =
      theme === 'noel'
        ? 'Giáng sinh an lành từ StudySpace!\n\n'
        : theme === 'tet'
          ? 'Chúc mừng năm mới từ StudySpace!\n\n'
          : '';
    await this.sendViaBrevo({
      to: to.email,
      subject: `${subjectPrefix}${subject}`,
      textContent:
        textGreeting +
        `${intro}:\n\n${code}\n\n` +
        `Mã có hiệu lực trong ${minutes} phút. Không chia sẻ mã này với bất kỳ ai, ` +
        `kể cả nhân viên StudySpace. Nếu bạn không yêu cầu, hãy bỏ qua email này.`,
      htmlContent: renderLayout({
        theme,
        bannerUrl,
        preheader: `Mã của bạn là ${code}, có hiệu lực trong ${minutes} phút.`,
        heading: HEADINGS[purpose] ?? 'Mã xác minh',
        bodyHtml:
          paragraph(theme, `${escapeHtml(intro)}:`) +
          renderOtpCode(theme, code) +
          paragraph(
            theme,
            `Mã có hiệu lực trong <strong>${minutes} phút</strong>. Không chia sẻ mã này với bất kỳ ai, kể cả nhân viên StudySpace.`,
          ) +
          paragraph(theme, 'Nếu bạn không yêu cầu, hãy bỏ qua email này.', true),
      }),
      tags: ['studyspace', 'otp', purpose.toLowerCase()],
      contextLabel: `${purpose} email`,
    });
  }

  async sendAdminInvite(
    to: { email: string },
    invitedBy: string,
    adminSiteUrl?: string,
  ): Promise<void> {
    const where = adminSiteUrl ? ` tại ${adminSiteUrl}` : '';
    const steps =
      `Mở trang quản trị${where}, chọn "Quên mật khẩu", nhập đúng email này và làm theo hướng dẫn ` +
      `để tạo mật khẩu đầu tiên.`;
    await this.sendViaBrevo({
      to: to.email,
      subject: 'Lời mời làm quản trị viên StudySpace',
      textContent:
        `${invitedBy} đã mời bạn làm quản trị viên StudySpace.\n\n${steps}\n\n` +
        `Email này không chứa mật khẩu. Nếu bạn không mong đợi lời mời, hãy bỏ qua email này.`,
      htmlContent: (() => {
        const { theme, bannerUrl } = this.theme();
        return renderLayout({
          theme,
          bannerUrl,
          preheader: `${invitedBy} đã mời bạn làm quản trị viên StudySpace.`,
          heading: 'Lời mời làm quản trị viên',
          bodyHtml:
            paragraph(
              theme,
              `<strong>${escapeHtml(invitedBy)}</strong> đã mời bạn làm quản trị viên StudySpace.`,
            ) +
            paragraph(theme, escapeHtml(steps)) +
            paragraph(
              theme,
              'Email này không chứa mật khẩu. Nếu bạn không mong đợi lời mời, hãy bỏ qua email này.',
              true,
            ),
        });
      })(),
      tags: ['studyspace', 'admin_invite'],
      contextLabel: 'admin invitation email',
    });
  }

  canSendSms() {
    return false;
  }

  peekOtp(): string | undefined {
    return undefined; // real deliveries are never readable back
  }
}
