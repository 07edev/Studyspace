import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import type { PlaceFilePurpose } from '../ports/place-file.port';

@Schema({ collection: 'place_files', timestamps: true })
export class PlaceFileEntity {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true })
  ownerId: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    enum: ['PLACE_IMAGE', 'REVIEW_IMAGE', 'EVIDENCE'],
    index: true,
  })
  purpose: PlaceFilePurpose;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: String, required: true })
  ext: string;

  @Prop({ type: Number, required: true })
  sizeBytes: number;

  @Prop({ type: String, required: false })
  originalName?: string;

  @Prop({ type: String, required: false })
  alt?: string;

  @Prop({ type: String, required: true, unique: true })
  storageKey: string;

  @Prop({ type: String, required: true })
  url: string;

  createdAt: Date;
  updatedAt: Date;
}

export const PlaceFileSchema = SchemaFactory.createForClass(PlaceFileEntity);
