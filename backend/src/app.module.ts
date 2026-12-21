import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './modules/auth/auth.module';
import { AdminAdminsModule } from './modules/admin-admins/admin-admins.module';
import { AdminUsersModule } from './modules/admin-users/admin-users.module';
import { StatsModule } from './modules/stats/stats.module';
import { UsersModule } from './modules/users/users.module';
import { ConfigModule } from './config/config.module';
import { APP_CONFIG, type AppConfig } from './config/configuration';
import { AuditModule } from './modules/audit/audit.module';
import { HealthController } from './modules/health/health.controller';
import { IdempotencyModule } from './modules/idempotency/idempotency.module';
import { JwtAuthGuard } from './modules/identity/guards/jwt-auth.guard';
import { PermissionsGuard } from './modules/identity/guards/permissions.guard';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { IdentityModule } from './modules/identity/identity.module';
import { OutboxModule } from './modules/outbox/outbox.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { PlaceSuggestionsModule } from './modules/place-suggestions/place-suggestions.module';
import { PlacesModule } from './modules/places/places.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { TaxonomyModule } from './modules/taxonomy/taxonomy.module';
import { PostsModule } from './modules/posts/posts.module';
import { CommentsModule } from './modules/comments/comments.module';
import { FilesModule } from './modules/files/files.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ReportsModule } from './modules/reports/reports.module';

@Module({})
export class AppModule {
  // Config is injected (not read from process.env here) so tests can supply their own.
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(config),
        MongooseModule.forRoot(config.mongoUri, { autoIndex: true }),
        // Coarse global limit; auth endpoints set stricter per-route limits.
        ThrottlerModule.forRootAsync({
          inject: [APP_CONFIG],
          useFactory: (cfg: AppConfig) => ({
            throttlers: [{ ttl: 60_000, limit: 300 }],
            skipIf: () => cfg.disableRateLimit,
          }),
        }),
        IdentityModule,
        AuditModule,
        OutboxModule,
        IdempotencyModule,
        RealtimeModule,
        AuthModule,
        UsersModule,
        AdminUsersModule,
        AdminAdminsModule,
        StatsModule,
        // TV2 feature modules
        TaxonomyModule,
        PlacesModule,
        FavoritesModule,
        ReviewsModule,
        PlaceSuggestionsModule,
        // TV3 register their feature modules here.
        PostsModule,
        CommentsModule,
        FilesModule,
        DocumentsModule,
        NotificationsModule,
        ReportsModule,
        // Remaining TV2/TV3 feature modules are registered here as they are delivered.
      ],
      controllers: [HealthController],
      providers: [
        // Order matters: throttle -> authenticate -> authorize.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
      ],
    };
  }
}
