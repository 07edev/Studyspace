import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { PlaceCategory } from '../place.enums';

export type ImportJobSource =
  | 'OVERTURE'
  | 'FOURSQUARE_OS'
  | 'GEOFABRIK'
  | 'OSM_OVERPASS'
  | 'BATCH_CANDIDATES';

export type ImportJobStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';

@Schema({ collection: 'place_import_jobs', timestamps: true, suppressReservedKeysWarning: true })
export class ImportJobEntity {
  @Prop({ type: String, required: true })
  source: ImportJobSource;

  @Prop({ type: String, required: true, default: 'PENDING' })
  status: ImportJobStatus;

  @Prop({ type: String, required: false })
  provinceCode?: string;

  @Prop({ type: String, required: false })
  wardCode?: string;

  @Prop({ type: String, required: false, enum: Object.values(PlaceCategory) })
  category?: PlaceCategory;

  @Prop({ type: Number, default: 0 })
  totalScanned: number;

  @Prop({ type: Number, default: 0 })
  matchedStudy: number;

  @Prop({ type: Number, default: 0 })
  created: number;

  @Prop({ type: Number, default: 0 })
  updated: number;

  @Prop({ type: Number, default: 0 })
  duplicatesSkipped: number;

  @Prop({ type: Number, default: 0 })
  failed: number;

  @Prop({ type: [String], default: [] })
  errors: string[];

  @Prop({ type: MongooseSchema.Types.ObjectId, required: false })
  actorId?: Types.ObjectId;

  @Prop({ type: Date, required: true, default: () => new Date() })
  startedAt: Date;

  @Prop({ type: Date, required: false })
  finishedAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const ImportJobSchema = SchemaFactory.createForClass(ImportJobEntity);
ImportJobSchema.index({ startedAt: -1 });
ImportJobSchema.index({ source: 1, status: 1 });
