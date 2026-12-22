import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { ApiException } from '../../common/api-error';
import type { IdentityContext } from '../../common/identity';
import { escapeRegex, pageParams, toPage } from '../../common/utils/page';
import { AuthorDirectory, type PublicAuthor } from '../authors/author-directory.service';
import { AuditService } from '../audit/audit.service';
import { FileAccessRegistry } from '../files/file-access.registry';
import { FilePurpose } from '../files/file.schema';
import { FilesService } from '../files/files.service';
import { OutboxService } from '../outbox/outbox.service';
import { Post, PostStatus } from '../posts/post.schema';
import { Comment, CommentStatus } from './comment.schema';
import { CommentLike } from './comment-like.schema';
import {
  AdminCommentsQuery,
  CommentModerationDto,
  CommentsQuery,
  CreateCommentDto,
  PatchCommentDto,
} from './dto/comments.dto';

type CommentRecord = {
  _id: Types.ObjectId;
  postId: Types.ObjectId;
  parentId?: Types.ObjectId;
  authorId: Types.ObjectId;
  content: string;
  imageFileId?: Types.ObjectId;
  status: CommentStatus;
  replyCount?: number;
  likesCount?: number;
  version?: number;
  createdAt: Date;
  updatedAt: Date;
};

const notFound = () => new ApiException(404, 'NOT_FOUND', 'Không tìm thấy dữ liệu.');
const invalidParent = () =>
  new ApiException(422, 'PARENT_COMMENT_INVALID', 'Bình luận cha không hợp lệ.');
const forbidden = () => new ApiException(403, 'FORBIDDEN', 'Bạn không có quyền sửa bình luận này.');

@Injectable()
export class CommentsService implements OnModuleInit {
  constructor(
    @InjectModel(Comment.name) private readonly comments: Model<Comment>,
    @InjectModel(CommentLike.name) private readonly likes: Model<CommentLike>,
    @InjectModel(Post.name) private readonly posts: Model<Post>,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly authors: AuthorDirectory,
    private readonly files: FilesService,
    private readonly fileAccess: FileAccessRegistry,
  ) {}

  onModuleInit() {
    // A comment picture is public while its comment and post are; admins with COMMENTS.READ
    // still see it after moderation. The uploader always sees their own file (FilesService).
    this.fileAccess.register(FilePurpose.POST_IMAGE, 'comments', async (file, actor) => {
      const comment = await this.comments.findOne({ imageFileId: new Types.ObjectId(file.id) })
        .select('status postId').lean();
      if (!comment) return false;
      if (actor && (actor.role === 'SUPER_ADMIN' || actor.permissions.some(
        permission => permission.module === 'COMMENTS' && permission.actions.includes('READ' as never),
      ))) {
        return true;
      }
      if (comment.status !== CommentStatus.PUBLISHED) return false;
      return Boolean(await this.posts.exists({ _id: comment.postId, status: PostStatus.PUBLISHED }));
    });
  }

  private id(value: string) {
    if (!isValidObjectId(value)) throw notFound();
    return new Types.ObjectId(value);
  }

  async reportableOwner(commentId: string) {
    const comment = await this.comments.findOne({
      _id: this.id(commentId),
      status: CommentStatus.PUBLISHED,
    }).select('authorId postId');
    if (!comment) throw notFound();
    const post = await this.posts.findOne({
      _id: comment.postId,
      status: PostStatus.PUBLISHED,
    }).select('_id');
    if (!post) throw notFound();
    return String(comment.authorId);
  }

  async moderationVersion(commentId: string) {
    const comment = await this.comments.findById(this.id(commentId)).select('version');
    if (!comment) throw notFound();
    return comment.version ?? 1;
  }

  async list(postId: string, query: CommentsQuery, viewerId?: string) {
    const post = await this.posts.findOne({
      _id: this.id(postId),
      status: PostStatus.PUBLISHED,
    }).select('_id');
    if (!post) throw notFound();

    const filter: Record<string, unknown> = {
      postId: post._id,
      status: { $in: [CommentStatus.PUBLISHED, CommentStatus.HIDDEN, CommentStatus.DELETED] },
    };
    if (query.parentId) {
      const parent = await this.comments.findOne({
        _id: this.id(query.parentId),
        postId: post._id,
        parentId: { $exists: false },
        status: { $in: [CommentStatus.PUBLISHED, CommentStatus.HIDDEN, CommentStatus.DELETED] },
      }).select('_id');
      if (!parent) throw invalidParent();
      filter.parentId = parent._id;
    } else {
      filter.parentId = { $exists: false };
    }

    const { page, limit, skip } = pageParams(query);
    const [rows, total] = await Promise.all([
      this.comments.find(filter).sort({ createdAt: 1, _id: 1 }).skip(skip).limit(limit).lean(),
      this.comments.countDocuments(filter),
    ]);
    const liked = viewerId && rows.length
      ? await this.likes.find({
          userId: this.id(viewerId),
          commentId: { $in: rows.map(row => row._id) },
        }).distinct('commentId')
      : [];
    return toPage(
      await this.presentMany(rows, false, new Set(liked.map(String))),
      total,
      page,
      limit,
    );
  }

  async adminList(query: AdminCommentsQuery) {
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, unknown> = {};
    if (query.postId) filter.postId = this.id(query.postId);
    if (query.status) filter.status = query.status;
    if (query.q?.trim()) filter.content = new RegExp(escapeRegex(query.q.trim()), 'i');
    const [rows, total] = await Promise.all([
      this.comments.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      this.comments.countDocuments(filter),
    ]);
    return toPage(await this.presentMany(rows, true), total, page, limit);
  }

  async adminDetail(commentId: string) {
    const comment = await this.comments.findById(this.id(commentId)).lean();
    if (!comment) throw notFound();
    // A38: the moderator sees the comment with its thread context, even when the post is hidden.
    const [post, parent] = await Promise.all([
      this.posts.findById(comment.postId).select('title status authorId').lean(),
      comment.parentId ? this.comments.findById(comment.parentId).lean() : null,
    ]);
    return {
      ...(await this.presentOne(comment, true)),
      post: post ? { id: String(post._id), title: post.title, status: post.status } : undefined,
      parent: parent ? await this.presentOne(parent, true) : undefined,
    };
  }

  async moderate(
    actor: IdentityContext,
    commentId: string,
    dto: CommentModerationDto,
    requestId: string,
  ) {
    const id = this.id(commentId);
    const comment = await this.comments.findById(id);
    if (!comment) throw notFound();
    const expectedStatus = dto.action === 'HIDE' ? CommentStatus.PUBLISHED : CommentStatus.HIDDEN;
    const nextStatus = dto.action === 'HIDE' ? CommentStatus.HIDDEN : CommentStatus.PUBLISHED;
    const currentVersion = comment.version ?? 1;
    const expectedVersion = dto.expectedVersion ?? currentVersion;
    if (comment.status !== expectedStatus) {
      throw new ApiException(409, 'INVALID_STATE_TRANSITION', dto.action === 'HIDE'
        ? 'Chỉ có thể ẩn bình luận đang hiển thị.'
        : 'Chỉ có thể khôi phục bình luận đang bị ẩn.');
    }
    if (currentVersion !== expectedVersion) {
      throw new ApiException(409, 'VERSION_CONFLICT', 'Bình luận đã được cập nhật bởi người khác. Vui lòng tải lại.');
    }
    if (nextStatus === CommentStatus.PUBLISHED) {
      const post = await this.posts.findOne({ _id: comment.postId, status: PostStatus.PUBLISHED }).select('_id');
      if (!post) throw new ApiException(409, 'INVALID_STATE_TRANSITION', 'Không thể khôi phục bình luận khi bài viết chưa được đăng.');
    }
    const updated = await this.comments.findOneAndUpdate(
      {
        _id: id,
        status: expectedStatus,
        ...(expectedVersion === 1
          ? { $or: [{ version: 1 }, { version: { $exists: false } }] }
          : { version: expectedVersion }),
      },
      { $set: { status: nextStatus, version: expectedVersion + 1 } },
      { returnDocument: 'after' },
    );
    if (!updated) throw new ApiException(409, 'VERSION_CONFLICT', 'Bình luận đã được cập nhật bởi người khác.');

    const counter = dto.action === 'HIDE' ? -1 : 1;
    const changes: Promise<unknown>[] = [
      this.posts.updateOne(
        { _id: comment.postId, ...(counter < 0 ? { commentsCount: { $gt: 0 } } : {}) },
        { $inc: { commentsCount: counter } },
      ),
    ];
    if (comment.parentId) {
      changes.push(this.comments.updateOne(
        { _id: comment.parentId, ...(counter < 0 ? { replyCount: { $gt: 0 } } : {}) },
        { $inc: { replyCount: counter } },
      ));
    }
    await Promise.all(changes);
    await this.audit.record({
      actorId: actor.userId,
      actorType: 'ADMIN',
      action: dto.action === 'HIDE' ? 'COMMENT_HIDDEN' : 'COMMENT_RESTORED',
      resourceType: 'COMMENT',
      resourceId: commentId,
      requestId,
      before: { status: expectedStatus, version: currentVersion },
      after: { status: nextStatus, version: updated.version, reason: dto.reason },
    });
    await this.outbox.enqueue({
      eventType: 'POST_MODERATION_RESULT',
      aggregateType: 'COMMENT',
      aggregateId: commentId,
      payload: {
        recipientId: String(comment.authorId),
        targetType: 'COMMENT',
        targetId: commentId,
        action: dto.action,
        reason: dto.reason,
      },
    });
    return this.presentOne(updated.toObject(), true);
  }

  async create(postId: string, userId: string, dto: CreateCommentDto) {
    const id = this.id(postId);
    const post = await this.posts.findOne({ _id: id, status: PostStatus.PUBLISHED }).select('_id authorId');
    if (!post) throw notFound();

    let parentId: Types.ObjectId | undefined;
    let parentAuthorId: Types.ObjectId | undefined;
    if (dto.parentId) {
      parentId = this.id(dto.parentId);
      const parent = await this.comments.findOne({
        _id: parentId,
        postId: id,
        parentId: { $exists: false },
        status: CommentStatus.PUBLISHED,
      }).select('_id authorId');
      if (!parent) throw invalidParent();
      parentAuthorId = parent.authorId;
    }

    const content = dto.content?.trim() ?? '';
    if (!content && !dto.imageFileId) {
      const message = 'Bình luận cần có nội dung hoặc một ảnh.';
      throw new ApiException(422, 'VALIDATION_ERROR', message, [{ field: 'content', rule: 'required', message }]);
    }
    if (dto.imageFileId) {
      await this.files.assertReadyForPurpose(dto.imageFileId, userId, FilePurpose.POST_IMAGE);
    }
    const comment = await this.comments.create({
      postId: id,
      parentId,
      authorId: this.id(userId),
      content,
      ...(dto.imageFileId ? { imageFileId: new Types.ObjectId(dto.imageFileId) } : {}),
      status: CommentStatus.PUBLISHED,
    });
    const changes: Promise<unknown>[] = [
      this.posts.updateOne({ _id: id, status: PostStatus.PUBLISHED }, { $inc: { commentsCount: 1 } }),
    ];
    if (parentId) {
      changes.push(this.comments.updateOne(
        { _id: parentId, status: CommentStatus.PUBLISHED },
        { $inc: { replyCount: 1 } },
      ));
    }
    await Promise.all(changes);
    const recipients = new Set([String(post.authorId), ...(parentAuthorId ? [String(parentAuthorId)] : [])]);
    recipients.delete(userId);
    await Promise.all([...recipients].map(recipientId => {
      const isReplyRecipient = parentAuthorId !== undefined && recipientId === String(parentAuthorId);
      return this.outbox.enqueue({
        eventType: 'POST_INTERACTION',
        aggregateType: 'POST',
        aggregateId: String(id),
        payload: {
          recipientId,
          // Opening it shows the post scrolled to this comment (and its thread when it is a reply).
          targetType: 'COMMENT',
          targetId: String(comment._id),
          postId: String(id),
          ...(parentId ? { parentId: String(parentId) } : {}),
          title: isReplyRecipient ? 'Có phản hồi mới' : 'Bình luận mới',
          body: 'Nội dung bạn theo dõi vừa có hoạt động mới.',
        },
      });
    }));
    return this.presentOne(comment.toObject());
  }

  async update(commentId: string, userId: string, dto: PatchCommentDto) {
    const comment = await this.comments.findById(this.id(commentId));
    if (!comment || comment.status === CommentStatus.DELETED) throw notFound();
    if (String(comment.authorId) !== userId) throw forbidden();
    if (comment.status !== CommentStatus.PUBLISHED) {
      throw new ApiException(409, 'INVALID_STATE_TRANSITION', 'Bình luận đang bị ẩn và không thể chỉnh sửa.');
    }
    if (!dto.content && !comment.imageFileId) {
      const message = 'Bình luận cần có nội dung.';
      throw new ApiException(422, 'VALIDATION_ERROR', message, [{ field: 'content', rule: 'required', message }]);
    }
    comment.content = dto.content;
    comment.version = (comment.version ?? 1) + 1;
    await comment.save();
    return this.presentOne(comment.toObject());
  }

  async remove(commentId: string, userId: string) {
    const comment = await this.comments.findById(this.id(commentId));
    if (!comment || comment.status === CommentStatus.DELETED) throw notFound();
    if (String(comment.authorId) !== userId) throw forbidden();

    const wasPublished = comment.status === CommentStatus.PUBLISHED;
    comment.status = CommentStatus.DELETED;
    comment.version = (comment.version ?? 1) + 1;
    await comment.save();
    if (wasPublished) {
      const changes: Promise<unknown>[] = [
        this.posts.updateOne(
          { _id: comment.postId, commentsCount: { $gt: 0 } },
          { $inc: { commentsCount: -1 } },
        ),
      ];
      if (comment.parentId) {
        changes.push(this.comments.updateOne(
          { _id: comment.parentId, replyCount: { $gt: 0 } },
          { $inc: { replyCount: -1 } },
        ));
      }
      await Promise.all(changes);
    }
  }

  async like(commentId: string, userId: string) {
        const id = this.id(commentId);
        const comment = await this.comments.findOne({
          _id: id,
          status: CommentStatus.PUBLISHED,
        }).select('_id');
        if (!comment) throw notFound();
        try {
          const result = await this.likes.updateOne(
            { userId: this.id(userId), commentId: id },
            { $setOnInsert: { userId: this.id(userId), commentId: id } },
            { upsert: true },
          );
          if (result.upsertedCount) {
            await this.comments.updateOne({ _id: id }, { $inc: { likesCount: 1 } });
          }
        } catch (error) {
          if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 11000) {
            throw error;
          }
        }
        return { liked: true };
  }

  async unlike(commentId: string, userId: string) {
        const id = this.id(commentId);
        const comment = await this.comments.findOne({
          _id: id,
          status: CommentStatus.PUBLISHED,
        }).select('_id');
        if (!comment) throw notFound();
        const removed = await this.likes.deleteOne({ userId: this.id(userId), commentId: id });
        if (removed.deletedCount) {
          await this.comments.updateOne(
            { _id: id, likesCount: { $gt: 0 } },
            { $inc: { likesCount: -1 } },
          );
        }
  }

  private async presentOne(comment: CommentRecord, includeModerated = false) {
    return this.present(comment, await this.authors.one(String(comment.authorId)), includeModerated);
  }

  private async presentMany(
    rows: CommentRecord[],
    includeModerated = false,
    liked = new Set<string>(),
  ) {
    const authors = await this.authors.many(rows.map(row => String(row.authorId)));
    return rows.map(row =>
      this.present(
        row,
        authors.get(String(row.authorId))!,
        includeModerated,
        liked.has(String(row._id)),
      ),
    );
  }

  private present(
    comment: CommentRecord,
    author: PublicAuthor,
    includeModerated = false,
    isLiked = false,
  ) {
    return {
      id: String(comment._id),
      postId: String(comment.postId),
      parentId: comment.parentId ? String(comment.parentId) : undefined,
      author,
      authorId: String(comment.authorId),
      content: includeModerated || comment.status === CommentStatus.PUBLISHED ? comment.content : '',
      imageFileId: comment.imageFileId && (includeModerated || comment.status === CommentStatus.PUBLISHED)
        ? String(comment.imageFileId)
        : undefined,
      status: comment.status,
      replyCount: comment.replyCount ?? 0,
      likesCount: comment.likesCount ?? 0,
      isLiked,
      version: comment.version ?? 1,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }
}
