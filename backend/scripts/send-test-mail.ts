// Usage: npm run mail:test -- you@example.com
// Sends one real OTP-style email via Brevo Transactional Email API using backend/.env,
// so you can verify your BREVO_API_KEY and BREVO_SENDER_EMAIL without going through registration.
// The code in it is a dummy (000000).
import '../src/load-env';
import { loadConfig } from '../src/config/configuration';
import { BrevoMailService } from '../src/modules/auth/mail.service';

async function main() {
  const to = process.argv[2];
  if (!to || !to.includes('@')) {
    console.error('Usage: npm run mail:test -- you@example.com');
    process.exit(1);
  }
  const config = loadConfig();
  if (!config.brevo) {
    console.error('BREVO_API_KEY and BREVO_SENDER_EMAIL must be set in .env (see docs/EMAIL_SETUP.md).');
    process.exit(1);
  }
  await new BrevoMailService(config).sendOtp({ email: to }, 'EMAIL_VERIFY', '000000');
  console.log(
    `Sent a test email to ${to} via Brevo (${config.brevo.senderName} <${config.brevo.senderEmail}>). Check the inbox (and spam).`,
  );
}

main().catch(error => {
  console.error('Failed:', error?.code ?? '', error?.message ?? error);
  process.exit(1);
});
