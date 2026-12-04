// Tests for the typed API client: request headers, body encoding, error parsing, and Retry-After handling. Uses a stubbed fetch.
import { describe, expect, it } from 'vitest';
import { createApiClient, parseRetryAfter, WayTogetherError } from './client';

interface Captured {
  url: string;
  init: RequestInit;
}

function stubFetch(respond: () => Response | Promise<Response>): { fetch: (url: string, init: RequestInit) => Promise<Response>; calls: Captured[] } {
  const calls: Captured[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return respond();
    },
  };
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

describe('createApiClient request shape', () => {
  it('sends the web client header and include credentials on a mutation', async () => {
    const stub = stubFetch(() => jsonResponse(200, { id: 'x' }));
    const client = createApiClient({ baseUrl: '/v1/', fetch: stub.fetch });
    await client.call('createSession', { body: { email: 'a@example.com', password: 'pw' } });

    const [call] = stub.calls;
    expect(call.url).toBe('/v1/sessions');
    expect(call.init.method).toBe('POST');
    expect(call.init.credentials).toBe('include');
    const headers = new Headers(call.init.headers);
    expect(headers.get('X-WayTogether-Client')).toBe('web');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(call.init.body).toBe('{"email":"a@example.com","password":"pw"}');
  });

  it('does not send the client header on a read', async () => {
    const stub = stubFetch(() => jsonResponse(200, { id: 'me' }));
    const client = createApiClient({ baseUrl: '/v1', fetch: stub.fetch });
    await client.call('getMe');
    expect(new Headers(stub.calls[0].init.headers).has('X-WayTogether-Client')).toBe(false);
  });

  it('encodes path parameters and writes query parameters', async () => {
    const stub = stubFetch(() => jsonResponse(200, { items: [], nextCursor: null }));
    const client = createApiClient({ baseUrl: '/v1', fetch: stub.fetch });
    await client.call('listMaps', { query: { view: 'recent', limit: 5, cursor: undefined } });
    expect(stub.calls[0].url).toBe('/v1/maps?view=recent&limit=5');

    const stopStub = stubFetch(() => jsonResponse(200, {}));
    const stopClient = createApiClient({ baseUrl: '/v1', fetch: stopStub.fetch });
    await stopClient.call('createStop', { params: { mapId: 'a/b' }, body: { label: 'x' } as never });
    expect(stopStub.calls[0].url).toBe('/v1/maps/a%2Fb/stops');
  });
});

describe('createApiClient errors', () => {
  it('parses the contract error envelope', async () => {
    const stub = stubFetch(() => jsonResponse(403, { error: { code: 'FORBIDDEN', message: 'No.' } }));
    const client = createApiClient({ baseUrl: '/v1', fetch: stub.fetch });
    const error = await client.call('getMe').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(WayTogetherError);
    expect(error).toMatchObject({ code: 'FORBIDDEN', message: 'No.', status: 403, retryAfter: null });
  });

  it('reads Retry-After seconds on a 429 without a body', async () => {
    const stub = stubFetch(() => new Response('', { status: 429, headers: { 'Retry-After': '30' } }));
    const client = createApiClient({ baseUrl: '/v1', fetch: stub.fetch });
    const error = await client.call('getMe').catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'RATE_LIMITED', status: 429, retryAfter: 30 });
  });

  it('maps a network failure to NETWORK_ERROR with status 0', async () => {
    const client = createApiClient({
      baseUrl: '/v1',
      fetch: () => Promise.reject(new TypeError('offline')),
    });
    const error = await client.call('getMe').catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });
});

describe('parseRetryAfter', () => {
  const now = Date.parse('2025-01-01T00:00:00Z');

  it('reads delay seconds', () => {
    expect(parseRetryAfter('120', now)).toBe(120);
  });

  it('reads an HTTP date relative to now', () => {
    expect(parseRetryAfter('Wed, 01 Jan 2025 00:01:00 GMT', now)).toBe(60);
  });

  it('returns null for a missing or unreadable header', () => {
    expect(parseRetryAfter(null, now)).toBeNull();
    expect(parseRetryAfter('soon', now)).toBeNull();
  });
});
