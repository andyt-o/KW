// Test harness that boots AppModule on in-memory SQLite with stubbed providers and Fastify inject; used only by *.spec.ts files.
import { Test } from "@nestjs/testing";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppModule } from "../app.module";
import { configureApp } from "../app.setup";
import type { AppConfig } from "../config/config";
import { parseConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import type { Database } from "../db/database";
import { DATABASE } from "../db/database";
import { SqliteDatabase } from "../db/sqlite.database";
import type { Geocoder, GeocodeQuery, GeocodeResult, RouteProfile, RouteResult, Router } from "../providers/base";
import { GEOCODER, ROUTER } from "../providers/base";
import { AI_SERVICE, type AiService } from "../providers/ai-service";
import { UPLOAD_SETTINGS, type UploadSettings } from "../uploads/upload-settings";

export const TERMS_VERSION = "2025-01";
export const PASSWORD = "correct-horse-battery";

export interface Harness {
  app: NestFastifyApplication;
  db: Database;
  config: AppConfig;
  uploadDir: string;
  close(): Promise<void>;
}

export interface HarnessOptions {
  uploadMaxBytes?: number;
  aiService?: AiService;
  env?: Record<string, string>;
}

export type Json = Record<string, unknown>;

export interface Reply {
  status: number;
  body: Json;
  cookies: Record<string, string>;
  retryAfter: string | undefined;
}

interface CallOptions {
  body?: unknown;
  cookies?: Record<string, string>;
}

export interface RawCallOptions {
  body: Buffer;
  contentType: string;
  cookies?: Record<string, string>;
}

const TEST_ENV: Record<string, string> = {
  NODE_ENV: "test",
  APP_SECRET: "test-secret-with-more-than-32-characters",
  TERMS_VERSION,
  RATE_LIMIT_DEFAULT_PER_MINUTE: "10000",
  RATE_LIMIT_AUTH_PER_MINUTE: "10000",
  RATE_LIMIT_GEOCODE_PER_MINUTE: "10000",
  RATE_LIMIT_LLM_PER_MINUTE: "10000",
  AI_SERVICE_SECRET: "test-ai-service-secret",
};

class FakeGeocoder implements Geocoder {
  search(query: GeocodeQuery): Promise<GeocodeResult[]> {
    return Promise.resolve([
      {
        providerPlaceId: `fake:${query.q}`,
        name: query.q,
        formatted: `${query.q}, Testville`,
        countryCode: "XX",
        latitude: 10.5,
        longitude: 106.5,
      },
    ]);
  }
}

class UnusedAiService implements AiService {
  readonly configured = false;

  runMapAssist(): Promise<never> {
    return Promise.reject(new Error("AI service was not stubbed for this test."));
  }

  runDiscoverAssist(): Promise<never> {
    return Promise.reject(new Error("AI service was not stubbed for this test."));
  }
}

class FakeRouter implements Router {
  readonly provider = "fake";

  route(profile: RouteProfile): Promise<RouteResult> {
    return Promise.resolve({
      durationSeconds: profile === "walk" ? 600 : 120,
      distanceMeters: 800,
      geometry: {
        type: "LineString",
        coordinates: [
          [106.5, 10.5],
          [106.6, 10.6],
        ],
      },
    });
  }
}

export async function createHarness(harnessOptions: HarnessOptions = {}): Promise<Harness> {
  const env = { ...TEST_ENV, ...harnessOptions.env };
  const config = parseConfig((key) => env[key]);
  const db = SqliteDatabase.open(":memory:");
  const uploadDir = mkdtempSync(join(tmpdir(), "waytogether-uploads-"));
  const uploadSettings: UploadSettings = { dir: uploadDir, maxBytes: harnessOptions.uploadMaxBytes ?? 5 * 1024 * 1024 };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(UPLOAD_SETTINGS)
    .useValue(uploadSettings)
    .overrideProvider(GEOCODER)
    .useValue(new FakeGeocoder())
    .overrideProvider(ROUTER)
    .useValue(new FakeRouter())
    .overrideProvider(AI_SERVICE)
    .useValue(harnessOptions.aiService ?? new UnusedAiService())
    .compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  await configureApp(app, config);
  await app.init();
  return {
    app,
    db,
    config,
    uploadDir,
    close: async () => {
      await app.close();
      await db.close();
      rmSync(uploadDir, { recursive: true, force: true });
    },
  };
}

export async function call(harness: Harness, method: string, url: string, options: CallOptions = {}): Promise<Reply> {
  const headers: Record<string, string> = { "x-waytogether-client": "web" };
  if (options.cookies) {
    headers.cookie = Object.entries(options.cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
  const instance = harness.app.getHttpAdapter().getInstance();
  const res = await instance.inject({ method: method as "GET", url: `/v1${url}`, headers, payload: options.body as object | undefined });
  const raw = res.body;
  return {
    status: res.statusCode,
    body: raw.length > 0 ? (JSON.parse(raw) as Json) : {},
    cookies: parseSetCookie(res.headers["set-cookie"]),
    retryAfter: res.headers["retry-after"]?.toString(),
  };
}

export async function callRaw(harness: Harness, method: string, url: string, options: RawCallOptions): Promise<Reply> {
  const headers: Record<string, string> = { "x-waytogether-client": "web", "content-type": options.contentType };
  if (options.cookies) {
    headers.cookie = Object.entries(options.cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
  const instance = harness.app.getHttpAdapter().getInstance();
  const res = await instance.inject({ method: method as "POST", url: `/v1${url}`, headers, payload: options.body });
  const raw = res.body;
  return {
    status: res.statusCode,
    body: raw.length > 0 && res.headers["content-type"]?.toString().includes("json") ? (JSON.parse(raw) as Json) : {},
    cookies: parseSetCookie(res.headers["set-cookie"]),
    retryAfter: res.headers["retry-after"]?.toString(),
  };
}

function parseSetCookie(header: string | string[] | number | undefined): Record<string, string> {
  const values = Array.isArray(header) ? header : typeof header === "string" ? [header] : [];
  const cookies: Record<string, string> = {};
  for (const value of values) {
    const pair = value.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq > 0) {
      cookies[pair.slice(0, eq)] = pair.slice(eq + 1);
    }
  }
  return cookies;
}

export interface Session {
  cookies: Record<string, string>;
  userId: string;
}

export async function signUp(harness: Harness, email: string, username: string): Promise<void> {
  const reply = await call(harness, "POST", "/accounts", {
    body: { email, password: PASSWORD, username, acceptedTermsVersion: TERMS_VERSION },
  });
  if (reply.status !== 201) {
    throw new Error(`sign-up failed with ${String(reply.status)}`);
  }
}

export async function signIn(harness: Harness, email: string): Promise<Session> {
  const reply = await call(harness, "POST", "/sessions", { body: { email, password: PASSWORD } });
  const cookies = { waytogether_session: reply.cookies.waytogether_session };
  const me = await call(harness, "GET", "/me", { cookies });
  return { cookies, userId: me.body.id as string };
}

export async function createUser(harness: Harness, email: string, username: string): Promise<Session> {
  await signUp(harness, email, username);
  return signIn(harness, email);
}
