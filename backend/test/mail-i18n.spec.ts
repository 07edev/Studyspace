import { createServer, type IncomingMessage, type Server } from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { ApiException } from '../src/common/api-error';
import { loadConfig, type AppConfig } from '../src/config/configuration';
import { BrevoMailService, type FetchLike } from '../src/modules/auth/mail.service';
import { getMailTheme, isNoelMail, isTetMail } from '../src/modules/auth/mail-noel.config';
import { startEnv, type TestEnv } from './helpers';

const baseEnv = {
  JWT_ACCESS_SECRET: 'x'.repeat(40),
  MONGODB_URI: 'mongodb://127.0.0.1:27017/x',
};

describe('Brevo config', () => {
  it('is mandatory in both development and production and validates the sender email', () => {
    expect(() => loadConfig({ ...baseEnv })).toThrow(/BREVO_API_KEY/);
    expect(() => loadConfig({ ...baseEnv, NODE_ENV: 'development' })).toThrow(/BREVO_API_KEY/);
    expect(() => loadConfig({ ...baseEnv, NODE_ENV: 'production' })).toThrow(/BREVO_API_KEY/);
    expect(() => loadConfig({ ...baseEnv, BREVO_API_KEY: 'xkeysib-test' })).toThrow(
      /BREVO_SENDER_EMAIL/,
    );
    expect(() =>
      loadConfig({
        ...baseEnv,
        BREVO_API_KEY: 'xkeysib-test',
        BREVO_SENDER_EMAIL: 'StudySpace <not-plain-email>',
      }),
    ).toThrow(/BREVO_SENDER_EMAIL/);
    expect(() =>
      loadConfig({
        ...baseEnv,
        BREVO_API_KEY: 'xkeysib-test',
        BREVO_SENDER_EMAIL: 'no-reply@studyspace.vn',
        BREVO_API_URL: 'ftp://invalid.example',
      }),
    ).toThrow(/BREVO_API_URL/);
  });

  it('parses Brevo settings with sensible defaults and stays optional only in NODE_ENV=test', () => {
    const dev = loadConfig({
      ...baseEnv,
      NODE_ENV: 'development',
      BREVO_API_KEY: 'xkeysib-dev-key',
      BREVO_SENDER_EMAIL: 'no-reply@studyspace.vn',
    });
    expect(dev.brevo).toEqual({
      apiKey: 'xkeysib-dev-key',
      senderEmail: 'no-reply@studyspace.vn',
      senderName: 'StudySpace',
      apiUrl: 'https://api.brevo.com/v3/smtp/email',
      timeoutMs: 15_000,
    });

    const prod = loadConfig({
      ...baseEnv,
      NODE_ENV: 'production',
      FILE_S3_BUCKET: 'studyspace-test',
      CLAMAV_HOST: 'clamav',
      BREVO_API_KEY: 'xkeysib-prod-key',
      BREVO_SENDER_EMAIL: 'auth@studyspace.vn',
      BREVO_SENDER_NAME: 'StudySpace Auth',
      BREVO_TIMEOUT_MS: '8000',
    });
    expect(prod.brevo).toMatchObject({
      apiKey: 'xkeysib-prod-key',
      senderEmail: 'auth@studyspace.vn',
      senderName: 'StudySpace Auth',
      timeoutMs: 8_000,
    });

    expect(loadConfig({ ...baseEnv, NODE_ENV: 'test' }).brevo).toBeUndefined();
    expect(loadConfig({ ...baseEnv }, { requireBrevo: false }).brevo).toBeUndefined();
    expect(() =>
      loadConfig({ ...baseEnv, NODE_ENV: 'test', BREVO_API_KEY: 'xkeysib-only' }),
    ).toThrow(/BREVO_SENDER_EMAIL/);
  });
});

describe('BrevoMailService', () => {
  const config = {
    otpTtlSeconds: 300,
    brevo: {
      apiKey: 'xkeysib-secret-test-key',
      senderEmail: 'no-reply@studyspace.vn',
      senderName: 'StudySpace',
      apiUrl: 'https://api.brevo.com/v3/smtp/email',
      timeoutMs: 5_000,
    },
  } as AppConfig;

  it('sends a Vietnamese OTP email via Brevo Transactional Email API', async () => {
    const fetchMock = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ messageId: '<msg-1@brevo>' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const service = new BrevoMailService(config, fetchMock, () => false);
    await service.sendOtp({ email: 'user@example.test' }, 'PASSWORD_RESET', '123456');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': 'xkeysib-secret-test-key',
    });
    const payload = JSON.parse(String(init?.body));
    expect(payload.sender).toEqual({ name: 'StudySpace', email: 'no-reply@studyspace.vn' });
    expect(payload.to).toEqual([{ email: 'user@example.test' }]);
    expect(payload.subject).toBe('Mã đặt lại mật khẩu StudySpace');
    expect(payload.textContent).toContain('123456');
    expect(payload.textContent).toContain('5 phút');
    expect(payload.textContent).toMatch(/Không chia sẻ/);
    expect(payload.htmlContent).toContain('123456');
    expect(payload.tags).toEqual(['studyspace', 'otp', 'password_reset']);
    expect(payload.htmlContent).not.toContain('Giáng sinh');
    // Chưa có MAIL_PUBLIC_BASE_URL: dùng huy hiệu chữ, không có thẻ ảnh hỏng.
    expect(payload.htmlContent).not.toContain('<img');
    expect(service.peekOtp()).toBeUndefined();
  });

  it('sends the Noel OTP email with the animated Noel banner when the season is on', async () => {
    const fetchMock = vi.fn<FetchLike>(async () => new Response('{}', { status: 201 }));
    const withLogo = { ...config, mailPublicBaseUrl: 'https://api.studyspace.vn' } as AppConfig;
    await new BrevoMailService(withLogo, fetchMock, () => true).sendOtp(
      { email: 'user@example.test' },
      'EMAIL_VERIFY',
      '246810',
    );
    const payload = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(payload.subject).toBe('🎄 Mã xác minh email StudySpace');
    expect(payload.htmlContent).toContain('Giáng sinh an lành');
    expect(payload.htmlContent).toContain('246810');
    expect(payload.htmlContent).toContain(
      'src="https://api.studyspace.vn/api/v1/mail-assets/banner-noel.gif"',
    );
    expect(payload.textContent).toContain('246810');

    const normal = vi.fn<FetchLike>(async () => new Response('{}', { status: 201 }));
    await new BrevoMailService(withLogo, normal, () => false).sendOtp(
      { email: 'user@example.test' },
      'EMAIL_VERIFY',
      '246810',
    );
    expect(JSON.parse(String(normal.mock.calls[0][1]?.body)).htmlContent).toContain(
      'src="https://api.studyspace.vn/api/v1/mail-assets/banner.gif"',
    );

    const tet = vi.fn<FetchLike>(async () => new Response('{}', { status: 201 }));
    await new BrevoMailService(withLogo, tet, () => 'tet').sendOtp(
      { email: 'user@example.test' },
      'EMAIL_VERIFY',
      '246810',
    );
    const tetPayload = JSON.parse(String(tet.mock.calls[0][1]?.body));
    expect(tetPayload.subject).toBe('🧧 Mã xác minh email StudySpace');
    expect(tetPayload.htmlContent).toContain('Chúc mừng năm mới');
    expect(tetPayload.htmlContent).toContain(
      'src="https://api.studyspace.vn/api/v1/mail-assets/banner-tet.gif"',
    );
  });

  it('turns Noel (20/12–25/12) and Tet (26/12 solar to 15/01 lunar) mail on by Vietnam time', () => {
    expect(isNoelMail(new Date('2026-07-01T00:00:00Z'), 'force-on')).toBe(true);
    expect(isNoelMail(new Date('2026-12-24T00:00:00Z'), 'force-off')).toBe(false);
    expect(getMailTheme(new Date('2026-07-01T00:00:00Z'), 'force-tet')).toBe('tet');
    expect(getMailTheme(new Date('2026-12-26T00:00:00Z'), 'force-off')).toBe('default');

    // 19/12 16:59 UTC = 19/12 23:59 giờ VN: chưa vào Noel.
    expect(getMailTheme(new Date('2026-12-19T16:59:00Z'), 'auto')).toBe('default');
    // 19/12 17:00 UTC = 20/12 00:00 giờ VN: đã vào Noel.
    expect(getMailTheme(new Date('2026-12-19T17:00:00Z'), 'auto')).toBe('noel');
    // 25/12 16:59 UTC = 25/12 23:59 giờ VN: vẫn là Noel.
    expect(getMailTheme(new Date('2026-12-25T16:59:00Z'), 'auto')).toBe('noel');
    // 25/12 17:00 UTC = 26/12 00:00 giờ VN: chuyển sang Chúc mừng năm mới & Tết.
    expect(getMailTheme(new Date('2026-12-25T17:00:00Z'), 'auto')).toBe('tet');
    // 20/02/2027 16:59 UTC = 20/02/2027 23:59 giờ VN (Rằm tháng Giêng 15/01 âm): vẫn là Tết.
    expect(getMailTheme(new Date('2027-02-20T16:59:00Z'), 'auto')).toBe('tet');
    // 20/02/2027 17:00 UTC = 21/02/2027 00:00 giờ VN (16/01 âm): hết Tết, về mặc định.
    expect(getMailTheme(new Date('2027-02-20T17:00:00Z'), 'auto')).toBe('default');
    expect(isTetMail(new Date('2027-02-20T17:00:00Z'))).toBe(false);
  });

  it('sends an admin invitation without password or OTP via Brevo API', async () => {
    const fetchMock = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ messageId: '<msg-2@brevo>' }), { status: 201 }),
    );
    await new BrevoMailService(config, fetchMock).sendAdminInvite(
      { email: 'admin@example.test' },
      'Super <Admin>',
      'https://admin.studyspace.vn',
    );
    const payload = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(payload.to).toEqual([{ email: 'admin@example.test' }]);
    expect(payload.subject).toBe('Lời mời làm quản trị viên StudySpace');
    expect(payload.htmlContent).toContain('Super &lt;Admin&gt;');
    expect(payload.textContent).toContain('https://admin.studyspace.vn');
    expect(payload.tags).toEqual(['studyspace', 'admin_invite']);
  });

  it('turns Brevo API rejections and network failures into a clean 503 without leaking secrets', async () => {
    const rejectedFetch = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ code: 'unauthorized', message: 'Key not found' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const rejectedError = await new BrevoMailService(config, rejectedFetch)
      .sendOtp({ email: 'user@example.test' }, 'EMAIL_VERIFY', '654321')
      .catch(e => e);
    expect(rejectedError).toBeInstanceOf(ApiException);
    expect(rejectedError.code).toBe('MAIL_DELIVERY_FAILED');
    expect(rejectedError.getStatus()).toBe(503);
    expect(rejectedError.message).not.toContain('654321');
    expect(rejectedError.message).not.toContain('xkeysib');

    const networkFetch = vi.fn<FetchLike>(async () => {
      throw new Error('fetch failed: ECONNREFUSED');
    });
    const networkError = await new BrevoMailService(config, networkFetch)
      .sendOtp({ email: 'user@example.test' }, 'EMAIL_VERIFY', '987654')
      .catch(e => e);
    expect(networkError).toBeInstanceOf(ApiException);
    expect(networkError.code).toBe('MAIL_DELIVERY_FAILED');
    expect(networkError.getStatus()).toBe(503);
    expect(networkError.message).not.toContain('987654');
  });

  it('refuses SMS instead of pretending to send', async () => {
    const fetchMock = vi.fn<FetchLike>();
    const service = new BrevoMailService(config, fetchMock);
    expect(service.canSendSms()).toBe(false);
    const error = await service
      .sendOtp({ phone: '+84901234567' }, 'CONTACT_CHANGE', '111111')
      .catch(e => e);
    expect(error.code).toBe('SMS_NOT_CONFIGURED');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('with BrevoMailService wired in e2e', () => {
  type CapturedCall = { headers: IncomingMessage['headers']; body: Record<string, any> };
  let server: Server;
  let captured: CapturedCall[] = [];
  let nextStatus = 201;
  let nextResponseBody: unknown = { messageId: '<stub@brevo>' };
  let env: TestEnv;

  const post = (path: string, body: object, token?: string) => {
    const r = request(env.app.getHttpServer()).post(`/api/v1${path}`).send(body);
    return token ? r.set('Authorization', `Bearer ${token}`) : r;
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        captured.push({ headers: req.headers, body: raw ? JSON.parse(raw) : {} });
        res.statusCode = nextStatus;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(nextResponseBody));
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;

    env = await startEnv({
      config: {
        otpCooldownSeconds: 60,
        brevo: {
          apiKey: 'xkeysib-e2e-key',
          senderEmail: 'no-reply@studyspace.vn',
          senderName: 'StudySpace',
          apiUrl: `http://127.0.0.1:${port}/v3/smtp/email`,
          timeoutMs: 5_000,
        },
      },
    });
  });

  beforeEach(() => {
    captured = [];
    nextStatus = 201;
    nextResponseBody = { messageId: '<stub@brevo>' };
  });

  afterAll(async () => {
    await env.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it('delivers registration OTP via Brevo and allows email verification with that code', async () => {
    await post('/auth/register', {
      displayName: 'Brevo User',
      email: 'brevo-ok@example.test',
      password: 'Str0ngPassw0rd',
      confirmPassword: 'Str0ngPassw0rd',
    }).expect(201);

    expect(captured).toHaveLength(1);
    expect(captured[0].headers['api-key']).toBe('xkeysib-e2e-key');
    expect(captured[0].body.to).toEqual([{ email: 'brevo-ok@example.test' }]);
    const codeMatch = String(captured[0].body.textContent).match(/\b(\d{6})\b/);
    expect(codeMatch).toBeTruthy();

    const verified = await post('/auth/email/verify', {
      email: 'brevo-ok@example.test',
      otp: codeMatch![1],
    }).expect(200);
    expect(verified.body.data.user).toMatchObject({
      email: 'brevo-ok@example.test',
      emailVerified: true,
      status: 'ACTIVE',
    });
  });

  it('returns MAIL_DELIVERY_FAILED when Brevo fails and discards the undelivered OTP so retry is not blocked by cooldown', async () => {
    nextStatus = 502;
    nextResponseBody = { code: 'bad_gateway', message: 'Upstream unavailable' };

    const fail = await post('/auth/register', {
      displayName: 'Mail Fail',
      email: 'mailfail@example.test',
      password: 'Str0ngPassw0rd',
      confirmPassword: 'Str0ngPassw0rd',
    }).expect(503);
    expect(fail.body.error.code).toBe('MAIL_DELIVERY_FAILED');

    // Once Brevo recovers, retrying immediately should not hit OTP_COOLDOWN.
    nextStatus = 201;
    nextResponseBody = { messageId: '<retry-ok@brevo>' };
    await post('/auth/register', {
      displayName: 'Mail Fail',
      email: 'mailfail@example.test',
      password: 'Str0ngPassw0rd',
      confirmPassword: 'Str0ngPassw0rd',
    }).expect(201);
  });

  it('rejects phone changes up front with SMS_NOT_CONFIGURED', async () => {
    const id = await env.createUser();
    const res = await post(
      '/auth/contact/change-request',
      { channel: 'PHONE', newValue: '+84901234567' },
      env.token(id),
    ).expect(503);
    expect(res.body.error.code).toBe('SMS_NOT_CONFIGURED');
    expect(captured).toHaveLength(0);
  });
});

describe('Vietnamese error messages', () => {
  let env: TestEnv;
  const http = () => request(env.app.getHttpServer());
  beforeAll(async () => {
    env = await startEnv();
  });
  afterAll(async () => {
    await env.close();
  });

  it('translates validation messages and keeps field/rule', async () => {
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ displayName: 'A', email: 'bad', phone: 'abc', password: 'x', confirmPassword: 'y', hack: 1 })
      .expect(422);
    const byField = Object.fromEntries(
      res.body.error.details.map((d: { field: string; message: string }) => [d.field, d.message]),
    );
    expect(byField.email).toBe('Email không hợp lệ.');
    expect(byField.displayName).toBe('Cần tối thiểu 2 ký tự.');
    expect(byField.phone).toBe('Số điện thoại không hợp lệ.');
    expect(byField.hack).toBe('Trường này không được hỗ trợ.');
    for (const detail of res.body.error.details) {
      expect(detail.message).not.toMatch(/\b(must|should|be|property)\b/);
    }
  });

  it('uses Vietnamese for framework-level errors too', async () => {
    const notFound = await http().get('/api/v1/does-not-exist').expect(404);
    expect(notFound.body.error.message).toBe('Không tìm thấy nội dung được yêu cầu.');
    const unauth = await http().get('/api/v1/auth/me').expect(401);
    expect(unauth.body.error.message).toMatch(/đăng nhập/);
    const wrongShape = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.test', password: 'p', client: 'TV' })
      .expect(422);
    expect(wrongShape.body.error.details[0].message).toBe('Giá trị không nằm trong danh sách cho phép.');
  });
});
