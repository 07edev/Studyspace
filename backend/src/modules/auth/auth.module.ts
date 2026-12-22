import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/configuration';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MailAssetsController } from './mail-assets.controller';
import { GoogleLibVerifier, GoogleTokenVerifier } from './google-verifier';
import { BrevoMailService, MailService, TestMailService } from './mail.service';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

@Module({
  controllers: [AuthController, MailAssetsController],
  providers: [
    AuthService,
    PasswordService,
    OtpService,
    SessionService,
    {
      provide: MailService,
      inject: [APP_CONFIG],
      // All emails go through Brevo outside tests; automated tests use in-memory TestMailService unless brevo is configured.
      useFactory: (config: AppConfig) => {
        if (config.brevo) {
          return new BrevoMailService(config);
        }
        if (config.nodeEnv === 'test') {
          return new TestMailService();
        }
        throw new Error(
          'Brevo mail is not configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL in backend/.env.',
        );
      },
    },
    { provide: GoogleTokenVerifier, useClass: GoogleLibVerifier },
  ],
  exports: [SessionService, PasswordService, MailService, OtpService],
})
export class AuthModule {}
