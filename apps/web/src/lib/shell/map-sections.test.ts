// Tests for visibleSections: every section shows without a map, owners see all sections, and members see only what their flags allow.
import { describe, expect, it } from 'vitest';
import type { MapModel, MapPermissions, Me } from '../api/generated';
import { NO_PERMISSIONS } from '../maps/permissions';
import { MAP_SECTIONS, visibleSections } from './map-sections';

function map(overrides: Partial<MapPermissions>, ownerUserId = 'owner'): MapModel {
  return {
    id: 'map-1',
    name: 'Trip',
    ownerUserId,
    visibility: 'private',
    showcased: false,
    defaultTheme: 'notebook',
    chatWindowDays: null,
    chatMessageCount: null,
    role: { id: 'r', mapId: 'map-1', name: 'Viewer', permissions: { ...NO_PERMISSIONS, canView: true, ...overrides } },
    lastAccessedAt: null,
    createdAt: '2030-01-01T00:00:00Z',
  };
}

const member: Me = {
  id: 'member',
  label: 'Member',
  profileVisibility: 'private',
  isGuest: false,
  email: null,
  planTier: 'free',
  createdAt: '2030-01-01T00:00:00Z',
};

const owner: Me = { ...member, id: 'owner', label: 'Owner' };

function names(list: readonly { name: string }[]): string[] {
  return list.map((section) => section.name);
}

describe('visibleSections', () => {
  it('shows every section when no map is loaded yet', () => {
    expect(visibleSections(null, null)).toBe(MAP_SECTIONS);
  });

  it('shows every section to the owner', () => {
    expect(names(visibleSections(map({}, 'owner'), owner))).toHaveLength(MAP_SECTIONS.length);
  });

  it('hides chat for a viewer without canChat and audit without canViewAuditLog', () => {
    const shown = names(visibleSections(map({ canChat: false, canViewAuditLog: false }), member));
    expect(shown).not.toContain('chat');
    expect(shown).not.toContain('audit');
    expect(shown).toContain('overview');
    expect(shown).toContain('settings');
  });

  it('shows chat and audit when the flags are granted', () => {
    const shown = names(visibleSections(map({ canChat: true, canViewAuditLog: true }), member));
    expect(shown).toContain('chat');
    expect(shown).toContain('audit');
  });
});
