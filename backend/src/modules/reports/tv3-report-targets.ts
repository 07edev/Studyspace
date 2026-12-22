import { Injectable, OnModuleInit } from '@nestjs/common';
import { ApiException } from '../../common/api-error';
import { CommentsService } from '../comments/comments.service';
import { DocumentsService } from '../documents/documents.service';
import { PostsService } from '../posts/posts.service';
import { UsersService } from '../users/users.service';
import { ReportTargetRegistry, type TakeDownInput } from './ports';
import { ReportTargetType } from './report.schema';

// Content that is already not public counts as taken down; the report can still be closed.
const alreadyDown = (error: unknown) =>
  error instanceof ApiException && error.code === 'INVALID_STATE_TRANSITION';

/**
 * Registers the report targets TV3 owns (POST, COMMENT, DOCUMENT) and USER, which only needs
 * TV1's public profile to check that the account exists. PLACE and REVIEW stay unregistered until
 * TV2 registers its handlers (see ports.ts); until then they answer TARGET_NOT_REPORTABLE.
 */
@Injectable()
export class Tv3ReportTargets implements OnModuleInit {
  constructor(
    private readonly registry: ReportTargetRegistry,
    private readonly posts: PostsService,
    private readonly comments: CommentsService,
    private readonly documents: DocumentsService,
    private readonly users: UsersService,
  ) {}

  onModuleInit() {
    this.registry.register(ReportTargetType.POST, {
      resolve: async id => ({
        ownerId: await this.posts.reportableOwner(id),
        version: await this.posts.moderationVersion(id),
      }),
      describe: async id => {
        const post = await this.posts.adminDetail(id);
        return {
          ownerId: post.authorId,
          version: post.version,
          summary: { title: post.title, status: post.status, author: post.author },
        };
      },
      takeDown: input => this.hide(() => this.posts.moderate(
        input.actor, input.targetId, { action: 'HIDE', reason: input.reason }, input.requestId,
      )),
    });

    this.registry.register(ReportTargetType.COMMENT, {
      resolve: async id => ({
        ownerId: await this.comments.reportableOwner(id),
        version: await this.comments.moderationVersion(id),
      }),
      describe: async id => {
        const comment = await this.comments.adminDetail(id);
        return {
          ownerId: comment.authorId,
          version: comment.version,
          summary: { content: comment.content, status: comment.status, postId: comment.postId, author: comment.author },
        };
      },
      takeDown: input => this.hide(() => this.comments.moderate(
        input.actor, input.targetId, { action: 'HIDE', reason: input.reason }, input.requestId,
      )),
    });

    this.registry.register(ReportTargetType.DOCUMENT, {
      resolve: async id => ({
        ownerId: await this.documents.reportableOwner(id),
        version: await this.documents.moderationVersion(id),
      }),
      describe: async id => {
        const document = await this.documents.adminDetail(id);
        return {
          ownerId: document.author.id,
          version: document.version,
          summary: { title: document.title, status: document.status, author: document.author },
        };
      },
      takeDown: (input: TakeDownInput) => this.hide(async () => this.documents.moderate(
        input.actor,
        input.targetId,
        {
          action: 'HIDE',
          reason: input.reason,
          expectedVersion: await this.documents.moderationVersion(input.targetId),
        },
        input.requestId,
      )),
    });

    // USER: TV1 owns accounts. Existence goes through TV1's public profile; suspension is done
    // by ReportsService through TV1's AdminUsersService (never by writing users directly).
    this.registry.register(ReportTargetType.USER, {
      resolve: async id => {
        const author = await this.users.publicProfile(id);
        return { ownerId: author.id, summary: { displayName: author.displayName } };
      },
    });
  }

  private async hide(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (error) {
      if (!alreadyDown(error)) throw error;
    }
  }
}
