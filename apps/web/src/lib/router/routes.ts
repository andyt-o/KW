// Route table for the hash router. Patterns, access levels, and page names come from docs/pages.md.
import type { RouteDefinition } from './match';

export const ROUTES: readonly RouteDefinition[] = [
  { name: 'landing', pattern: '/', access: 'public' },
  { name: 'signUp', pattern: '/sign-up', access: 'public' },
  { name: 'signIn', pattern: '/sign-in', access: 'public' },
  { name: 'terms', pattern: '/terms', access: 'public' },
  { name: 'privacy', pattern: '/privacy', access: 'public' },
  { name: 'invite', pattern: '/invite/:token', access: 'public' },
  { name: 'guestSignIn', pattern: '/maps/:mapId/guest', access: 'public' },
  { name: 'mapOverview', pattern: '/maps/:mapId', access: 'public' },
  { name: 'maps', pattern: '/maps', access: 'account' },
  { name: 'discover', pattern: '/discover', access: 'public' },
  { name: 'mapPlan', pattern: '/maps/:mapId/plan', access: 'map' },
  { name: 'mapChat', pattern: '/maps/:mapId/chat', access: 'map' },
  { name: 'mapView', pattern: '/maps/:mapId/map', access: 'map' },
  { name: 'mapRoutes', pattern: '/maps/:mapId/routes', access: 'map' },
  { name: 'mapPolls', pattern: '/maps/:mapId/polls', access: 'map' },
  { name: 'mapPoll', pattern: '/maps/:mapId/polls/:pollId', access: 'map' },
  { name: 'mapMembers', pattern: '/maps/:mapId/members', access: 'map' },
  { name: 'mapRoles', pattern: '/maps/:mapId/roles', access: 'map' },
  { name: 'mapSettings', pattern: '/maps/:mapId/settings', access: 'map' },
  { name: 'mapTrash', pattern: '/maps/:mapId/trash', access: 'map' },
  { name: 'mapAudit', pattern: '/maps/:mapId/audit', access: 'map' },
  { name: 'settings', pattern: '/settings', access: 'account' },
  { name: 'offers', pattern: '/settings/ownership-offers', access: 'account' },
  { name: 'billing', pattern: '/billing', access: 'account' },
  { name: 'billingCheckout', pattern: '/billing/checkout', access: 'account' },
  { name: 'billingReturn', pattern: '/billing/return', access: 'account' },
];

export const NOT_FOUND_ROUTE: RouteDefinition = { name: 'notFound', pattern: '/404', access: 'public' };
