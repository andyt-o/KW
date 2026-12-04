// Global guard that requires X-WayTogether-Client set to web, ios, or android on state-changing requests.
import { CanActivate, ExecutionContext, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { HttpRequest } from "./http";
import { errors } from "./errors";

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CLIENT_PLATFORMS = ["web", "ios", "android"] as const;
const CSRF_EXEMPT_KEY = "waytogether:csrf-exempt";

export const SkipCsrf = (): MethodDecorator => SetMetadata(CSRF_EXEMPT_KEY, true);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(CSRF_EXEMPT_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest<HttpRequest>();
    if (!STATE_CHANGING.has(request.method)) {
      return true;
    }
    const client = request.headers["x-waytogether-client"];
    if (typeof client !== "string" || !(CLIENT_PLATFORMS as readonly string[]).includes(client)) {
      throw errors.forbidden("The X-WayTogether-Client header must be web, ios, or android.");
    }
    return true;
  }
}
