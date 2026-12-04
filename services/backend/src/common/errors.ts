// Domain error type and constructors. The exception filter turns these into the shared error envelope.
export class WayTogetherError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "WayTogetherError";
  }
}

export const errors = {
  unauthenticated: (message = "Sign in to continue."): WayTogetherError =>
    new WayTogetherError(401, "UNAUTHENTICATED", message),
  invalidCredentials: (): WayTogetherError =>
    new WayTogetherError(401, "INVALID_CREDENTIALS", "The email or password is wrong."),
  forbidden: (message = "Your role does not allow this action."): WayTogetherError =>
    new WayTogetherError(403, "FORBIDDEN", message),
  notFound: (message = "The item was not found."): WayTogetherError =>
    new WayTogetherError(404, "NOT_FOUND", message),
  conflict: (code: string, message: string): WayTogetherError => new WayTogetherError(409, code, message),
  validation: (message: string): WayTogetherError => new WayTogetherError(422, "VALIDATION_FAILED", message),
  tooLarge: (message: string): WayTogetherError => new WayTogetherError(413, "PAYLOAD_TOO_LARGE", message),
  rateLimited: (retryAfterSeconds: number): WayTogetherError =>
    new WayTogetherError(429, "RATE_LIMITED", "Too many requests. Try again later.", retryAfterSeconds),
  providerUnavailable: (message = "The map service is unavailable. Try again later."): WayTogetherError =>
    new WayTogetherError(503, "PROVIDER_UNAVAILABLE", message),
  notImplemented: (message: string): WayTogetherError => new WayTogetherError(501, "NOT_IMPLEMENTED", message),
};
