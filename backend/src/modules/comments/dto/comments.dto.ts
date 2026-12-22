import { Transform, Type } from 'class-transformer';
import {
  IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { PageQuery } from '../../../common/utils/page';
import { CommentStatus } from '../comment.schema';

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);

// Text, one picture, or both: CommentsService refuses a comment with neither.
export class CreateCommentDto {
  @IsOptional() @trim() @IsString() @MaxLength(2000)
  content?: string;

  @IsOptional() @IsString() @Matches(OBJECT_ID)
  imageFileId?: string;

  @IsOptional() @IsString() @Matches(OBJECT_ID)
  parentId?: string;
}

// Editing changes the text only; it may be emptied when the comment has a picture.
export class PatchCommentDto {
  @trim() @IsString() @MaxLength(2000)
  content: string;
}

export class CommentsQuery extends PageQuery {
  @IsOptional() @IsString() @Matches(OBJECT_ID)
  parentId?: string;
}

export class AdminCommentsQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @IsString() @Matches(OBJECT_ID)
  postId?: string;

  @IsOptional() @IsIn(Object.values(CommentStatus))
  status?: CommentStatus;
}

export class CommentModerationDto {
  @IsIn(['HIDE', 'RESTORE'])
  action: 'HIDE' | 'RESTORE';

  @trim() @IsString() @MinLength(10) @MaxLength(1000)
  reason: string;

  // ContentModerate has no version in the spec; when sent it is enforced (409 VERSION_CONFLICT).
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000)
  expectedVersion?: number;
}
