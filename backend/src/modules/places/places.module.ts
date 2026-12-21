import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TaxonomyModule } from '../taxonomy/taxonomy.module';
import { AdminPlaceProvidersController } from './admin-place-providers.controller';
import { AdminPlacesController } from './admin-places.controller';
import { AdminPlacesService } from './admin-places.service';
import { OpenDataImporterService } from './import/open-data-importer.service';
import { PlaceAttributesController } from './place-attributes.controller';
import { PlaceAttributesService } from './place-attributes.service';
import { PlaceMediaController } from './place-media.controller';
import { PlaceMediaService } from './place-media.service';
import { PlacesPublicController } from './places-public.controller';
import { PlacesPublicService } from './places-public.service';
import { PlacesStatsContributor } from './places-stats.contributor';
import { FavoriteLookupRegistry } from './ports/favorite-lookup.port';
import { PlaceFileRef } from './ports/place-file.port';
import { CandidateTokenService } from './providers/candidate-token.service';
import { DuplicateCheckService } from './providers/duplicate-check.service';
import { PlaceProvidersService } from './providers/place-providers.service';
import { ImportJobEntity, ImportJobSchema } from './schemas/import-job.schema';
import {
  PlaceAttributeDefinitionEntity,
  PlaceAttributeDefinitionSchema,
} from './schemas/place-attribute-definition.schema';
import { PlaceFileEntity, PlaceFileSchema } from './schemas/place-file.schema';
import { PlaceHistoryEntity, PlaceHistorySchema } from './schemas/place-history.schema';
import { PlaceEntity, PlaceSchema } from './schemas/place.schema';

@Module({
  imports: [
    TaxonomyModule,
    MongooseModule.forFeature([
      { name: PlaceEntity.name, schema: PlaceSchema },
      { name: PlaceAttributeDefinitionEntity.name, schema: PlaceAttributeDefinitionSchema },
      { name: PlaceFileEntity.name, schema: PlaceFileSchema },
      { name: PlaceHistoryEntity.name, schema: PlaceHistorySchema },
      { name: ImportJobEntity.name, schema: ImportJobSchema },
    ]),
  ],
  controllers: [
    PlaceAttributesController,
    PlaceMediaController,
    PlacesPublicController,
    AdminPlaceProvidersController,
    AdminPlacesController,
  ],
  providers: [
    PlaceAttributesService,
    PlaceMediaService,
    PlacesPublicService,
    CandidateTokenService,
    DuplicateCheckService,
    PlaceProvidersService,
    OpenDataImporterService,
    AdminPlacesService,
    PlacesStatsContributor,
    FavoriteLookupRegistry,
    { provide: PlaceFileRef, useExisting: PlaceMediaService },
  ],
  exports: [
    PlaceAttributesService,
    PlaceMediaService,
    PlacesPublicService,
    CandidateTokenService,
    DuplicateCheckService,
    PlaceProvidersService,
    OpenDataImporterService,
    AdminPlacesService,
    PlacesStatsContributor,
    FavoriteLookupRegistry,
    PlaceFileRef,
    MongooseModule,
  ],
})
export class PlacesModule {}
