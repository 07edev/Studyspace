import { Injectable } from '@nestjs/common';
import type { IdentityContext } from '../../common/identity';
import { ReportTargetType } from './report.schema';

/**
 * ModerationTargetAction (report section 9.3): how a report reaches the domain that owns its target.
 * TV3 never writes places/reviews/users itself. Each owner registers ONE handler for its target
 * type from its own module, the same way StatsRegistry works:
 *
 *   constructor(private readonly reportTargets: ReportTargetRegistry) {}
 *   onModuleInit() {
 *     this.reportTargets.register(ReportTargetType.REVIEW, {
 *       resolve: async id => ({ ownerId: ..., version: ... }),     // throw 404 if not reportable
 *       takeDown: async input => this.reviews.moderate(...),       // HIDE_CONTENT / REMOVE_CONTENT
 *     });
 *   }
 *
 * A target type without a handler answers 422 TARGET_NOT_REPORTABLE instead of storing a report
 * nobody can act on.
 */
export type ReportTargetInfo = {
  /** User who owns the content (receives WARN_USER, is suspended by SUSPEND_USER). */
  ownerId?: string;
  /** Current version of the target, shown to the moderator and used for CAS by the owner. */
  version?: number;
  /** Small, already-redacted summary for the moderator (e.g. { title, status }). */
  summary?: Record<string, unknown>;
};

export type TakeDownInput = {
  targetId: string;
  actor: IdentityContext;
  reason: string;
  requestId: string;
  /** true for REMOVE_CONTENT. Owners without a separate "remove" may hide instead. */
  remove: boolean;
};

export interface ReportTargetHandler {
  /** Must throw ApiException(404, 'NOT_FOUND') when the target does not exist or is not public. */
  resolve(targetId: string): Promise<ReportTargetInfo>;
  /** Admin view of the target in any status (ADM-23). Falls back to `resolve` when omitted. */
  describe?(targetId: string): Promise<ReportTargetInfo>;
  /** Owner-side moderation for HIDE_CONTENT / REMOVE_CONTENT. Omit when the target has no content. */
  takeDown?(input: TakeDownInput): Promise<void>;
}

@Injectable()
export class ReportTargetRegistry {
  private readonly handlers = new Map<ReportTargetType, ReportTargetHandler>();

  register(type: ReportTargetType, handler: ReportTargetHandler) {
    if (this.handlers.has(type)) throw new Error(`Report target "${type}" is already registered.`);
    this.handlers.set(type, handler);
  }

  get(type: ReportTargetType): ReportTargetHandler | undefined {
    return this.handlers.get(type);
  }
}
