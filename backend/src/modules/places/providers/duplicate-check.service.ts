import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Model, type QueryFilter, Types } from 'mongoose';
import { normalizeSearchText } from '../../../common/utils/text-normalize';
import type { DuplicateCheckDto } from '../dto/place-providers.dto';
import { PlaceOrigin, PlaceStatus } from '../place.enums';
import { PlaceEntity } from '../schemas/place.schema';
import { computeNameSimilarity, evaluateDuplicatePair } from './place-normalizer';

export type DuplicateMatchDto = {
  placeId: string;
  name: string;
  addressText?: string;
  category: string;
  status: string;
  distanceMeters: number;
  similarityScore: number;
  reason?: 'EXTERNAL_ID' | 'COORDS_AND_NAME' | 'DIFFERENT_BRANCH' | 'DISTINCT';
};

/** Re-exported helper preserving backward compatibility with existing unit tests. */
export const nameSimilarityScore = computeNameSimilarity;

@Injectable()
export class DuplicateCheckService {
  constructor(@InjectModel(PlaceEntity.name) private readonly places: Model<PlaceEntity>) {}

  async check(
    dto: DuplicateCheckDto & {
      provider?: PlaceOrigin;
      providerPlaceId?: string;
      phone?: string;
    },
  ): Promise<{
    possibleDuplicates: DuplicateMatchDto[];
    requiresReview: boolean;
  }> {
    const normalized = normalizeSearchText(dto.name);
    const deltaDeg = 0.005; // ~550m box around target coordinates
    const orClauses: QueryFilter<PlaceEntity>[] = [
      {
        location: {
          $geoWithin: {
            $box: [
              [dto.location.lng - deltaDeg, dto.location.lat - deltaDeg],
              [dto.location.lng + deltaDeg, dto.location.lat + deltaDeg],
            ],
          },
        },
      },
    ];
    if (normalized) {
      orClauses.push({ nameNormalized: normalized });
    }
    if (dto.provider && dto.providerPlaceId) {
      orClauses.push({
        sources: {
          $elemMatch: {
            provider: dto.provider,
            providerPlaceId: dto.providerPlaceId,
          },
        },
      });
    }

    const filter: QueryFilter<PlaceEntity> = {
      status: { $ne: PlaceStatus.DELETED },
      ...(dto.excludePlaceId && isValidObjectId(dto.excludePlaceId)
        ? { _id: { $ne: new Types.ObjectId(dto.excludePlaceId) } }
        : {}),
      $or: orClauses,
    };

    const candidates = await this.places.find(filter).limit(60).lean();
    const matches: DuplicateMatchDto[] = [];
    const incomingAddr = dto.address?.displayText ?? dto.address?.line1;

    for (const doc of candidates) {
      const evaluation = evaluateDuplicatePair(
        {
          provider: dto.provider,
          providerPlaceId: dto.providerPlaceId,
          name: dto.name,
          addressText: incomingAddr,
          location: dto.location,
          phone: dto.phone,
        },
        {
          sources: doc.sources,
          name: doc.name,
          addressText: doc.address?.displayText ?? doc.address?.line1,
          location: {
            lat: doc.location.coordinates[1],
            lng: doc.location.coordinates[0],
          },
          phone: doc.phone,
        },
      );

      // Include exact matches & close candidates for human inspection, while skipping clearly distinct distant branches
      const showAsPossible =
        evaluation.same ||
        (evaluation.reason !== 'DIFFERENT_BRANCH' &&
          ((evaluation.distanceMeters <= 150 && evaluation.similarityScore >= 0.45) ||
            (evaluation.distanceMeters <= 40 && evaluation.similarityScore >= 0.3)));

      if (showAsPossible) {
        matches.push({
          placeId: String(doc._id),
          name: doc.name,
          addressText: doc.address?.displayText ?? doc.address?.line1,
          category: doc.category,
          status: doc.status,
          distanceMeters: evaluation.distanceMeters,
          similarityScore: evaluation.similarityScore,
          reason: evaluation.reason,
        });
      }
    }

    matches.sort(
      (a, b) =>
        Number(b.reason === 'EXTERNAL_ID') - Number(a.reason === 'EXTERNAL_ID') ||
        b.similarityScore - a.similarityScore ||
        a.distanceMeters - b.distanceMeters,
    );
    const possibleDuplicates = matches.slice(0, 10);
    const requiresReview = possibleDuplicates.some(
      m =>
        m.reason === 'EXTERNAL_ID' ||
        m.reason === 'COORDS_AND_NAME' ||
        (m.distanceMeters <= 75 && m.similarityScore >= 0.65),
    );
    return { possibleDuplicates, requiresReview };
  }
}
