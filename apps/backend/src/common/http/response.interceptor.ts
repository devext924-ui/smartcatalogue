import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { map, type Observable } from 'rxjs';
import { getRequestId } from './request-id.middleware';

/** Success envelope (API_DESIGN.md §3). */
export interface SuccessEnvelope<T> {
  data: T;
  meta: {
    request_id: string;
    [key: string]: unknown;
  };
}

/**
 * Wraps every successful controller return value in the standard `{ data, meta }`
 * envelope so all four clients handle responses uniformly.
 *
 * A handler that already returns an object with cursor pagination can attach a
 * `meta` via the {@link PaginatedResult} convention (added with the first list
 * endpoints); by default `meta` carries the correlation id.
 */
@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<T, SuccessEnvelope<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<SuccessEnvelope<T>> {
    const request = context.switchToHttp().getRequest<Request>();
    const requestId = getRequestId(request);

    return next.handle().pipe(
      map((payload) => {
        // Allow handlers to supply their own meta (e.g. pagination cursors).
        if (isEnvelopeWithMeta(payload)) {
          return {
            data: payload.data as T,
            meta: { request_id: requestId, ...payload.meta },
          };
        }
        return { data: payload, meta: { request_id: requestId } };
      }),
    );
  }
}

function isEnvelopeWithMeta(value: unknown): value is { data: unknown; meta: Record<string, unknown> } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    'meta' in value &&
    typeof (value as { meta: unknown }).meta === 'object'
  );
}
