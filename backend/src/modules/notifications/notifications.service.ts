import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { ApiException } from '../../common/api-error';
import { AccountStatus } from '../../common/enums';
import { pageParams, toPage } from '../../common/utils/page';
import { User } from '../identity/schemas/user.schema';
import { OutboxService, type OutboxHandler } from '../outbox/outbox.service';
import { RealtimeService } from '../realtime/realtime.service';
import { notificationsOf } from '../users/settings';
import {
  Notification,
  NotificationTargetType,
  NotificationType,
} from './notification.schema';
import { NotificationsQuery } from './dto/notifications.dto';

const notFound = () => new ApiException(404, 'NOT_FOUND', 'Không tìm thấy thông báo.');

type NotificationSetting = 'postInteraction' | 'moderation' | 'adminMessage' | 'system';
const SETTING_BY_TYPE: Record<NotificationType, NotificationSetting> = {
  [NotificationType.SUGGESTION_RESULT]: 'moderation',
  [NotificationType.DOCUMENT_RESULT]: 'moderation',
  [NotificationType.REPORT_RESULT]: 'moderation',
  [NotificationType.POST_INTERACTION]: 'postInteraction',
  [NotificationType.ADMIN_MESSAGE]: 'adminMessage',
  [NotificationType.SYSTEM]: 'system',
};

@Injectable()
export class NotificationsService implements OnModuleInit {
  constructor(
    @InjectModel(Notification.name) private readonly notifications: Model<Notification>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly outbox: OutboxService,
    private readonly realtime: RealtimeService,
  ) {}

  onModuleInit() {
    const handler: OutboxHandler = event => this.handleOutboxEvent(event);
    for (const eventType of [
      'USER_STATUS_CHANGED', // TV1 AdminUsers
      'SUGGESTION_DECIDED', // TV2 place suggestions (S2)
      'NOTIFICATION_REQUESTED', // generic NotificationEvent from TV1/TV2 (report section 9.3)
      'DOCUMENT_MODERATION_RESULT',
      'REPORT_DECISION',
      'REPORT_USER_WARNED',
      'POST_INTERACTION',
      'POST_MODERATION_RESULT',
    ]) {
      this.outbox.subscribe(eventType, handler);
    }
  }

  async list(userId: string, query: NotificationsQuery) {
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, unknown> = { recipientId: new Types.ObjectId(userId) };
    if (query.unreadOnly) filter.readAt = null;
    const [items, total] = await Promise.all([
      this.notifications.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      this.notifications.countDocuments(filter),
    ]);
    return toPage(items.map(item => this.present(item)), total, page, limit);
  }

  async unreadCount(userId: string) {
    const count = await this.notifications.countDocuments({
      recipientId: new Types.ObjectId(userId),
      readAt: null,
    });
    return { count };
  }

  async readAll(userId: string) {
    const result = await this.notifications.updateMany(
      { recipientId: new Types.ObjectId(userId), readAt: null },
      { $set: { readAt: new Date() } },
    );
    return {
      message: result.modifiedCount
        ? `Đã đánh dấu ${result.modifiedCount} thông báo là đã đọc.`
        : 'Không có thông báo chưa đọc.',
    };
  }

  async mark(userId: string, notificationId: string, read: boolean) {
    if (!isValidObjectId(notificationId)) throw notFound();
    const notification = await this.notifications.findOneAndUpdate(
      { _id: notificationId, recipientId: new Types.ObjectId(userId) },
      { $set: { readAt: read ? new Date() : null } },
      { returnDocument: 'after' },
    ).lean();
    if (!notification) throw notFound();
    return this.present(notification);
  }

  async remove(userId: string, notificationId: string) {
    if (!isValidObjectId(notificationId)) throw notFound();
    const result = await this.notifications.deleteOne({
      _id: new Types.ObjectId(notificationId),
      recipientId: new Types.ObjectId(userId),
    });
    if (!result.deletedCount) throw notFound();
    this.realtime.publish(['notifications'], [userId]);
  }

  private async handleOutboxEvent(event: Parameters<OutboxHandler>[0]) {
    const payload = event.payload;
    if (event.eventType === 'USER_STATUS_CHANGED') {
      if (payload.action !== 'SUSPEND' && payload.action !== 'UNSUSPEND') {
        throw new Error('Invalid USER_STATUS_CHANGED action');
      }
      const suspended = payload.action === 'SUSPEND';
      return this.createFromEvent(event, {
        recipientId: event.aggregateId,
        type: NotificationType.ADMIN_MESSAGE,
        setting: 'adminMessage',
        title: suspended ? 'Tài khoản tạm khóa' : 'Tài khoản đã được mở',
        body: suspended
          ? 'Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ bộ phận hỗ trợ nếu cần thêm thông tin.'
          : 'Tài khoản của bạn đã được mở lại.',
      });
    }
    if (event.eventType === 'DOCUMENT_MODERATION_RESULT') {
      const action = payload.action;
      const body = action === 'APPROVE'
        ? 'Tài liệu của bạn đã được duyệt.'
        : action === 'REJECT'
          ? 'Tài liệu của bạn chưa được duyệt.'
          : 'Tài liệu của bạn đã bị ẩn.';
      const reason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 700) : '';
      return this.createFromEvent(event, {
        recipientId: payload.recipientId,
        type: NotificationType.DOCUMENT_RESULT,
        setting: 'moderation',
        title: 'Cập nhật kiểm duyệt tài liệu',
        body: reason && action !== 'APPROVE' ? `${body} Lý do: ${reason}` : body,
        targetType: NotificationTargetType.DOCUMENT,
        targetId: payload.documentId,
      });
    }
    if (event.eventType === 'REPORT_DECISION') {
      // The reporter learns the outcome, never the moderator's internal reason.
      const resolved = payload.status === 'RESOLVED';
      return this.createFromEvent(event, {
        recipientId: payload.reporterId,
        type: NotificationType.REPORT_RESULT,
        setting: 'moderation',
        title: 'Cập nhật báo cáo',
        body: resolved
          ? 'Báo cáo của bạn đã được xem xét và xử lý. Cảm ơn bạn đã giúp cộng đồng an toàn hơn.'
          : 'Báo cáo của bạn đã được xem xét; nội dung chưa đến mức vi phạm quy định.',
        targetType: NotificationTargetType.REPORT,
        targetId: payload.reportId,
      });
    }
    if (event.eventType === 'POST_INTERACTION') {
      return this.createFromEvent(event, {
        recipientId: payload.recipientId,
        type: NotificationType.POST_INTERACTION,
        setting: 'postInteraction',
        title: typeof payload.title === 'string' ? payload.title : 'Tương tác mới',
        body: typeof payload.body === 'string' ? payload.body : 'Bài viết của bạn vừa có tương tác mới.',
        targetType: payload.targetType,
        targetId: payload.targetId,
        postId: payload.postId,
        parentId: payload.parentId,
      });
    }
    if (event.eventType === 'POST_MODERATION_RESULT') {
      if (payload.action !== 'HIDE' && payload.action !== 'RESTORE') {
        throw new Error('Invalid POST_MODERATION_RESULT action');
      }
      const hidden = payload.action === 'HIDE';
      const reason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 700) : '';
      return this.createFromEvent(event, {
        recipientId: payload.recipientId,
        type: NotificationType.ADMIN_MESSAGE,
        setting: 'moderation',
        title: 'Cập nhật kiểm duyệt nội dung',
        body: `${hidden ? 'Nội dung của bạn đã bị ẩn.' : 'Nội dung của bạn đã được khôi phục.'}${reason ? ` Lý do: ${reason}` : ''}`,
        targetType: payload.targetType,
        targetId: payload.targetId,
      });
    }
    if (event.eventType === 'REPORT_USER_WARNED') {
      const reason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 700) : '';
      return this.createFromEvent(event, {
        recipientId: payload.recipientId,
        type: NotificationType.ADMIN_MESSAGE,
        setting: 'moderation',
        title: 'Nhắc nhở từ ban quản trị',
        body: `Nội dung hoặc hành vi của bạn đã bị báo cáo và được xác nhận vi phạm quy định cộng đồng.${reason ? ` Lý do: ${reason}` : ''}`,
        targetType: payload.targetType,
        targetId: payload.targetId,
      });
    }
    if (event.eventType === 'SUGGESTION_DECIDED') {
      // Contract for TV2: payload { recipientId, suggestionId, action: 'APPROVE' | 'REJECT', reason? }.
      if (payload.action !== 'APPROVE' && payload.action !== 'REJECT') {
        throw new Error('Invalid SUGGESTION_DECIDED action');
      }
      const reason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 700) : '';
      return this.createFromEvent(event, {
        recipientId: payload.recipientId,
        type: NotificationType.SUGGESTION_RESULT,
        setting: 'moderation',
        title: 'Kết quả đề xuất địa điểm',
        body: payload.action === 'APPROVE'
          ? 'Đề xuất địa điểm của bạn đã được duyệt. Cảm ơn bạn đã đóng góp!'
          : `Đề xuất địa điểm của bạn chưa được duyệt.${reason ? ` Lý do: ${reason}` : ''}`,
        targetType: NotificationTargetType.SUGGESTION,
        targetId: payload.suggestionId,
      });
    }
    if (event.eventType === 'NOTIFICATION_REQUESTED') {
      // NotificationEvent { recipientId, type, title, body, targetType?, targetId? } from TV1/TV2.
      const type = Object.values(NotificationType).includes(payload.type as NotificationType)
        ? payload.type as NotificationType
        : undefined;
      if (!type || typeof payload.title !== 'string' || typeof payload.body !== 'string') {
        throw new Error('Invalid NOTIFICATION_REQUESTED payload');
      }
      return this.createFromEvent(event, {
        recipientId: payload.recipientId,
        type,
        setting: SETTING_BY_TYPE[type],
        title: payload.title,
        body: payload.body,
        targetType: payload.targetType,
        targetId: payload.targetId,
      });
    }
  }

  private async createFromEvent(
    event: Parameters<OutboxHandler>[0],
    input: {
      recipientId: unknown;
      type: NotificationType;
      /** Which NotificationSettings switch (TV1) lets the user silence this. */
      setting: NotificationSetting;
      title: string;
      body: string;
      targetType?: unknown;
      targetId?: unknown;
      postId?: unknown;
      parentId?: unknown;
    },
  ) {
    const recipientIdValue = typeof input.recipientId === 'string' && isValidObjectId(input.recipientId)
      ? input.recipientId
      : undefined;
    if (!recipientIdValue) {
      throw new Error(`Invalid notification recipient for ${event.eventType}`);
    }
    const recipientId = new Types.ObjectId(recipientIdValue);
    const user = await this.users.findById(recipientId).select('status notificationSettings').lean();
    if (!user || user.status === AccountStatus.DELETED) return;

    const settings = notificationsOf(user);
    if (!settings[input.setting]) return;

    const targetType = Object.values(NotificationTargetType).includes(input.targetType as NotificationTargetType)
      ? input.targetType as NotificationTargetType
      : undefined;
    const targetIdValue = typeof input.targetId === 'string' && isValidObjectId(input.targetId)
      ? input.targetId
      : undefined;
    const targetId = targetIdValue ? new Types.ObjectId(targetIdValue) : undefined;
    const optionalId = (value: unknown) =>
      typeof value === 'string' && isValidObjectId(value) ? new Types.ObjectId(value) : undefined;
    const postId = optionalId(input.postId);
    const parentId = optionalId(input.parentId);
    await this.notifications.updateOne(
      { sourceEventId: new Types.ObjectId(event.eventId) },
      {
        $setOnInsert: {
          recipientId,
          type: input.type,
          title: input.title.slice(0, 200),
          body: input.body.slice(0, 1000),
          targetType,
          targetId,
          ...(postId ? { postId } : {}),
          ...(parentId ? { parentId } : {}),
          sourceEventId: new Types.ObjectId(event.eventId),
          readAt: null,
        },
      },
      { upsert: true },
    );
    this.realtime.publish(['notifications'], [recipientIdValue]);
  }

  private present(notification: {
    _id: Types.ObjectId;
    type: NotificationType;
    title: string;
    body: string;
    targetType?: NotificationTargetType;
    targetId?: Types.ObjectId;
    postId?: Types.ObjectId;
    parentId?: Types.ObjectId;
    readAt?: Date | null;
    createdAt: Date;
  }) {
    return {
      id: String(notification._id),
      type: notification.type,
      title: notification.title,
      body: notification.body,
      targetType: notification.targetType,
      targetId: notification.targetId ? String(notification.targetId) : undefined,
      postId: notification.postId ? String(notification.postId) : undefined,
      parentId: notification.parentId ? String(notification.parentId) : undefined,
      read: notification.readAt != null,
      readAt: notification.readAt ?? undefined,
      createdAt: notification.createdAt,
    };
  }
}
