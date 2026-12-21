import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import type { RequestWithIdentity } from '../../common/decorators/auth.decorators';
import { RealtimeService } from './realtime.service';
import { topicsForMutation } from './realtime.topics';

/** Announces every successful write, so feature modules do not have to. See realtime.topics.ts. */
@Injectable()
export class RealtimeInterceptor implements NestInterceptor {
  constructor(private readonly realtime: RealtimeService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & RequestWithIdentity>();
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next.handle();
    }
    const topics = topicsForMutation(req.path.replace(/^\/api\/v1/, ''));
    if (topics.length === 0) {
      return next.handle();
    }
    return next.handle().pipe(
      tap(result => {
        // Who else must hear about a private change: the account an admin acted on, or the
        // author of the suggestion that was decided.
        const { userId } = req.params as { userId?: string };
        this.realtime.publish(topics, [req.identity?.userId, userId, submitterOf(result)]);
      }),
    );
  }
}

function submitterOf(result: unknown): string | undefined {
  const body = result as { data?: unknown } | null | undefined;
  const item = (body?.data ?? body) as { submittedBy?: { id?: unknown } } | null | undefined;
  return typeof item?.submittedBy?.id === 'string' ? item.submittedBy.id : undefined;
}
