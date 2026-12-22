import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Post, PostSchema } from '../posts/post.schema';
import { Comment, CommentSchema } from './comment.schema';
import { CommentLike, CommentLikeSchema } from './comment-like.schema';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { AdminCommentsController } from './admin-comments.controller';
import { AuditModule } from '../audit/audit.module';
import { OutboxModule } from '../outbox/outbox.module';
import { AuthorsModule } from '../authors/authors.module';
import { FilesModule } from '../files/files.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Comment.name, schema: CommentSchema },
      { name: CommentLike.name, schema: CommentLikeSchema },
      { name: Post.name, schema: PostSchema },
    ]),
    AuditModule,
    OutboxModule,
    AuthorsModule,
    FilesModule,
  ],
  controllers: [CommentsController, AdminCommentsController],
  providers: [CommentsService],
  exports: [CommentsService],
})
export class CommentsModule {}
