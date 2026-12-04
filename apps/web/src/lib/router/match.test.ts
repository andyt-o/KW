// Unit and property tests for hash route matching, return-path sanitizing, and access decisions.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ROUTES } from './routes';
import { decideAccess, findRoute, matchPath, parseHash, sanitizeReturnPath, signInHash } from './match';

describe('parseHash', () => {
  it('splits the path from the query and drops a trailing slash', () => {
    const parsed = parseHash('#/maps/abc/plan/?tab=stops');
    expect(parsed.path).toBe('/maps/abc/plan');
    expect(parsed.query.get('tab')).toBe('stops');
  });

  it('treats an empty hash as the landing path', () => {
    expect(parseHash('').path).toBe('/');
  });
});

describe('route matching', () => {
  it('extracts named parameters', () => {
    expect(matchPath('/maps/:mapId/plan', '/maps/m-1/plan')).toEqual({ mapId: 'm-1' });
  });

  it('returns null when the segment count differs', () => {
    expect(matchPath('/maps/:mapId', '/maps/m-1/plan')).toBeNull();
  });

  it('returns null for a literal segment mismatch', () => {
    expect(matchPath('/maps/:mapId/plan', '/maps/m-1/chat')).toBeNull();
  });

  it('decodes percent-encoded parameters', () => {
    expect(matchPath('/invite/:token', '/invite/a%20b')).toEqual({ token: 'a b' });
  });

  it('rejects malformed percent-encoding', () => {
    expect(matchPath('/invite/:token', '/invite/%E0%A4%A')).toBeNull();
  });

  it('returns the first matching route, with params', () => {
    const match = findRoute(ROUTES, '/maps/m-9/plan');
    expect(match?.route.name).toBe('mapPlan');
    expect(match?.params).toEqual({ mapId: 'm-9' });
  });

  it('returns null for an unknown path so the router shows not-found', () => {
    expect(findRoute(ROUTES, '/no/such/page')).toBeNull();
  });

  it('matches any encoded single segment back to its original text', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 24 }), (value) => {
        const params = matchPath('/invite/:token', `/invite/${encodeURIComponent(value)}`);
        return params !== null && params.token === value;
      }),
    );
  });
});

describe('decideAccess', () => {
  const signedOut = { loading: false, signedIn: false, guestMapId: null };

  it('renders public routes without a session', () => {
    expect(decideAccess('public', undefined, '/', signedOut)).toEqual({ kind: 'render' });
  });

  it('waits while the session is still loading', () => {
    expect(decideAccess('account', undefined, '/maps', { ...signedOut, loading: true })).toEqual({ kind: 'wait' });
  });

  it('redirects a signed-out visitor to sign-in with the return path', () => {
    expect(decideAccess('account', undefined, '/maps', signedOut)).toEqual({
      kind: 'redirect',
      hash: '#/sign-in?return=%2Fmaps',
    });
  });

  it('renders a map route for a guest of that map', () => {
    expect(decideAccess('map', 'm-1', '/maps/m-1/plan', { ...signedOut, guestMapId: 'm-1' })).toEqual({
      kind: 'render',
    });
  });

  it('redirects a guest of a different map', () => {
    expect(decideAccess('map', 'm-2', '/maps/m-2/plan', { ...signedOut, guestMapId: 'm-1' }).kind).toBe('redirect');
  });
});

describe('sanitizeReturnPath', () => {
  it('accepts an in-app path', () => {
    expect(sanitizeReturnPath('/maps/m-1/plan')).toBe('/maps/m-1/plan');
  });

  it('rejects protocol-relative, backslash, and control-character values', () => {
    expect(sanitizeReturnPath('//evil.example')).toBeNull();
    expect(sanitizeReturnPath('/\\evil.example')).toBeNull();
    expect(sanitizeReturnPath('/maps\u0007')).toBeNull();
  });

  it('rejects values that are not rooted in the app', () => {
    expect(sanitizeReturnPath('https://evil.example')).toBeNull();
    expect(sanitizeReturnPath(null)).toBeNull();
  });

  it('rejects a return to sign-in to avoid a loop', () => {
    expect(sanitizeReturnPath('/sign-in')).toBeNull();
    expect(sanitizeReturnPath('/sign-in?return=%2Fmaps')).toBeNull();
  });

  it('rejects values longer than 512 characters', () => {
    expect(sanitizeReturnPath(`/${'a'.repeat(512)}`)).toBeNull();
  });

  it('round-trips through signInHash', () => {
    const hash = signInHash('/maps/m-1/plan');
    const query = parseHash(hash).query.get('return');
    expect(sanitizeReturnPath(query)).toBe('/maps/m-1/plan');
  });
});
