// Map section list and permission gating for MapSectionNav: which sections a member sees for a map. Used by MapSectionNav.svelte and its tests.
import type { MapModel, Me } from '../api/generated';
import type { MessageKey } from '../i18n/en';
import { canDo, type PermissionFlag } from '../maps/permissions';

export type MapSection =
  | 'overview'
  | 'plan'
  | 'map'
  | 'routes'
  | 'polls'
  | 'chat'
  | 'members'
  | 'roles'
  | 'trash'
  | 'audit'
  | 'settings';

export interface MapSectionDef {
  name: MapSection;
  label: MessageKey;
  path: string;
  flag: PermissionFlag;
}

export const MAP_SECTIONS: readonly MapSectionDef[] = [
  { name: 'overview', label: 'map.nav.overview', path: '', flag: 'canView' },
  { name: 'plan', label: 'map.nav.plan', path: '/plan', flag: 'canView' },
  { name: 'map', label: 'map.nav.map', path: '/map', flag: 'canView' },
  { name: 'routes', label: 'map.nav.routes', path: '/routes', flag: 'canView' },
  { name: 'polls', label: 'map.nav.polls', path: '/polls', flag: 'canView' },
  { name: 'chat', label: 'map.nav.chat', path: '/chat', flag: 'canChat' },
  { name: 'members', label: 'map.nav.members', path: '/members', flag: 'canView' },
  { name: 'roles', label: 'map.nav.roles', path: '/roles', flag: 'canView' },
  { name: 'trash', label: 'map.nav.trash', path: '/trash', flag: 'canView' },
  { name: 'audit', label: 'map.nav.audit', path: '/audit', flag: 'canViewAuditLog' },
  { name: 'settings', label: 'map.nav.settings', path: '/settings', flag: 'canView' },
];

export function visibleSections(map: MapModel | null, me: Me | null): readonly MapSectionDef[] {
  if (map === null) {
    return MAP_SECTIONS;
  }
  return MAP_SECTIONS.filter((section) => canDo(map, me, section.flag));
}
