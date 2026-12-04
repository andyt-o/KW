// Typed fetch client for the WayTogether API, keyed by contract operationId. Used by every page and session module.
import { OPERATIONS, type ErrorEnvelope, type OperationName, type OperationTypes } from './generated';

export class WayTogetherError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfter: number | null;

  constructor(code: string, message: string, status: number, retryAfter: number | null) {
    super(message);
    this.name = 'WayTogetherError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

type InputOf<K extends OperationName> = OperationTypes[K]['input'];

export type OperationArgs<K extends OperationName> =
  Partial<InputOf<K>> extends InputOf<K> ? [input?: InputOf<K>] : [input: InputOf<K>];

export type OperationOutput<K extends OperationName> = OperationTypes[K]['output'];

export interface ApiClient {
  call<K extends OperationName>(operation: K, ...args: OperationArgs<K>): Promise<OperationOutput<K>>;
}

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
}

type QueryValue = string | number | boolean | null | undefined;

interface RequestParts {
  params?: Record<string, string>;
  query?: Record<string, QueryValue>;
  body?: unknown;
}

const FALLBACK_CODES: Record<number, string> = {
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
  503: 'PROVIDER_UNAVAILABLE',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readErrorEnvelope(value: unknown): ErrorEnvelope['error'] | null {
  if (!isRecord(value) || !isRecord(value.error)) {
    return null;
  }
  const { code, message } = value.error;
  return typeof code === 'string' && typeof message === 'string' ? { code, message } : null;
}

export function parseRetryAfter(header: string | null, now: number = Date.now()): number | null {
  if (header === null || header.trim() === '') {
    return null;
  }
  const seconds = Number(header);
  if (Number.isInteger(seconds) && seconds >= 0) {
    return seconds;
  }
  const at = Date.parse(header);
  if (Number.isNaN(at)) {
    return null;
  }
  return Math.max(0, Math.ceil((at - now) / 1000));
}

function buildUrl(baseUrl: string, template: string, parts: RequestParts | undefined): string {
  const path = template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = parts?.params?.[name];
    if (value === undefined) {
      throw new Error(`Missing path parameter ${name} for ${template}`);
    }
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(parts?.query ?? {})) {
    if (value !== undefined && value !== null) {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return `${baseUrl}${path}${query ? `?${query}` : ''}`;
}

function toFormData(body: unknown): FormData {
  if (!isRecord(body) || !(body.file instanceof Blob)) {
    throw new WayTogetherError('VALIDATION_FAILED', 'The upload needs a file.', 0, null);
  }
  const form = new FormData();
  form.append('file', body.file);
  return form;
}

async function toError(response: Response): Promise<WayTogetherError> {
  const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
  const payload: unknown = await response.json().catch(() => undefined);
  const envelope = readErrorEnvelope(payload);
  if (envelope) {
    return new WayTogetherError(envelope.code, envelope.message, response.status, retryAfter);
  }
  const code = FALLBACK_CODES[response.status] ?? 'HTTP_ERROR';
  return new WayTogetherError(code, response.statusText || 'Request failed', response.status, retryAfter);
}

function asOutput<K extends OperationName>(value: unknown): OperationOutput<K> {
  return value as OperationOutput<K>;
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const send = options.fetch ?? ((input: string, init: RequestInit) => globalThis.fetch(input, init));

  async function call<K extends OperationName>(
    operation: K,
    ...args: OperationArgs<K>
  ): Promise<OperationOutput<K>> {
    const parts = args[0] as RequestParts | undefined;
    const meta = OPERATIONS[operation];
    const headers = new Headers();
    headers.set('Accept', meta.output === 'blob' ? 'image/*' : 'application/json');
    if (meta.method !== 'GET') {
      headers.set('X-WayTogether-Client', 'web');
    }

    let body: BodyInit | undefined;
    if (meta.body === 'json' && parts?.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(parts.body);
    } else if (meta.body === 'multipart') {
      body = toFormData(parts?.body);
    }

    const url = buildUrl(baseUrl, meta.path, parts);
    let response: Response;
    try {
      response = await send(url, { method: meta.method, headers, body, credentials: 'include' });
    } catch {
      throw new WayTogetherError('NETWORK_ERROR', 'The request could not reach the server.', 0, null);
    }
    if (!response.ok) {
      throw await toError(response);
    }
    if (meta.output === 'none' || response.status === 204) {
      return asOutput<K>(undefined);
    }
    if (meta.output === 'blob') {
      return asOutput<K>(await response.blob());
    }
    return asOutput<K>(await response.json());
  }

  return { call };
}

export const api: ApiClient = createApiClient({ baseUrl: import.meta.env.VITE_API_BASE ?? '/v1' });
