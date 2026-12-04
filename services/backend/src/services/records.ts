// Database row shapes and the mappers that turn them into contract payloads for map, role, and member data.
import type { PermissionKey } from "../auth/access";
import { PERMISSION_KEYS } from "../auth/access";

export type Flag = boolean | number;

export function toBool(value: Flag | null | undefined): boolean {
  return value === true || value === 1;
}

export type Permissions = Record<PermissionKey, boolean>;

export const ALL_PERMISSIONS: Permissions = Object.fromEntries(
  PERMISSION_KEYS.map((key) => [key, true]),
) as Permissions;

export interface MapRow {
  id: string;
  name: string;
  owner_user_id: string;
  default_theme: string;
  storage_bytes_used: number;
  chat_window_days: number | null;
  chat_message_count: number | null;
  visibility: string;
  showcased_at: string | null;
  created_at: string;
  deleted_at: string | null;
}

export type DefaultRoleSlot = "owner" | "editor" | "proposer" | "viewer";

export interface RoleRow {
  id: string;
  map_id: string;
  name: string;
  default_slot: DefaultRoleSlot | null;
  can_view: Flag;
  can_propose: Flag;
  can_edit_plan: Flag;
  can_edit_stops: Flag;
  can_edit_routes: Flag;
  can_edit_media: Flag;
  can_chat: Flag;
  can_accept_proposals: Flag;
  can_moderate: Flag;
  can_remove_members: Flag;
  can_invite: Flag;
  can_view_audit_log: Flag;
}

export interface MemberRow {
  map_id: string;
  user_id: string;
  map_role_id: string;
  guest_name: string | null;
  guest_password_hash: string | null;
  joined_at: string;
  last_accessed_at: string | null;
  removed_at: string | null;
}

export type RoleFlagColumn = Exclude<keyof RoleRow, "id" | "map_id" | "name" | "default_slot">;

export const ROLE_FLAG_COLUMNS: Record<PermissionKey, RoleFlagColumn> = {
  canView: "can_view",
  canPropose: "can_propose",
  canEditPlan: "can_edit_plan",
  canEditStops: "can_edit_stops",
  canEditRoutes: "can_edit_routes",
  canEditMedia: "can_edit_media",
  canChat: "can_chat",
  canAcceptProposals: "can_accept_proposals",
  canModerate: "can_moderate",
  canRemoveMembers: "can_remove_members",
  canInvite: "can_invite",
  canViewAuditLog: "can_view_audit_log",
};

export const ROLE_COLUMNS: RoleFlagColumn[] = PERMISSION_KEYS.map((key) => ROLE_FLAG_COLUMNS[key]);

export function permissionsOf(role: RoleRow): Permissions {
  return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, toBool(role[ROLE_FLAG_COLUMNS[key]])])) as Permissions;
}

export function roleView(role: RoleRow): { id: string; mapId: string; name: string; permissions: Permissions } {
  return { id: role.id, mapId: role.map_id, name: role.name, permissions: permissionsOf(role) };
}

export function roleRef(role: RoleRow): { id: string; name: string } {
  return { id: role.id, name: role.name };
}

export function countsTowardGuestCap(permissions: Permissions): boolean {
  return (
    permissions.canPropose ||
    permissions.canEditPlan ||
    permissions.canEditStops ||
    permissions.canEditRoutes ||
    permissions.canEditMedia
  );
}

export function hasAnyFlagBeyondView(permissions: Permissions): boolean {
  return PERMISSION_KEYS.some((key) => key !== "canView" && permissions[key]);
}

export function isRequestableRole(permissions: Permissions): boolean {
  return hasAnyFlagBeyondView(permissions) && !permissions.canInvite && !permissions.canModerate && !permissions.canRemoveMembers;
}

export interface RoleSummary {
  id: string;
  name: string;
  permissions: Permissions;
}

/** Map payload for a caller. Storage figures are returned only to members, per requirements 24.22.12. */
export function mapView(
  map: MapRow,
  role: RoleSummary | null,
  quotaBytes: number,
  lastAccessedAt: string | null,
): Record<string, unknown> {
  const base = {
    id: map.id,
    name: map.name,
    ownerUserId: map.owner_user_id,
    visibility: map.visibility,
    showcased: map.showcased_at !== null,
    defaultTheme: map.default_theme,
    chatWindowDays: map.chat_window_days,
    chatMessageCount: map.chat_message_count,
    role: role ? { id: role.id, mapId: map.id, name: role.name, permissions: role.permissions } : null,
    lastAccessedAt,
    createdAt: map.created_at,
  };
  if (role === null) {
    return base;
  }
  return { ...base, storageBytesUsed: map.storage_bytes_used, storageQuotaBytes: quotaBytes };
}
