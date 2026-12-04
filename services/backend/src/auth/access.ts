// Route access metadata, the resolved caller type, and the @CurrentCaller decorator shared by the guard and controllers.
import type { ExecutionContext } from "@nestjs/common";
import { createParamDecorator, SetMetadata } from "@nestjs/common";
import { errors } from "../common/errors";
import type { HttpRequest } from "../common/http";

export const PERMISSION_KEYS = [
  "canView",
  "canPropose",
  "canEditPlan",
  "canEditStops",
  "canEditRoutes",
  "canEditMedia",
  "canChat",
  "canAcceptProposals",
  "canModerate",
  "canRemoveMembers",
  "canInvite",
  "canViewAuditLog",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export type AccessLevel = "public" | "any" | "account" | "map";

export interface AccessRule {
  level: AccessLevel;
  permission?: PermissionKey;
  publicRead?: boolean;
}

export const ACCESS_KEY = "waytogether:access";

export const Access = (rule: AccessRule): MethodDecorator & ClassDecorator => SetMetadata(ACCESS_KEY, rule);

export interface Caller {
  userId: string | null;
  source: "session" | "map" | "none";
  boundMapId: string | null;
}

export const ANONYMOUS_CALLER: Caller = { userId: null, source: "none", boundMapId: null };

export function requireUser(caller: Caller): string {
  if (caller.userId === null) {
    throw errors.unauthenticated();
  }
  return caller.userId;
}

export const CurrentCaller = createParamDecorator((_data: unknown, context: ExecutionContext): Caller => {
  const request = context.switchToHttp().getRequest<HttpRequest>();
  return request.caller ?? ANONYMOUS_CALLER;
});
