import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types, type HydratedDocument } from 'mongoose';

// Enums follow the G1 data dictionary (Report / ReportWrite / ReportDecision) exactly.
export enum ReportTargetType {
  PLACE = 'PLACE',
  REVIEW = 'REVIEW',
  POST = 'POST',
  COMMENT = 'COMMENT',
  DOCUMENT = 'DOCUMENT',
  USER = 'USER',
}

export enum ReportReason {
  SPAM = 'SPAM',
  HARASSMENT = 'HARASSMENT',
  INACCURATE_INFO = 'INACCURATE_INFO',
  INAPPROPRIATE = 'INAPPROPRIATE',
  COPYRIGHT = 'COPYRIGHT',
  OTHER = 'OTHER',
}

export enum ReportStatus {
  OPEN = 'OPEN',
  ASSIGNED = 'ASSIGNED',
  RESOLVED = 'RESOLVED',
  REJECTED = 'REJECTED',
}

export enum ReportResolution {
  HIDE_CONTENT = 'HIDE_CONTENT',
  REMOVE_CONTENT = 'REMOVE_CONTENT',
  WARN_USER = 'WARN_USER',
  SUSPEND_USER = 'SUSPEND_USER',
  NO_ACTION = 'NO_ACTION',
}

@Schema({ collection: 'reports', timestamps: true })
export class Report {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true, index: true })
  reporterId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ReportTargetType), required: true, index: true })
  targetType: ReportTargetType;

  // Polymorphic reference: checked by the target owner's handler, never by a DB foreign key.
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true })
  targetId: Types.ObjectId;

  // Whose content it is (absent for targets without an owner, e.g. a place).
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  targetOwnerId?: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ReportReason), required: true })
  reason: ReportReason;

  @Prop({ type: String, trim: true, maxlength: 2000 })
  description?: string;

  @Prop({ type: [MongooseSchema.Types.ObjectId], ref: 'FileAsset', default: [] })
  evidenceFileIds: Types.ObjectId[];

  @Prop({ type: String, enum: Object.values(ReportStatus), default: ReportStatus.OPEN, index: true })
  status: ReportStatus;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', index: true })
  assignedTo?: Types.ObjectId;

  @Prop({ type: String, trim: true, maxlength: 500 })
  assignmentNote?: string;

  @Prop({ type: String, enum: Object.values(ReportResolution) })
  resolution?: ReportResolution;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  decidedBy?: Types.ObjectId;

  @Prop({ type: String, maxlength: 1000 })
  decisionReason?: string;

  @Prop({ type: Date })
  resolvedAt?: Date;

  @Prop({ type: Number, default: 1, min: 1 })
  version: number;

  // One open report per (reporter, target). Cleared when the report is closed.
  @Prop({ type: String, unique: true, sparse: true, select: false })
  activeKey?: string;

  // Set while a decision is being applied so two moderators cannot act on the same report.
  @Prop({ type: String, select: false })
  decisionLock?: string;

  createdAt: Date;
  updatedAt: Date;
}

export type ReportDocument = HydratedDocument<Report>;
export const ReportSchema = SchemaFactory.createForClass(Report);
ReportSchema.index({ reporterId: 1, targetType: 1, targetId: 1, status: 1, createdAt: -1 });
ReportSchema.index({ status: 1, createdAt: -1 });
ReportSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
ReportSchema.index({ assignedTo: 1, status: 1, createdAt: -1 });
