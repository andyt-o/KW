// Global guard that resolves the caller and enforces the @Access rule of each route, including map membership.
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { HttpRequest } from "../common/http";
import { errors } from "../common/errors";
import { MapAccessService } from "../services/map-access.service";
import { ACCESS_KEY, AccessRule } from "./access";
import { CallerService } from "./caller.service";

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly callers: CallerService,
    private readonly mapAccess: MapAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<HttpRequest>();
    request.caller = await this.callers.resolve(request);
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule || rule.level === "public") {
      return true;
    }
    const caller = request.caller;
    if (rule.level === "account" && caller.source !== "session") {
      throw errors.unauthenticated();
    }
    if (rule.level === "any" && caller.source === "none") {
      throw errors.unauthenticated();
    }
    const params = request.params;
    const mapId = params.mapId;
    if (mapId !== undefined && (rule.level === "map" || rule.level === "account")) {
      await this.mapAccess.authorize(caller, mapId, rule.permission ?? "canView", rule.publicRead === true);
    }
    return true;
  }
}
