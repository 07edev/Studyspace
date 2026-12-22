import { Injectable } from '@nestjs/common';
import { ApiException } from '../../common/api-error';
import { UsersService } from '../users/users.service';

/** PublicAuthor (FE Contracts): only these three fields may leave the server for content. */
export type PublicAuthor = { id: string; displayName: string; avatarUrl?: string };

const FALLBACK_NAME = 'Người dùng StudySpace';

/**
 * TV3 → TV1 boundary for showing who wrote a post, comment, document or report.
 * It never reads the users collection itself: every lookup goes through TV1's
 * `UsersService.publicProfile`, so privacy and account-status rules stay in one place.
 * Accounts that are not public (suspended, deleted, …) are shown with a neutral placeholder.
 */
@Injectable()
export class AuthorDirectory {
  constructor(private readonly users: UsersService) {}

  async one(userId: string): Promise<PublicAuthor> {
    return (await this.many([userId])).get(userId) ?? { id: userId, displayName: FALLBACK_NAME };
  }

  /** Resolves each distinct id once; the result map always has an entry for every id. */
  async many(userIds: Iterable<string>): Promise<Map<string, PublicAuthor>> {
    const unique = [...new Set(userIds)];
    const entries = await Promise.all(unique.map(async id => [id, await this.lookup(id)] as const));
    return new Map(entries);
  }

  private async lookup(userId: string): Promise<PublicAuthor> {
    try {
      const profile = await this.users.publicProfile(userId);
      return {
        id: profile.id,
        displayName: profile.displayName,
        ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
      };
    } catch (error) {
      if (error instanceof ApiException && error.code === 'NOT_FOUND') {
        return { id: userId, displayName: FALLBACK_NAME };
      }
      throw error;
    }
  }
}
