// Domain error type and constructors. The exception filter turns these into the shared error envelope.
export class WayfinderError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "WayfinderError";
  }
}

export const errors = {
  unauthenticated: (message = "Sign in to continue."): WayfinderError =>
    new WayfinderError(401, "UNAUTHENTICATED", message),
  invalidCredentials: (): WayfinderError =>
    new WayfinderError(401, "INVALID_CREDENTIALS", "The email or password is wrong."),
  forbidden: (message = "Your role does not allow this action."): WayfinderError =>
    new WayfinderError(403, "FORBIDDEN", message),
  notFound: (message = "The item was not found."): WayfinderError =>
    new WayfinderError(404, "NOT_FOUND", message),
  conflict: (code: string, message: string): WayfinderError => new WayfinderError(409, code, message),
  validation: (message: string): WayfinderError => new WayfinderError(422, "VALIDATION_FAILED", message),
  tooLarge: (message: string): WayfinderError => new WayfinderError(413, "PAYLOAD_TOO_LARGE", message),
  rateLimited: (retryAfterSeconds: number): WayfinderError =>
    new WayfinderError(429, "RATE_LIMITED", "Too many requests. Try again later.", retryAfterSeconds),
  providerUnavailable: (message = "The map service is unavailable. Try again later."): WayfinderError =>
    new WayfinderError(503, "PROVIDER_UNAVAILABLE", message),
  notImplemented: (message: string): WayfinderError => new WayfinderError(501, "NOT_IMPLEMENTED", message),
};
