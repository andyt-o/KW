// Pure hash-route matching, path sanitizing, and access decisions. Used by the router store and its tests.
export type RouteAccess = 'public' | 'account' | 'map';

export interface RouteDefinition {
  name: string;
  pattern: string;
  access: RouteAccess;
}

export interface RouteMatch {
  route: RouteDefinition;
  params: Record<string, string>;
}

export interface ParsedHash {
  path: string;
  query: URLSearchParams;
}

export const SIGN_IN_PATH = '/sign-in';
const MAX_RETURN_LENGTH = 512;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

export function parseHash(hash: string): ParsedHash {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryStart = raw.indexOf('?');
  const rawPath = queryStart === -1 ? raw : raw.slice(0, queryStart);
  const query = new URLSearchParams(queryStart === -1 ? '' : raw.slice(queryStart + 1));
  return { path: normalizePath(rawPath), query };
}

export function normalizePath(path: string): string {
  const withSlash = path.startsWith('/') ? path : `/${path}`;
  const trimmed = withSlash.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

function splitSegments(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '');
}

export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternSegments = splitSegments(pattern);
  const pathSegments = splitSegments(normalizePath(path));
  if (patternSegments.length !== pathSegments.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (let index = 0; index < patternSegments.length; index += 1) {
    const expected = patternSegments[index];
    const actual = pathSegments[index];
    if (expected.startsWith(':')) {
      const decoded = decodeSegment(actual);
      if (decoded === null || decoded === '') {
        return null;
      }
      params[expected.slice(1)] = decoded;
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export function findRoute(routes: readonly RouteDefinition[], path: string): RouteMatch | null {
  for (const route of routes) {
    const params = matchPath(route.pattern, path);
    if (params) {
      return { route, params };
    }
  }
  return null;
}

export function sanitizeReturnPath(value: string | null): string | null {
  if (value === null || value.length > MAX_RETURN_LENGTH) {
    return null;
  }
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || CONTROL_CHARACTER.test(value)) {
    return null;
  }
  const path = normalizePath(value.split('?')[0]);
  if (path === SIGN_IN_PATH) {
    return null;
  }
  return value;
}

export function signInHash(returnPath: string): string {
  return `#${SIGN_IN_PATH}?return=${encodeURIComponent(returnPath)}`;
}

export interface AccessContext {
  loading: boolean;
  signedIn: boolean;
  guestMapId: string | null;
}

export type AccessDecision = { kind: 'render' } | { kind: 'wait' } | { kind: 'redirect'; hash: string };

export function decideAccess(
  access: RouteAccess,
  mapId: string | undefined,
  currentPath: string,
  context: AccessContext,
): AccessDecision {
  if (access === 'public') {
    return { kind: 'render' };
  }
  if (access === 'map' && mapId !== undefined && context.guestMapId === mapId) {
    return { kind: 'render' };
  }
  if (context.loading) {
    return { kind: 'wait' };
  }
  if (context.signedIn) {
    return { kind: 'render' };
  }
  return { kind: 'redirect', hash: signInHash(currentPath) };
}
