import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client';

/**
 * Every error leaves the API in one shape: RFC 9457 problem details
 * (`application/problem+json`). Known database errors become 404/409 instead
 * of 500, unexpected errors are logged with the request id and never leak
 * internals to the client.
 */
interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  requestId?: string;
  errors?: string[];
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const problem = this.toProblem(exception, req);
    if (problem.status >= 500) {
      this.logger.error(
        {
          requestId: problem.requestId,
          path: req.path,
          err: exception instanceof Error ? exception.stack : String(exception),
        },
        'Unhandled error',
      );
    }
    res.status(problem.status).type('application/problem+json').json(problem);
  }

  private toProblem(exception: unknown, req: Request): Problem {
    const base = { instance: req.originalUrl, requestId: req.header('x-request-id') };

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message = typeof body === 'string' ? body : (body as { message?: unknown }).message;
      const errors = Array.isArray(message) ? message.map(String) : undefined;
      return {
        ...base,
        type: `https://httpstatuses.io/${status}`,
        title: HttpStatus[status]?.replaceAll('_', ' ').toLowerCase() ?? 'error',
        status,
        detail: errors
          ? 'The request is not valid.'
          : typeof message === 'string'
            ? message
            : exception.message,
        ...(errors ? { errors } : {}),
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          ...base,
          type: 'https://httpstatuses.io/409',
          title: 'conflict',
          status: 409,
          detail: 'A record with these values already exists.',
        };
      }
      if (exception.code === 'P2025') {
        return {
          ...base,
          type: 'https://httpstatuses.io/404',
          title: 'not found',
          status: 404,
          detail: 'The record does not exist.',
        };
      }
    }

    return {
      ...base,
      type: 'about:blank',
      title: 'internal server error',
      status: 500,
      detail: 'Something went wrong. Quote the request id if you report it.',
    };
  }
}
