// Parses backend settings from environment values read through @nestjs/config.
import { randomBytes } from "node:crypto";

export interface MapStyleOption {
  id: string;
  name: string;
  styleUrl: string;
}

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  isProduction: boolean;
  secureCookies: boolean;
  port: number;
  databaseUrl: string | null;
  sqlitePath: string;
  appSecret: string;
  webOrigin: string;
  webBaseUrl: string;
  collabPublicUrl: string;
  sessionTtlDays: number;
  geocoderBaseUrl: string;
  routerBaseUrl: string;
  nominatimUserAgent: string;
  mapStyles: MapStyleOption[];
  termsVersion: string;
  termsUrl: string;
  termsPublishedAt: string;
  defaultQuotaBytes: number;
  proposalMaxBytes: number;
  rateLimitDefaultPerMinute: number;
  rateLimitAuthPerMinute: number;
  rateLimitGeocodePerMinute: number;
  rateLimitLlmPerMinute: number;
  aiServiceUrl: string;
  aiServiceSecret: string | null;
  aiServiceTimeoutMs: number;
  stripeMode: "test" | "live";
  stripePublishableKey: string | null;
  stripeSecretKey: string | null;
  stripeWebhookSecret: string | null;
  stripePaidMonthlyPriceId: string | null;
  stripeAutomaticTaxEnabled: boolean;
}

type ReadSetting = (key: string) => string | undefined;

const TEST_RATE_LIMIT = 100000;

const DEFAULT_MAP_STYLES: MapStyleOption[] = [
  { id: "liberty", name: "Liberty", styleUrl: "https://tiles.openfreemap.org/styles/liberty" },
  { id: "demo", name: "MapLibre demo", styleUrl: "https://demotiles.maplibre.org/style.json" },
];

export function parseConfig(read: ReadSetting): AppConfig {
  const nodeEnv = readEnum(read, "NODE_ENV", ["development", "test", "production"] as const, "development");
  const isProduction = nodeEnv === "production";
  const isTest = nodeEnv === "test";
  const appSecret = nonEmpty(read("APP_SECRET")) ?? fallbackSecret(isProduction);
  if (isProduction && appSecret.length < 32) {
    throw new Error("APP_SECRET must be at least 32 characters in production.");
  }
  const stripeMode = readEnum(read, "STRIPE_MODE", ["test", "live"] as const, isProduction ? "live" : "test");
  const stripeSecretKey = nonEmpty(read("STRIPE_SECRET_KEY"));
  validateStripeKey(stripeSecretKey, stripeMode);
  const aiServiceUrl = read("AI_SERVICE_URL") ?? "http://127.0.0.1:8000";
  const aiServiceSecret = nonEmpty(read("AI_SERVICE_SECRET"));
  validateAiService(aiServiceUrl, aiServiceSecret, isProduction);
  return {
    nodeEnv,
    isProduction,
    secureCookies: isProduction,
    port: readInt(read, "PORT", 3000, 1, 65535),
    databaseUrl: nonEmpty(read("DATABASE_URL")),
    sqlitePath: nonEmpty(read("SQLITE_PATH")) ?? ".data/dev.sqlite",
    appSecret,
    webOrigin: read("WEB_ORIGIN") ?? "http://localhost:5173",
    webBaseUrl: read("WEB_BASE_URL") ?? "http://localhost:5173",
    collabPublicUrl: read("COLLAB_PUBLIC_URL") ?? "ws://localhost:3000/collab",
    sessionTtlDays: readInt(read, "SESSION_TTL_DAYS", 30, 1, 365),
    geocoderBaseUrl: read("GEOCODER_BASE_URL") ?? "https://nominatim.openstreetmap.org",
    routerBaseUrl: read("ROUTER_BASE_URL") ?? "https://router.project-osrm.org",
    nominatimUserAgent: read("NOMINATIM_USER_AGENT") ?? "WayTogether/0.1 (development)",
    mapStyles: parseMapStyles(read("MAP_STYLES")),
    termsVersion: read("TERMS_VERSION") ?? "2025-01",
    termsUrl: read("TERMS_URL") ?? "https://waytogether.example/terms",
    termsPublishedAt: read("TERMS_PUBLISHED_AT") ?? "2025-01-01T00:00:00.000Z",
    defaultQuotaBytes: readInt(read, "DEFAULT_QUOTA_BYTES", 52428800, 1, Number.MAX_SAFE_INTEGER),
    proposalMaxBytes: readInt(read, "PROPOSAL_MAX_BYTES", 524288, 1, 10485760),
    rateLimitDefaultPerMinute: readInt(read, "RATE_LIMIT_DEFAULT_PER_MINUTE", isTest ? TEST_RATE_LIMIT : 300, 1, 100000),
    rateLimitAuthPerMinute: readInt(read, "RATE_LIMIT_AUTH_PER_MINUTE", isTest ? TEST_RATE_LIMIT : 10, 1, 100000),
    rateLimitGeocodePerMinute: readInt(read, "RATE_LIMIT_GEOCODE_PER_MINUTE", isTest ? TEST_RATE_LIMIT : 30, 1, 100000),
    rateLimitLlmPerMinute: readInt(read, "RATE_LIMIT_LLM_PER_MINUTE", isTest ? TEST_RATE_LIMIT : 10, 1, 100000),
    aiServiceUrl,
    aiServiceSecret,
    aiServiceTimeoutMs: readInt(read, "AI_SERVICE_TIMEOUT_MS", 75000, 1000, 300000),
    stripeMode,
    stripePublishableKey: nonEmpty(read("STRIPE_PUBLISHABLE_KEY")),
    stripeSecretKey,
    stripeWebhookSecret: nonEmpty(read("STRIPE_WEBHOOK_SECRET")),
    stripePaidMonthlyPriceId: nonEmpty(read("STRIPE_PAID_MONTHLY_PRICE_ID")),
    stripeAutomaticTaxEnabled: readBoolean(read, "STRIPE_AUTOMATIC_TAX_ENABLED", false),
  };
}

function validateStripeKey(key: string | null, mode: "test" | "live"): void {
  if (key === null) {
    return;
  }
  const isTestKey = /^(sk|rk|rkcs)_test_/.test(key);
  const isLiveKey = /^(sk|rk)_live_/.test(key);
  if ((mode === "test" && !isTestKey) || (mode === "live" && !isLiveKey)) {
    throw new Error(`STRIPE_SECRET_KEY does not match STRIPE_MODE=${mode}.`);
  }
}

function validateAiService(url: string, secret: string | null, isProduction: boolean): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("AI_SERVICE_URL must be an absolute URL.");
  }
  if (isProduction && parsed.protocol !== "https:") {
    throw new Error("AI_SERVICE_URL must use https in production.");
  }
  if (isProduction && secret !== null && secret.length < 32) {
    throw new Error("AI_SERVICE_SECRET must be at least 32 characters in production.");
  }
}

function fallbackSecret(isProduction: boolean): string {
  if (isProduction) {
    throw new Error("APP_SECRET is required in production.");
  }
  return randomBytes(32).toString("base64url");
}

function nonEmpty(value: string | undefined): string | null {
  return value && value.trim().length > 0 ? value.trim() : null;
}

function readInt(read: ReadSetting, key: string, fallback: number, min: number, max: number): number {
  const raw = read(key);
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${key} must be an integer from ${String(min)} to ${String(max)}.`);
  }
  return value;
}

function readBoolean(read: ReadSetting, key: string, fallback: boolean): boolean {
  const raw = read(key);
  if (raw === undefined || raw === "") {
    return fallback;
  }
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  throw new Error(`${key} must be true or false.`);
}

function readEnum<T extends string>(read: ReadSetting, key: string, allowed: readonly T[], fallback: T): T {
  const raw = read(key);
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const match = allowed.find((item) => item === raw);
  if (!match) {
    throw new Error(`${key} must be one of ${allowed.join(", ")}.`);
  }
  return match;
}

function parseMapStyles(raw: string | undefined): MapStyleOption[] {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_MAP_STYLES;
  }
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("MAP_STYLES must be a JSON array.");
  }
  return parsed.map((entry: unknown): MapStyleOption => {
    if (typeof entry !== "object" || entry === null) {
      throw new Error("MAP_STYLES entries must be objects.");
    }
    const record = entry as Record<string, unknown>;
    const id = record.id;
    const name = record.name;
    const styleUrl = record.styleUrl;
    if (typeof id !== "string" || !/^[a-z0-9-]+$/.test(id)) {
      throw new Error("MAP_STYLES id must be lowercase letters, digits, or hyphens.");
    }
    if (typeof name !== "string" || name.length === 0) {
      throw new Error("MAP_STYLES name is required.");
    }
    if (typeof styleUrl !== "string") {
      throw new Error("MAP_STYLES styleUrl is required.");
    }
    const url = new URL(styleUrl);
    if (url.protocol !== "https:") {
      throw new Error("MAP_STYLES styleUrl must use https.");
    }
    for (const key of url.searchParams.keys()) {
      if (/key|token|secret/i.test(key)) {
        throw new Error("MAP_STYLES styleUrl must not carry provider keys.");
      }
    }
    return { id, name, styleUrl };
  });
}
