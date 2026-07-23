import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  type ErrorBody,
  ErrorCode,
  type ErrorDetail,
  defaultCodeForStatus,
} from './error-codes';
import { getRequestId } from './request-id.middleware';

/** Statuses at or above this are treated as server faults and logged with a stack. */
const SERVER_ERROR_THRESHOLD = 500;

/**
 * Translates every thrown error into the single canonical error envelope
 * (API_DESIGN.md §3). Unknown errors become a 500 `INTERNAL` with no internal
 * detail leaked to the client; the full error is logged with the request id.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = getRequestId(request);

    const { status, code, message, details } = this.normalise(exception);

    if (status >= SERVER_ERROR_THRESHOLD) {
      this.logger.error(
        `[${requestId}] ${request.method} ${request.url} -> ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ErrorBody = {
      error: { code, message, ...(details ? { details } : {}), request_id: requestId },
    };
    response.status(status).json(body);
  }

  private normalise(exception: unknown): {
    status: number;
    code: ErrorCode;
    message: string;
    details?: ErrorDetail[];
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const details = this.resolveDetails(payload);
      return {
        status,
        code: this.resolveCode(status, payload),
        message: this.resolveMessage(exception, payload),
        // Omit `details` entirely when absent (exactOptionalPropertyTypes).
        ...(details ? { details } : {}),
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL,
      message: 'An unexpected error occurred.',
    };
  }

  private resolveCode(status: number, payload: string | object): ErrorCode {
    if (typeof payload === 'object' && payload !== null && 'code' in payload) {
      return (payload as { code: ErrorCode }).code;
    }
    return defaultCodeForStatus(status);
  }

  private resolveMessage(exception: HttpException, payload: string | object): string {
    if (typeof payload === 'string') return payload;
    if (typeof payload === 'object' && payload !== null && 'message' in payload) {
      const { message } = payload;
      if (typeof message === 'string') return message;
      if (Array.isArray(message) && message.length > 0) return String(message[0]);
    }
    return exception.message;
  }

  private resolveDetails(payload: string | object): ErrorDetail[] | undefined {
    if (typeof payload === 'object' && payload !== null && 'details' in payload) {
      const { details } = payload;
      if (Array.isArray(details)) return details as ErrorDetail[];
    }
    return undefined;
  }
}
