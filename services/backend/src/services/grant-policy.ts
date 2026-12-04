// Grant rules from requirements 24.24: guests never grant, moderators grant non-viewer roles, and the owner role is never granted.
import { errors, WayTogetherError } from "../common/errors";
import type { MapAccess } from "./map-access.service";
import { hasAnyFlagBeyondView, permissionsOf, type RoleRow } from "./records";

export type GuestRefusalCode = "GUEST_CANNOT_INVITE" | "GUEST_CANNOT_GRANT_PERMISSION";

export function assertNotGuest(isGuest: boolean, code: GuestRefusalCode, message: string): void {
  if (isGuest) {
    throw new WayTogetherError(403, code, message);
  }
}

export function assertBaseFlag(access: MapAccess, permission: "canInvite" | "canView"): void {
  if (access.permissions?.[permission] !== true) {
    throw errors.forbidden();
  }
}

export function assertModerator(access: MapAccess): void {
  if (access.permissions?.canModerate !== true) {
    throw new WayTogetherError(403, "PERMISSION_GRANT_REQUIRES_MODERATOR", "Only a member who can moderate may grant this.");
  }
}

export function isViewerRole(role: RoleRow): boolean {
  return !hasAnyFlagBeyondView(permissionsOf(role));
}

export function assertCanGrantRole(access: MapAccess, role: RoleRow): void {
  if (isViewerRole(role)) {
    return;
  }
  assertModerator(access);
  if (role.default_slot === "owner") {
    throw new WayTogetherError(403, "OWNER_ROLE_NOT_GRANTABLE", "The owner role cannot be granted.");
  }
}
