import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';

// Notification.type in the G1 data dictionary.
export enum NotificationType {
  SUGGESTION_RESULT = 'SUGGESTION_RESULT',
  DOCUMENT_RESULT = 'DOCUMENT_RESULT',
  REPORT_RESULT = 'REPORT_RESULT',
  POST_INTERACTION = 'POST_INTERACTION',
  ADMIN_MESSAGE = 'ADMIN_MESSAGE',
  SYSTEM = 'SYSTEM',
}

// Where the app navigates when a notification is opened.
export enum NotificationTargetType {
  POST = 'POST',
  COMMENT = 'COMMENT',
  DOCUMENT = 'DOCUMENT',
  REPORT = 'REPORT',
  PLACE = 'PLACE',
  REVIEW = 'REVIEW',
  SUGGESTION = 'SUGGESTION',
  USER = 'USER',
}

@Schema({ collection: 'notifications', timestamps: true })
export class Notification {
  @Prop({ type: 'ObjectId', ref: 'User', required: true, index: true })
  recipientId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(NotificationType), required: true })
  type: NotificationType;

  @Prop({ required: true, trim: true, maxlength: 200 })
  title: string;

  @Prop({ required: true, trim: true, maxlength: 1000 })
  body: string;

  @Prop({ type: String, enum: Object.values(NotificationTargetType) })
  targetType?: NotificationTargetType;

  @Prop({ type: 'ObjectId' })
  targetId?: Types.ObjectId;

  // For COMMENT targets: the post to open and, for a reply, the comment it answers.
  @Prop({ type: 'ObjectId' })
  postId?: Types.ObjectId;

  @Prop({ type: 'ObjectId' })
  parentId?: Types.ObjectId;

  @Prop({ type: 'ObjectId', required: true, unique: true })
  sourceEventId: Types.ObjectId;

  @Prop({ type: Date, default: null })
  readAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ recipientId: 1, createdAt: -1 });
NotificationSchema.index({ recipientId: 1, readAt: 1, createdAt: -1 });
