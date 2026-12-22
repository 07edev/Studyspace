import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuthorDirectory } from './author-directory.service';

// TV3: shared PublicAuthor lookup for posts, comments, documents and reports.
@Module({
  imports: [UsersModule],
  providers: [AuthorDirectory],
  exports: [AuthorDirectory],
})
export class AuthorsModule {}
