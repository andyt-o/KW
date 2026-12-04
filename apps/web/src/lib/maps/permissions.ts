// Permission checks for map pages: owner-only actions and the 12 role flags (requirements 24.22). Used to show or hide controls and to group flags in the role editor.
import type { MessageKey } from '../i18n/en';
import type { MapModel, MapPermissions, Me } from '../api/generated';

export type PermissionFlag = keyof MapPermissions;

export interface PermissionFlagDef {
  key: PermissionFlag;
  label: MessageKey;
}

export const NO_PERMISSIONS: MapPermissions = {
  canView: false,
  canPropose: false,
  canEditPlan: false,
  canEditStops: false,
  canEditRoutes: false,
  canEditMedia: false,
  canChat: false,
  canAcceptProposals: false,
  canModerate: false,
  canRemoveMembers: false,
  canInvite: false,
  canViewAuditLog: false,
};

export function isOwner(map: MapModel, me: Me | null): boolean {
  return me !== null && map.ownerUserId === me.id;
}

export function permissionsFor(map: MapModel): MapPermissions {
  return map.role?.permissions ?? NO_PERMISSIONS;
}

export function canDo(map: MapModel, me: Me | null, flag: PermissionFlag): boolean {
  return isOwner(map, me) || permissionsFor(map)[flag];
}

export const PERMISSION_GROUPS: readonly { area: MessageKey; flags: readonly PermissionFlagDef[] }[] = [
  {
    area: 'roles.area.view',
    flags: [{ key: 'canView', label: 'permission.canView' }],
  },
  {
    area: 'roles.area.plan',
    flags: [
      { key: 'canPropose', label: 'permission.canPropose' },
      { key: 'canEditPlan', label: 'permission.canEditPlan' },
      { key: 'canAcceptProposals', label: 'permission.canAcceptProposals' },
    ],
  },
  {
    area: 'roles.area.stops',
    flags: [{ key: 'canEditStops', label: 'permission.canEditStops' }],
  },
  {
    area: 'roles.area.routes',
    flags: [{ key: 'canEditRoutes', label: 'permission.canEditRoutes' }],
  },
  {
    area: 'roles.area.media',
    flags: [{ key: 'canEditMedia', label: 'permission.canEditMedia' }],
  },
  {
    area: 'roles.area.chat',
    flags: [{ key: 'canChat', label: 'permission.canChat' }],
  },
  {
    area: 'roles.area.moderation',
    flags: [{ key: 'canModerate', label: 'permission.canModerate' }],
  },
  {
    area: 'roles.area.members',
    flags: [
      { key: 'canInvite', label: 'permission.canInvite' },
      { key: 'canRemoveMembers', label: 'permission.canRemoveMembers' },
    ],
  },
  {
    area: 'roles.area.audit',
    flags: [{ key: 'canViewAuditLog', label: 'permission.canViewAuditLog' }],
  },
];
