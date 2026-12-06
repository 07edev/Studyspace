import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/configuration';
import { MongooseModule } from '@nestjs/mongoose';
import { FileAccessRegistry } from './file-access.registry';
import { FileAsset, FileAssetSchema } from './file.schema';
import { FileScanner, FileStorage } from './file-storage';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';
import { ClamAvScanner } from './clamav-scanner';
import { S3FileStorage } from './s3-file-storage';
import { DevFileScanner, LocalFileStorage } from './local-file-storage';
import { LocalFilesController } from './local-files.controller';
import { FileReadyRef } from '../users/ports';

@Module({
  imports: [MongooseModule.forFeature([{ name: FileAsset.name, schema: FileAssetSchema }])],
  controllers: [FilesController, LocalFilesController],
  providers: [
    FileAccessRegistry,
    FilesService,
    S3FileStorage,
    ClamAvScanner,
    LocalFileStorage,
    DevFileScanner,
    // S3 and ClamAV whenever they are configured (always, in production). Without them, outside
    // production, files live on the local disk and are not virus-scanned: a development convenience.
    {
      provide: FileStorage,
      inject: [APP_CONFIG, S3FileStorage, LocalFileStorage],
      useFactory: (config: AppConfig, s3: S3FileStorage, local: LocalFileStorage) =>
        config.files?.s3Bucket || config.nodeEnv === 'production' ? s3 : local,
    },
    {
      provide: FileScanner,
      inject: [APP_CONFIG, ClamAvScanner, DevFileScanner],
      useFactory: (config: AppConfig, clam: ClamAvScanner, dev: DevFileScanner) =>
        config.files?.clamAvHost || config.nodeEnv === 'production' ? clam : dev,
    },
    { provide: FileReadyRef, useExisting: FilesService },
  ],
  exports: [FileAccessRegistry, FileReadyRef, FileStorage, FilesService],
})
export class FilesModule {}
