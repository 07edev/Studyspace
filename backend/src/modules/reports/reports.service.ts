import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'node:crypto';
import { isValidObjectId, Model, Types } from 'mongoose';
import { ApiException } from '../../common/api-error';
import { AccountStatus, AdminStatus, Role } from '../../common/enums';
import type { IdentityContext } from '../../common/identity';
import { escapeRegex, pageParams, toPage, type PageQuery } from '../../common/utils/page';
import { AdminUsersService } from '../admin-users/admin-users.service';
import { UserContentRegistry } from '../admin-users/ports';
import { AuditService } from '../audit/audit.service';
import { AuthorDirectory } from '../authors/author-directory.service';
import { FileAccessRegistry } from '../files/file-access.registry';
import { FilePurpose } from '../files/file.schema';
import { FilesService } from '../files/files.service';
import { AdminProfile } from '../identity/schemas/admin-profile.schema';
import { User } from '../identity/schemas/user.schema';
import { OutboxService } from '../outbox/outbox.service';
import { StatsRegistry } from '../stats/stats.registry';
import {
  Report,
  ReportReason,
  ReportResolution,
  ReportStatus,
  ReportTargetType,
} from './report.schema';
import {
  AdminReportsQuery,
  CreateReportDto,
  MyReportsQuery,
  ReportAssignDto,
  ReportDecisionDto,
} from './dto/reports.dto';
import { ReportTargetRegistry, type ReportTargetInfo } from './ports';

type ReportRecord = Report & { _id: Types.ObjectId };

const notFound = () => new ApiException(404, 'NOT_FOUND', 'Không tìm thấy báo cáo.');
const versionConflict = () =>
  new ApiException(409, 'VERSION_CONFLICT', 'Báo cáo vừa được người khác cập nhật. Vui lòng tải lại.');
const invalidTransition = (message: string) => new ApiException(409, 'INVALID_STATE_TRANSITION', message);
const fieldError = (field: string, message: string) =>
  new ApiException(422, 'VALIDATION_ERROR', message, [{ field, rule: 'invalid', message }]);
const notReportable = () =>
  new ApiException(422, 'TARGET_NOT_REPORTABLE', 'Nội dung này hiện chưa thể báo cáo.');

const OPEN_STATUSES = [ReportStatus.OPEN, ReportStatus.ASSIGNED];
const CONTENT_RESOLUTIONS = [ReportResolution.HIDE_CONTENT, ReportResolution.REMOVE_CONTENT];
const USER_RESOLUTIONS = [ReportResolution.WARN_USER, ReportResolution.SUSPEND_USER];

const hasPermission = (actor: IdentityContext, module: string, action: string) =>
  actor.role === Role.SUPER_ADMIN ||
  actor.permissions.some(permission => permission.module === module && permission.actions.includes(action as never));

@Injectable()
export class ReportsService implements OnModuleInit {
  constructor(
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(AdminProfile.name) private readonly admins: Model<AdminProfile>,
    private readonly targets: ReportTargetRegistry,
    private readonly files: FilesService,
    private readonly fileAccess: FileAccessRegistry,
    private readonly authors: AuthorDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly stats: StatsRegistry,
    private readonly moduleRef: ModuleRef,
    private readonly userContent: UserContentRegistry,
  ) {}

  async onModuleInit() {
    // Shown on the admin user page (ADM-04) through TV1's registry.
    this.userContent.register('reports', {
      count: userId => this.userContentCount(userId),
      list: (userId, paging) => this.mine(userId, paging),
    });
    this.stats.register({
      name: 'reports',
      overview: async () => ({
        openReports: await this.reports.countDocuments({ status: { $in: OPEN_STATUSES } }),
      }),
      daily: async window => {
        const rows = await this.reports.aggregate<{ date: string; count: number }>([
          { $match: { createdAt: { $gte: window.from, $lt: window.to } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+07:00' } },
              count: { $sum: 1 },
            },
          },
          { $project: { _id: 0, date: '$_id', count: 1 } },
          { $sort: { date: 1 } },
        ]);
        return { reports: rows };
      },
    });
    // A49: evidence is visible to the reporter and to admins with REPORTS.READ only.
    this.fileAccess.register(FilePurpose.EVIDENCE, 'reports', async (file, actor) => {
      if (!actor) return false;
      const report = await this.reports.findOne({
        evidenceFileIds: new Types.ObjectId(file.id),
      }).select('reporterId');
      if (!report) return false;
      if (String(report.reporterId) === actor.userId) return true;
      return hasPermission(actor, 'REPORTS', 'READ');
    });
    await this.migrateLegacyValues();
    // The unique `activeKey` index is the last line against duplicate open reports; make sure it
    // exists before the first request instead of racing autoIndex.
    await this.reports.init();
  }

  // ---------------------------------------------------------------- USER (U54, U55, my reports)

  async create(reporterId: string, dto: CreateReportDto, requestId: string) {
    if (dto.reason === ReportReason.OTHER && (dto.description?.length ?? 0) < 10) {
      throw fieldError('description', 'Vui lòng mô tả lý do khác (tối thiểu 10 ký tự).');
    }
    const handler = this.targets.get(dto.targetType);
    if (!handler) throw notReportable();
    let target: ReportTargetInfo;
    try {
      target = await handler.resolve(dto.targetId);
    } catch (error) {
      if (error instanceof ApiException && error.getStatus() === 404) throw notReportable();
      throw error;
    }
    if (target.ownerId === reporterId) {
      throw new ApiException(422, 'TARGET_NOT_REPORTABLE', 'Bạn không thể báo cáo nội dung hoặc tài khoản của chính mình.');
    }
    const evidenceFileIds = [...new Set(dto.evidenceFileIds ?? [])];
    await Promise.all(evidenceFileIds.map(fileId =>
      this.files.assertReadyForPurpose(fileId, reporterId, FilePurpose.EVIDENCE),
    ));

    const targetId = new Types.ObjectId(dto.targetId);
    const duplicate = () =>
      new ApiException(409, 'REPORT_DUPLICATE', 'Bạn đã gửi báo cáo cho nội dung này và báo cáo đang được xử lý.');
    if (await this.reports.exists({
      reporterId: new Types.ObjectId(reporterId),
      targetType: dto.targetType,
      targetId,
      status: { $in: OPEN_STATUSES },
    })) {
      throw duplicate();
    }
    let report: ReportRecord;
    try {
      report = (await this.reports.create({
        reporterId: new Types.ObjectId(reporterId),
        targetType: dto.targetType,
        targetId,
        targetOwnerId: target.ownerId ? new Types.ObjectId(target.ownerId) : undefined,
        reason: dto.reason,
        description: dto.description || undefined,
        evidenceFileIds: evidenceFileIds.map(id => new Types.ObjectId(id)),
        status: ReportStatus.OPEN,
        version: 1,
        activeKey: `${reporterId}:${dto.targetType}:${targetId.toHexString()}`,
      })).toObject() as ReportRecord;
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        throw duplicate();
      }
      throw error;
    }
    await this.audit.record({
      actorId: reporterId,
      actorType: 'USER',
      action: 'REPORT_CREATED',
      resourceType: 'report',
      resourceId: String(report._id),
      requestId,
      after: { targetType: dto.targetType, targetId: dto.targetId, reason: dto.reason },
    });
    return this.presentOne(report);
  }

  async mine(userId: string, query: MyReportsQuery | PageQuery) {
    const filter: Record<string, unknown> = { reporterId: this.objectId(userId) };
    if ('status' in query && query.status) filter.status = query.status;
    return this.page(filter, query);
  }

  userContentCount(userId: string) {
    return this.reports.countDocuments({ reporterId: this.objectId(userId) });
  }

  async detail(userId: string, reportId: string) {
    const report = await this.reports.findById(this.objectId(reportId)).lean();
    if (!report) throw notFound();
    if (String(report.reporterId) !== userId) {
      throw new ApiException(403, 'FORBIDDEN', 'Bạn không có quyền xem báo cáo này.');
    }
    return this.presentOne(report);
  }

  // ---------------------------------------------------------------- ADMIN (ADM-22, ADM-23)

  async adminList(query: AdminReportsQuery) {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.targetType) filter.targetType = query.targetType;
    if (query.targetId) filter.targetId = this.objectId(query.targetId);
    if (query.assignedTo === 'none') filter.assignedTo = { $exists: false };
    else if (query.assignedTo) filter.assignedTo = this.objectId(query.assignedTo);
    if (query.from || query.to) {
      const createdAt: Record<string, Date> = {};
      if (query.from) createdAt.$gte = new Date(query.from);
      if (query.to) createdAt.$lte = new Date(query.to);
      if (createdAt.$gte && createdAt.$lte && createdAt.$gte > createdAt.$lte) {
        throw new ApiException(400, 'QUERY_INVALID', '`from` phải trước `to`.');
      }
      filter.createdAt = createdAt;
    }
    const q = query.q?.trim();
    if (q) {
      filter.$or = isValidObjectId(q) && q.length === 24
        ? [{ _id: new Types.ObjectId(q) }, { targetId: new Types.ObjectId(q) }]
        : [{ description: new RegExp(escapeRegex(q), 'i') }, { decisionReason: new RegExp(escapeRegex(q), 'i') }];
    }
    return this.page(filter, query);
  }

  async adminDetail(reportId: string) {
    const report = await this.reports.findById(this.objectId(reportId)).lean();
    if (!report) throw notFound();
    const handler = this.targets.get(report.targetType);
    let target: (ReportTargetInfo & { available: boolean }) = { available: false };
    if (handler) {
      try {
        const info = await (handler.describe ?? handler.resolve)(String(report.targetId));
        target = { ...info, available: true };
      } catch (error) {
        if (!(error instanceof ApiException) || error.getStatus() !== 404) throw error;
      }
    }
    return {
      ...(await this.presentOne(report)),
      targetOwnerId: report.targetOwnerId ? String(report.targetOwnerId) : undefined,
      targetVersion: target.version,
      target,
      availableResolutions: this.resolutionsFor(report.targetType, !!report.targetOwnerId),
    };
  }

  /** A45: active admins who can moderate reports. */
  async eligibleAssignees(query: PageQuery) {
    const { page, limit, skip } = pageParams(query);
    const profiles = await this.admins.find({ status: AdminStatus.ACTIVE }).lean();
    const userIds = profiles.map(profile => profile.userId);
    const users = await this.users.find({
      _id: { $in: userIds },
      status: AccountStatus.ACTIVE,
      role: { $in: [Role.ADMIN, Role.SUPER_ADMIN] },
    }).select('role profile emailNormalized').lean();
    const permissionsOf = new Map(profiles.map(profile => [String(profile.userId), profile.permissions]));
    const eligible = users
      .filter(user => user.role === Role.SUPER_ADMIN || (permissionsOf.get(String(user._id)) ?? []).some(
        permission => permission.module === 'REPORTS' && permission.actions.includes('MODERATE'),
      ))
      .map(user => ({
        id: String(user._id),
        displayName: (user.profile?.displayName as string | undefined) ?? user.emailNormalized,
        status: AdminStatus.ACTIVE,
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
    return toPage(eligible.slice(skip, skip + limit), eligible.length, page, limit);
  }

  async assign(actor: IdentityContext, reportId: string, dto: ReportAssignDto, requestId: string) {
    const report = await this.reports.findById(this.objectId(reportId)).lean();
    if (!report) throw notFound();
    if (!OPEN_STATUSES.includes(report.status)) {
      throw invalidTransition('Báo cáo đã được xử lý, không thể phân công lại.');
    }
    if (report.version !== dto.expectedVersion) throw versionConflict();
    await this.assertEligibleAssignee(dto.adminId);
    const updated = await this.reports.findOneAndUpdate(
      { _id: report._id, version: dto.expectedVersion, status: { $in: OPEN_STATUSES } },
      {
        $set: {
          status: ReportStatus.ASSIGNED,
          assignedTo: new Types.ObjectId(dto.adminId),
          ...(dto.note ? { assignmentNote: dto.note } : {}),
        },
        ...(dto.note ? {} : { $unset: { assignmentNote: 1 } }),
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw versionConflict();
    await this.audit.record({
      actorId: actor.userId,
      actorType: 'ADMIN',
      action: 'REPORT_ASSIGNED',
      resourceType: 'report',
      resourceId: reportId,
      requestId,
      before: { status: report.status, assignedTo: report.assignedTo, version: report.version },
      after: { status: updated.status, assignedTo: updated.assignedTo, note: dto.note, version: updated.version },
    });
    return this.presentOne(updated);
  }

  /**
   * A46/A47. The report is locked first (single winner), then the owner of the target applies the
   * action through its own service, then the report is closed. If the domain action fails the lock
   * is released and nothing is closed, so report and target never disagree.
   */
  async decide(actor: IdentityContext, reportId: string, dto: ReportDecisionDto, requestId: string) {
    if (dto.action === 'RESOLVE' && !dto.resolution) {
      throw fieldError('resolution', 'Cần chọn hình thức xử lý khi chấp nhận báo cáo.');
    }
    if (dto.action === 'REJECT' && dto.resolution) {
      throw fieldError('resolution', 'Bác bỏ báo cáo không đi kèm hình thức xử lý.');
    }
    const report = await this.reports.findById(this.objectId(reportId)).lean();
    if (!report) throw notFound();
    if (!OPEN_STATUSES.includes(report.status)) {
      throw invalidTransition('Báo cáo đã được xử lý trước đó.');
    }
    if (report.version !== dto.expectedVersion) throw versionConflict();
    const resolution = dto.action === 'RESOLVE' ? dto.resolution! : undefined;
    if (resolution) this.assertResolutionAllowed(report, resolution, actor);

    const lock = randomUUID();
    const locked = await this.reports.findOneAndUpdate(
      {
        _id: report._id,
        version: dto.expectedVersion,
        status: { $in: OPEN_STATUSES },
        decisionLock: { $exists: false },
      },
      { $set: { decisionLock: lock } },
    );
    if (!locked) throw versionConflict();

    let affectedResourceId: string | undefined;
    try {
      affectedResourceId = resolution
        ? await this.applyResolution(report, resolution, actor, dto.reason, requestId)
        : undefined;
    } catch (error) {
      await this.reports.updateOne({ _id: report._id, decisionLock: lock }, { $unset: { decisionLock: 1 } });
      throw error;
    }

    const nextStatus = dto.action === 'RESOLVE' ? ReportStatus.RESOLVED : ReportStatus.REJECTED;
    const updated = await this.reports.findOneAndUpdate(
      { _id: report._id, decisionLock: lock },
      {
        $set: {
          status: nextStatus,
          ...(resolution ? { resolution } : {}),
          decidedBy: new Types.ObjectId(actor.userId),
          decisionReason: dto.reason,
          resolvedAt: new Date(),
        },
        $unset: { activeKey: 1, decisionLock: 1 },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw versionConflict();

    await this.audit.record({
      actorId: actor.userId,
      actorType: 'ADMIN',
      action: nextStatus === ReportStatus.RESOLVED ? 'REPORT_RESOLVED' : 'REPORT_REJECTED',
      resourceType: 'report',
      resourceId: reportId,
      requestId,
      before: { status: report.status, version: report.version },
      after: { status: updated.status, resolution, reason: dto.reason, version: updated.version },
    });
    await this.outbox.enqueue({
      eventType: 'REPORT_DECISION',
      aggregateType: 'REPORT',
      aggregateId: reportId,
      payload: { reporterId: String(report.reporterId), reportId, status: nextStatus },
    });
    return {
      report: await this.presentOne(updated),
      ...(affectedResourceId ? { affectedResourceId } : {}),
      notificationQueued: true,
    };
  }

  // ---------------------------------------------------------------- helpers

  private resolutionsFor(type: ReportTargetType, hasOwner: boolean): ReportResolution[] {
    const handler = this.targets.get(type);
    return [
      ...(handler?.takeDown ? CONTENT_RESOLUTIONS : []),
      ...(hasOwner ? USER_RESOLUTIONS : []),
      ReportResolution.NO_ACTION,
    ];
  }

  private assertResolutionAllowed(report: ReportRecord, resolution: ReportResolution, actor: IdentityContext) {
    if (!this.resolutionsFor(report.targetType, !!report.targetOwnerId).includes(resolution)) {
      throw fieldError('resolution', 'Hình thức xử lý không áp dụng cho loại đối tượng này.');
    }
    // A48: suspending is TV1's action and keeps TV1's permission (USERS.UPDATE).
    if (resolution === ReportResolution.SUSPEND_USER && !hasPermission(actor, 'USERS', 'UPDATE')) {
      throw new ApiException(403, 'FORBIDDEN', 'Bạn cần quyền cập nhật người dùng để khóa tài khoản.');
    }
  }

  private async applyResolution(
    report: ReportRecord,
    resolution: ReportResolution,
    actor: IdentityContext,
    reason: string,
    requestId: string,
  ): Promise<string | undefined> {
    const targetId = String(report.targetId);
    if (CONTENT_RESOLUTIONS.includes(resolution)) {
      await this.targets.get(report.targetType)!.takeDown!({
        targetId,
        actor,
        reason,
        requestId,
        remove: resolution === ReportResolution.REMOVE_CONTENT,
      });
      return targetId;
    }
    const ownerId = report.targetOwnerId ? String(report.targetOwnerId) : undefined;
    if (resolution === ReportResolution.SUSPEND_USER && ownerId) {
      const adminUsers = this.moduleRef.get(AdminUsersService, { strict: false });
      await adminUsers.changeStatus(actor, ownerId, { action: 'SUSPEND', reason }, requestId);
      return ownerId;
    }
    if (resolution === ReportResolution.WARN_USER && ownerId) {
      await this.outbox.enqueue({
        eventType: 'REPORT_USER_WARNED',
        aggregateType: 'REPORT',
        aggregateId: String(report._id),
        payload: {
          recipientId: ownerId,
          targetType: report.targetType,
          targetId,
          reason,
        },
      });
      await this.audit.record({
        actorId: actor.userId,
        actorType: 'ADMIN',
        action: 'USER_WARNED',
        resourceType: 'user',
        resourceId: ownerId,
        requestId,
        after: { reportId: String(report._id), reason },
      });
      return ownerId;
    }
    return undefined;
  }

  private async assertEligibleAssignee(userId: string) {
    const unavailable = () =>
      new ApiException(409, 'ASSIGNEE_UNAVAILABLE', 'Người được giao phải là quản trị viên đang hoạt động và có quyền xử lý báo cáo.');
    if (!isValidObjectId(userId)) throw unavailable();
    const [user, profile] = await Promise.all([
      this.users.findById(userId).select('role status').lean(),
      this.admins.findOne({ userId: new Types.ObjectId(userId) }).lean(),
    ]);
    if (!user || user.status !== AccountStatus.ACTIVE || user.role === Role.USER) throw unavailable();
    if (user.role === Role.SUPER_ADMIN) return;
    if (!profile || profile.status !== AdminStatus.ACTIVE) throw unavailable();
    if (!profile.permissions.some(p => p.module === 'REPORTS' && p.actions.includes('MODERATE'))) {
      throw unavailable();
    }
  }

  private async page(filter: Record<string, unknown>, query: PageQuery) {
    const { page, limit, skip } = pageParams(query);
    const [rows, total] = await Promise.all([
      this.reports.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      this.reports.countDocuments(filter),
    ]);
    const authors = await this.authors.many(rows.map(row => String(row.reporterId)));
    return toPage(rows.map(row => this.present(row, authors.get(String(row.reporterId))!)), total, page, limit);
  }

  private objectId(id: string) {
    if (!isValidObjectId(id)) throw notFound();
    return new Types.ObjectId(id);
  }

  private async presentOne(report: ReportRecord) {
    return this.present(report, await this.authors.one(String(report.reporterId)));
  }

  private present(report: ReportRecord, reporter: { id: string; displayName: string; avatarUrl?: string }) {
    return {
      id: String(report._id),
      targetType: report.targetType,
      targetId: String(report.targetId),
      reason: report.reason,
      description: report.description,
      evidenceFileIds: (report.evidenceFileIds ?? []).map(String),
      reporter,
      status: report.status,
      assignedTo: report.assignedTo ? String(report.assignedTo) : undefined,
      assignmentNote: report.assignmentNote,
      resolution: report.resolution,
      decisionReason: report.decisionReason,
      resolvedAt: report.resolvedAt,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
      version: report.version,
    };
  }

  /**
   * Reports written before the G1 contract was applied used other names
   * (reasonCode, PENDING/DISMISSED, MISINFORMATION). Idempotent; a no-op on clean databases.
   */
  private async migrateLegacyValues() {
    const collection = this.reports.collection;
    await collection.updateMany({ reasonCode: 'MISINFORMATION' }, { $set: { reasonCode: 'INACCURATE_INFO' } });
    await collection.updateMany({ reasonCode: { $exists: true }, reason: { $exists: false } }, { $rename: { reasonCode: 'reason' } });
    await collection.updateMany({ status: 'PENDING' }, { $set: { status: ReportStatus.OPEN } });
    await collection.updateMany({ status: 'DISMISSED' }, { $set: { status: ReportStatus.REJECTED } });
  }
}
