import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { TaxonomyModule } from '../taxonomy/taxonomy.module';
import { Tv2TaxonomyRef } from '../taxonomy/tv2-taxonomy-ref.service';
import {
  TaxonomyRef,
} from './ports';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [TaxonomyModule, FilesModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    // TV2 taxonomy; FileReadyRef comes from FilesModule (TV3).
    { provide: TaxonomyRef, useExisting: Tv2TaxonomyRef },
  ],
  exports: [UsersService, TaxonomyRef],
})
export class UsersModule {}
