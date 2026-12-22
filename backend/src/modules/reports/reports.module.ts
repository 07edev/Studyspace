import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { AuthorsModule } from '../authors/authors.module';
import { CommentsModule } from '../comments/comments.module';
import { DocumentsModule } from '../documents/documents.module';
import { FilesModule } from '../files/files.module';
import { OutboxModule } from '../outbox/outbox.module';
import { PostsModule } from '../posts/posts.module';
import { UsersModule } from '../users/users.module';
import { AdminReportsController } from './admin-reports.controller';
import { ReportTargetRegistry } from './ports';
import { Report, ReportSchema } from './report.schema';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { Tv3ReportTargets } from './tv3-report-targets';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Report.name, schema: ReportSchema }]),
    PostsModule,
    CommentsModule,
    DocumentsModule,
    FilesModule,
    UsersModule,
    AuthorsModule,
    AuditModule,
    OutboxModule,
  ],
  controllers: [ReportsController, AdminReportsController],
  providers: [ReportsService, ReportTargetRegistry, Tv3ReportTargets],
  // ReportTargetRegistry is exported so TV2 (PLACE, REVIEW) can register its report targets.
  exports: [ReportsService, ReportTargetRegistry],
})
export class ReportsModule {}
