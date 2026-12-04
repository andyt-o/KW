// Global exception filter that maps every failure to the shared { error: { code, message } } envelope.
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from "@nestjs/common";
import type { HttpReply } from "./http";
import { WayTogetherError } from "./errors";

interface ErrorBody {
  error: { code: string; message: string };
}

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger("HTTP");

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<HttpReply>();
    const mapped = toWayTogetherError(exception);
    if (mapped.status >= 500) {
      this.logger.error(`${mapped.code}: ${describe(exception)}`);
    }
    if (mapped.retryAfterSeconds !== undefined) {
      void reply.header("Retry-After", String(mapped.retryAfterSeconds));
    }
    const body: ErrorBody = { error: { code: mapped.code, message: mapped.message } };
    void reply.status(mapped.status).send(body);
  }
}

function toWayTogetherError(exception: unknown): WayTogetherError {
  if (exception instanceof WayTogetherError) {
    return exception;
  }
  if (exception instanceof HttpException) {
    return fromStatus(exception.getStatus());
  }
  const statusCode = readStatusCode(exception);
  if (statusCode !== undefined && statusCode < 500) {
    return fromStatus(statusCode);
  }
  return new WayTogetherError(500, "INTERNAL_ERROR", "Something went wrong. Try again.");
}

function fromStatus(status: number): WayTogetherError {
  switch (status) {
    case 400:
    case 415:
      return new WayTogetherError(422, "VALIDATION_FAILED", "The request is not valid.");
    case 401:
      return new WayTogetherError(401, "UNAUTHENTICATED", "Sign in to continue.");
    case 403:
      return new WayTogetherError(403, "FORBIDDEN", "Your role does not allow this action.");
    case 404:
      return new WayTogetherError(404, "NOT_FOUND", "The item was not found.");
    case 413:
      return new WayTogetherError(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
    case 429:
      return new WayTogetherError(429, "RATE_LIMITED", "Too many requests. Try again later.");
    default:
      return new WayTogetherError(500, "INTERNAL_ERROR", "Something went wrong. Try again.");
  }
}

function readStatusCode(exception: unknown): number | undefined {
  if (typeof exception === "object" && exception !== null && "statusCode" in exception) {
    const value = exception.statusCode;
    return typeof value === "number" ? value : undefined;
  }
  return undefined;
}

function describe(exception: unknown): string {
  return exception instanceof Error ? exception.name : "unknown error";
}
