// HTTP tests for the AI assist routes: permissions, quotas, rate limits, run metering, providerRef stripping, and discover ranking.
import { afterEach, describe, expect, it } from "vitest";
import { MAP_COOKIE } from "../auth/cookies";
import { newId } from "../common/ids";
import { nowIso } from "../common/time";
import type { AiUsage, AiMapAssistRequest, AiMapAssistResponse, AiDiscoverAssistRequest, AiDiscoverAssistResponse, AiFailure } from "../providers/ai-service.contract";
import { AiServiceError } from "../providers/ai-service.contract";
import type { AiService } from "../providers/ai-service";
import type { Harness, Json, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();
const SCHEDULED = "2030-06-01T12:00:00.000Z";
const USAGE: AiUsage = {
  model: "test/model",
  promptTokens: 120,
  completionTokens: 80,
  costMicroUsd: 2500,
  toolCalls: 2,
  webSearches: 1,
  keySource: "waytogether",
};
const SUGGEST = { intent: { kind: "suggest_places", category: "cafe", city: "Lisbon", country: "Portugal" } };

class FakeAi implements AiService {
  readonly mapCalls: AiMapAssistRequest[] = [];
  readonly discoverCalls: AiDiscoverAssistRequest[] = [];
  failWith: AiFailure | null = null;
  mapReply: (requestId: string) => AiMapAssistResponse = (requestId) => ({
    requestId,
    proposals: [],
    promotions: [],
    transport: [],
    usage: USAGE,
  });
  discoverReply: (requestId: string) => AiDiscoverAssistResponse = (requestId) => ({ requestId, results: [], usage: USAGE });

  constructor(readonly configured = true) {}

  runMapAssist(requestId: string, body: AiMapAssistRequest): Promise<AiMapAssistResponse> {
    this.mapCalls.push(body);
    if (this.failWith !== null) {
      return Promise.reject(new AiServiceError(this.failWith));
    }
    return Promise.resolve(this.mapReply(requestId));
  }

  runDiscoverAssist(requestId: string, body: AiDiscoverAssistRequest): Promise<AiDiscoverAssistResponse> {
    this.discoverCalls.push(body);
    if (this.failWith !== null) {
      return Promise.reject(new AiServiceError(this.failWith));
    }
    return Promise.resolve(this.discoverReply(requestId));
  }
}

interface RunRow {
  id: string;
  status: string;
  model: string;
  tool_calls: number;
  search_calls: number;
  cost_micro_usd: number;
  key_source: string;
  error_code: string | null;
  map_id: string | null;
  kind: string;
}

interface RoleItem {
  id: string;
  name: string;
}

let h: Harness | undefined;

afterEach(async () => {
  await h?.close();
  h = undefined;
});

async function createMap(harness: Harness, owner: Session, name: string, visibility: "private" | "public" = "private"): Promise<string> {
  const reply = await call(harness, "POST", "/maps", { body: { name, visibility }, cookies: owner.cookies });
  expect(reply.status).toBe(201);
  return reply.body.id as string;
}

async function roleIdNamed(harness: Harness, owner: Session, mapId: string, name: string): Promise<string> {
  const reply = await call(harness, "GET", `/maps/${mapId}/roles`, { cookies: owner.cookies });
  const role = (reply.body.items as RoleItem[]).find((item) => item.name === name);
  if (!role) {
    throw new Error(`missing role ${name}`);
  }
  return role.id;
}

async function joinAsRole(harness: Harness, owner: Session, mapId: string, roleName: string, member: Session): Promise<void> {
  const roleId = await roleIdNamed(harness, owner, mapId, roleName);
  const created = await call(harness, "POST", `/maps/${mapId}/invitations`, {
    body: { kind: "view_only", roleId, expiresAt: FUTURE },
    cookies: owner.cookies,
  });
  expect(created.status).toBe(201);
  const accepted = await call(harness, "POST", `/invitations/${created.body.token as string}/acceptances`, { cookies: member.cookies });
  expect(accepted.status).toBe(200);
}

async function guestCookieAsRole(harness: Harness, owner: Session, mapId: string, roleName: string): Promise<Record<string, string>> {
  const roleId = await roleIdNamed(harness, owner, mapId, roleName);
  const created = await call(harness, "POST", `/maps/${mapId}/invitations`, {
    body: { kind: "view_only", roleId, expiresAt: FUTURE },
    cookies: owner.cookies,
  });
  const joined = await call(harness, "POST", `/invitations/${created.body.token as string}/guest-joins`);
  const cookie = joined.cookies[MAP_COOKIE];
  expect(cookie).toBeTruthy();
  return { [MAP_COOKIE]: cookie };
}

async function addStop(harness: Harness, owner: Session, mapId: string, query: string, scheduledAt?: string): Promise<void> {
  const geo = await call(harness, "GET", `/geocode?q=${encodeURIComponent(query)}`, { cookies: owner.cookies });
  const [first] = geo.body.results as { candidateToken: string }[];
  const place = await call(harness, "POST", "/places", { body: { candidateToken: first.candidateToken }, cookies: owner.cookies });
  expect(place.status).toBe(201);
  const stop = await call(harness, "POST", `/maps/${mapId}/stops`, {
    body: { placeId: place.body.id, scheduledAt: scheduledAt ?? null },
    cookies: owner.cookies,
  });
  expect(stop.status).toBe(201);
}

async function runsFor(harness: Harness, userId: string): Promise<RunRow[]> {
  return harness.db.all<RunRow>("SELECT * FROM agent_runs WHERE requested_by = $1", [userId]);
}

async function insertRuns(harness: Harness, userId: string, count: number, costMicroUsd: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await harness.db.run(
      `INSERT INTO agent_runs (id, kind, key_source, requested_by, status, model, cost_micro_usd, started_at, finished_at)
       VALUES ($1, 'discover_assist', 'waytogether', $2, 'succeeded', 'test/model', $3, $4, $4)`,
      [newId(), userId, costMicroUsd, nowIso()],
    );
  }
}

function mapAssist(harness: Harness, mapId: string, body: unknown, cookies?: Record<string, string>) {
  return call(harness, "POST", `/maps/${mapId}/ai-assists`, { body, cookies });
}

async function makePaid(harness: Harness, owner: Session): Promise<void> {
  await harness.db.run("UPDATE users SET plan_tier = 'paid' WHERE id = $1", [owner.userId]);
}

async function startHarness(ai: FakeAi, env?: Record<string, string>): Promise<Harness> {
  h = await createHarness({ aiService: ai, env });
  return h;
}

describe("map AI assist permissions", () => {
  it("rejects signed-out callers with 401", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-anon@example.com", "ai_owner_anon");
    const mapId = await createMap(harness, owner, "Anon");
    const reply = await mapAssist(harness, mapId, SUGGEST);
    expect(reply.status).toBe(401);
    expect(reply.body.error).toMatchObject({ code: "UNAUTHENTICATED" });
    expect(ai.mapCalls).toHaveLength(0);
  });

  it("refuses a guest with a map cookie with 403, even when the guest can edit stops", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-guest@example.com", "ai_owner_guest");
    const mapId = await createMap(harness, owner, "Guest");
    const cookies = await guestCookieAsRole(harness, owner, mapId, "Editor");
    const reply = await mapAssist(harness, mapId, SUGGEST, cookies);
    expect(reply.status).toBe(403);
    expect(reply.body.error).toMatchObject({ code: "FORBIDDEN" });
    expect(ai.mapCalls).toHaveLength(0);
  });

  it("answers 404 for a private map a non-member asks about", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-private@example.com", "ai_owner_private");
    const outsider = await createUser(harness, "ai-outsider@example.com", "ai_outsider");
    const mapId = await createMap(harness, owner, "Private");
    const reply = await mapAssist(harness, mapId, SUGGEST, outsider.cookies);
    expect(reply.status).toBe(404);
    expect(reply.body.error).toMatchObject({ code: "NOT_FOUND" });
  });

  it("answers 403 for a public map a non-member asks about", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-public@example.com", "ai_owner_public");
    const outsider = await createUser(harness, "ai-outsider-public@example.com", "ai_outsider_public");
    const mapId = await createMap(harness, owner, "Public", "public");
    const reply = await mapAssist(harness, mapId, SUGGEST, outsider.cookies);
    expect(reply.status).toBe(403);
    expect(reply.body.error).toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses a viewer with 403", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-viewer@example.com", "ai_owner_viewer");
    const viewer = await createUser(harness, "ai-viewer@example.com", "ai_viewer");
    const mapId = await createMap(harness, owner, "Viewed");
    await joinAsRole(harness, owner, mapId, "Viewer", viewer);
    const reply = await mapAssist(harness, mapId, SUGGEST, viewer.cookies);
    expect(reply.status).toBe(403);
    expect(ai.mapCalls).toHaveLength(0);
  });
});

describe("map AI assist runs", () => {
  it("strips providerRef and leaves the token null when the geocoder does not confirm the place", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-strip@example.com", "ai_owner_strip");
    await makePaid(harness, owner);
    const mapId = await createMap(harness, owner, "Strip");
    ai.mapReply = (requestId) => ({
      requestId,
      proposals: [
        {
          kind: "add_stop",
          place: {
            name: "Unknown Bakery",
            address: null,
            latitude: 38.7223456,
            longitude: -9.1393456,
            category: "bakery",
            providerRef: "secret-ref-123",
          },
          rationale: "Popular with locals.",
          verified: true,
          sources: [{ title: "Guide", url: "https://guide.example/bakery", excerpt: "Good bread." }],
        },
      ],
      promotions: [],
      transport: [],
      usage: USAGE,
    });

    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(200);
    const [proposal] = reply.body.proposals as Json[];
    expect(JSON.stringify(reply.body)).not.toContain("secret-ref-123");
    expect(proposal.verified).toBe(false);
    expect(proposal.place).toEqual({
      name: "Unknown Bakery",
      address: null,
      latitude: 38.722,
      longitude: -9.139,
      category: "bakery",
      candidateToken: null,
    });
    expect(reply.body.usage).toEqual({ toolCalls: 2, webSearches: 1, keySource: "waytogether" });
  });

  it("issues a candidate token that POST /places accepts when the geocoder confirms the place", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-token@example.com", "ai_owner_token");
    await makePaid(harness, owner);
    const mapId = await createMap(harness, owner, "Token");
    ai.mapReply = (requestId) => ({
      requestId,
      proposals: [
        {
          kind: "add_stop",
          place: { name: "Blue Cafe", address: "1 Main St", latitude: 10.5, longitude: 106.5, category: "cafe", providerRef: "fake:Blue Cafe, 1 Main St" },
          rationale: "Good coffee.",
          verified: true,
          sources: [],
        },
      ],
      promotions: [],
      transport: [],
      usage: USAGE,
    });

    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    const [proposal] = reply.body.proposals as { verified: boolean; place: { candidateToken: string | null } }[];
    expect(proposal.verified).toBe(true);
    const token = proposal.place.candidateToken ?? "";
    expect(token.length).toBeGreaterThan(0);

    const saved = await call(harness, "POST", "/places", { body: { candidateToken: token }, cookies: owner.cookies });
    expect(saved.status).toBe(201);
    expect(saved.body.name).toBe("Blue Cafe, 1 Main St");
  });

  it("sends the map context with stop dates and records a succeeded run with the usage", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-context@example.com", "ai_owner_context");
    await makePaid(harness, owner);
    const mapId = await createMap(harness, owner, "Context");
    await addStop(harness, owner, mapId, "Blue Cafe", SCHEDULED);

    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(200);
    expect(reply.body.promotions).toEqual([]);
    expect(reply.body.transport).toEqual([]);

    const [sent] = ai.mapCalls;
    expect(sent.map.stops).toEqual([{ name: "Blue Cafe", latitude: 10.5, longitude: 106.5, date: "2030-06-01" }]);
    expect(sent.map.countryCode).toBe("XX");
    expect(sent.intent).toEqual({ kind: "suggest_places", category: "cafe", city: "Lisbon", country: "Portugal" });

    const [run] = await runsFor(harness, owner.userId);
    expect(run).toMatchObject({
      id: sent.requestId,
      status: "succeeded",
      model: "test/model",
      tool_calls: 2,
      search_calls: 1,
      cost_micro_usd: 2500,
      key_source: "waytogether",
      map_id: mapId,
      kind: "map_assist",
      error_code: null,
    });
  });

  it("keeps only https sources and drops unsafe promotion URLs", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-promo@example.com", "ai_owner_promo");
    await makePaid(harness, owner);
    const mapId = await createMap(harness, owner, "Promo");
    ai.mapReply = (requestId) => ({
      requestId,
      proposals: [],
      promotions: [
        {
          title: "Happy hour",
          url: "http://insecure.example/offer",
          validFrom: "2030-06-01",
          validTo: "2030-06-30",
          placeName: "Blue Cafe",
          sourceType: "llm_search",
          verified: true,
          sources: [
            { title: "Secure", url: "https://secure.example/offer", excerpt: "Offer text." },
            { title: "Plain", url: "http://plain.example/offer", excerpt: "Plain text." },
          ],
        },
      ],
      transport: [],
      usage: USAGE,
    });

    const reply = await mapAssist(harness, mapId, { intent: { kind: "find_promotions", category: null, city: null, country: null } }, owner.cookies);
    expect(reply.status).toBe(200);
    expect(reply.body.proposals).toEqual([]);
    const [promotion] = reply.body.promotions as { url: string | null; verified: boolean; sources: { url: string }[] }[];
    expect(promotion.url).toBeNull();
    expect(promotion.verified).toBe(false);
    expect(promotion.sources.map((source) => source.url)).toEqual(["https://secure.example/offer"]);
  });

  it("records a failed run with the public budget code and no Retry-After", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-budget@example.com", "ai_owner_budget");
    await makePaid(harness, owner);
    const mapId = await createMap(harness, owner, "Budget");
    ai.failWith = "budget_exceeded";

    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(429);
    expect(reply.body.error).toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect(reply.retryAfter).toBeUndefined();
    const [run] = await runsFor(harness, owner.userId);
    expect(run).toMatchObject({ status: "failed", error_code: "BUDGET_EXCEEDED" });
  });

  it("maps provider and service-token failures to 503 codes", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-503@example.com", "ai_owner_503");
    await makePaid(harness, owner);
    const mapId = await createMap(harness, owner, "Down");

    ai.failWith = "provider_unavailable";
    const provider = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(provider.status).toBe(503);
    expect(provider.body.error).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });

    ai.failWith = "unauthorized";
    const token = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(token.status).toBe(503);
    expect(token.body.error).toMatchObject({ code: "MODEL_UNAVAILABLE" });
  });

  it("refuses suggest_places without a category with 422 and writes no run", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-422@example.com", "ai_owner_422");
    const mapId = await createMap(harness, owner, "Validation");
    const reply = await mapAssist(harness, mapId, { intent: { kind: "suggest_places", category: null, city: null, country: null } }, owner.cookies);
    expect(reply.status).toBe(422);
    expect(reply.body.error).toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await runsFor(harness, owner.userId)).toHaveLength(0);
    expect(ai.mapCalls).toHaveLength(0);
  });

  it("refuses a travel window that starts after it ends", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-dates@example.com", "ai_owner_dates");
    const mapId = await createMap(harness, owner, "Dates");
    const body = {
      intent: { kind: "find_transport", category: null, city: null, country: null, dates: { start: "2030-06-10", end: "2030-06-01" } },
    };
    const reply = await mapAssist(harness, mapId, body, owner.cookies);
    expect(reply.status).toBe(422);
    expect(ai.mapCalls).toHaveLength(0);
  });
});

describe("AI assist quotas and rate limits", () => {
  it("refuses a free-tier run with 402 outside development", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-free@example.com", "ai_owner_free");
    const mapId = await createMap(harness, owner, "Free");
    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(402);
    expect(reply.body.error).toMatchObject({ code: "AGENT_ALLOWANCE_EXHAUSTED" });
    expect(ai.mapCalls).toHaveLength(0);
    expect(await runsFor(harness, owner.userId)).toHaveLength(0);
  });

  it("lets a free-tier user run in development", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai, { NODE_ENV: "development" });
    const owner = await createUser(harness, "ai-owner-dev@example.com", "ai_owner_dev");
    const mapId = await createMap(harness, owner, "Dev");
    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(200);
  });

  it("refuses a paid user whose monthly WayTogether-key cost reached the allowance", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai);
    const owner = await createUser(harness, "ai-owner-paid@example.com", "ai_owner_paid");
    await harness.db.run("UPDATE users SET plan_tier = 'paid' WHERE id = $1", [owner.userId]);
    const mapId = await createMap(harness, owner, "Paid");
    await insertRuns(harness, owner.userId, 1, 1000000);
    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(402);
    expect(reply.body.error).toMatchObject({ code: "AGENT_ALLOWANCE_EXHAUSTED" });
    expect(ai.mapCalls).toHaveLength(0);
  });

  it("refuses the run after the daily limit with 429 and Retry-After", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai, { NODE_ENV: "development" });
    const owner = await createUser(harness, "ai-owner-daily@example.com", "ai_owner_daily");
    const mapId = await createMap(harness, owner, "Daily");
    await insertRuns(harness, owner.userId, 50, 0);
    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(429);
    expect(reply.body.error).toMatchObject({ code: "AGENT_RUN_LIMIT" });
    expect(Number(reply.retryAfter)).toBeGreaterThan(0);
    expect(ai.mapCalls).toHaveLength(0);
  });

  it("applies the LLM rate limit per minute with RATE_LIMITED", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai, { NODE_ENV: "development", RATE_LIMIT_LLM_PER_MINUTE: "1" });
    const owner = await createUser(harness, "ai-owner-rate@example.com", "ai_owner_rate");
    const mapId = await createMap(harness, owner, "Rate");
    const first = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(first.status).toBe(200);
    const second = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(second.status).toBe(429);
    expect(second.body.error).toMatchObject({ code: "RATE_LIMITED" });
    expect(Number(second.retryAfter)).toBeGreaterThan(0);
  });

  it("refuses with 503 and writes no run when the AI service secret is unset", async () => {
    const ai = new FakeAi(false);
    const harness = await startHarness(ai, { NODE_ENV: "development" });
    const owner = await createUser(harness, "ai-owner-unset@example.com", "ai_owner_unset");
    const mapId = await createMap(harness, owner, "Unset");
    const reply = await mapAssist(harness, mapId, SUGGEST, owner.cookies);
    expect(reply.status).toBe(503);
    expect(reply.body.error).toMatchObject({ code: "MODEL_UNAVAILABLE" });
    expect(await runsFor(harness, owner.userId)).toHaveLength(0);
  });
});

describe("discover AI assist", () => {
  it("requires a signed-in account: 401 when signed out, 403 with a map cookie", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai, { NODE_ENV: "development" });
    const owner = await createUser(harness, "ai-owner-disc@example.com", "ai_owner_disc");
    const mapId = await createMap(harness, owner, "Guest map");
    const interests = { interests: { destination: "Lisbon" } };

    const anonymous = await call(harness, "POST", "/discover/ai-assists", { body: interests });
    expect(anonymous.status).toBe(401);

    const cookies = await guestCookieAsRole(harness, owner, mapId, "Editor");
    const guest = await call(harness, "POST", "/discover/ai-assists", { body: interests, cookies });
    expect(guest.status).toBe(403);
    expect(ai.discoverCalls).toHaveLength(0);
  });

  it("ranks public showcased maps, drops unknown ids, and keeps the best score per map", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai, { NODE_ENV: "development" });
    const owner = await createUser(harness, "ai-owner-rank@example.com", "ai_owner_rank");
    const seeker = await createUser(harness, "ai-seeker@example.com", "ai_seeker");
    const mapA = await createMap(harness, owner, "Lisbon food", "public");
    const mapB = await createMap(harness, owner, "Porto walks", "public");
    const hidden = await createMap(harness, owner, "Not showcased", "public");
    const privateMap = await createMap(harness, owner, "Private food");
    const showcase = nowIso();
    for (const id of [mapA, mapB]) {
      await harness.db.run("UPDATE maps SET showcased_at = $1 WHERE id = $2", [showcase, id]);
    }
    expect(hidden).not.toBe(privateMap);

    const unknown = newId();
    ai.discoverReply = (requestId) => ({
      requestId,
      results: [
        { mapId: mapA, score: 0.4, reason: "First guess." },
        { mapId: mapB, score: 0.9, reason: "Strong walking match." },
        { mapId: mapA, score: 0.7, reason: "Better food match." },
        { mapId: unknown, score: 1, reason: "Not a candidate." },
      ],
      usage: USAGE,
    });

    const reply = await call(harness, "POST", "/discover/ai-assists", {
      body: { interests: { destination: "Lisbon", themes: ["food"] } },
      cookies: seeker.cookies,
    });
    expect(reply.status).toBe(200);
    const results = reply.body.results as { map: { id: string; role: unknown; storageBytesUsed?: number }; score: number; reason: string }[];
    expect(results.map((item) => item.map.id)).toEqual([mapB, mapA]);
    expect(results.map((item) => item.score)).toEqual([0.9, 0.7]);
    expect(results[1]?.reason).toBe("Better food match.");
    expect(results[0]?.map.role).toBeNull();
    expect(results[0]?.map).not.toHaveProperty("storageBytesUsed");
    expect(reply.body.usage).toEqual({ toolCalls: 2, webSearches: 1, keySource: "waytogether" });

    const [sent] = ai.discoverCalls;
    expect(sent.interests).toEqual({ destination: "Lisbon", countryCode: null, themes: ["food"], note: null });
    expect(sent.candidates.map((candidate) => candidate.mapId).sort()).toEqual([mapA, mapB].sort());
    expect(sent.candidates.every((candidate) => candidate.description === null && candidate.tags.length === 0)).toBe(true);

    const runs = await runsFor(harness, seeker.userId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ kind: "discover_assist", status: "succeeded", map_id: null, id: sent.requestId });
  });

  it("refuses interests with no signal with 422", async () => {
    const ai = new FakeAi();
    const harness = await startHarness(ai, { NODE_ENV: "development" });
    const seeker = await createUser(harness, "ai-seeker-empty@example.com", "ai_seeker_empty");
    const reply = await call(harness, "POST", "/discover/ai-assists", { body: { interests: { themes: ["  "] } }, cookies: seeker.cookies });
    expect(reply.status).toBe(422);
    expect(reply.body.error).toMatchObject({ code: "VALIDATION_FAILED" });
    expect(ai.discoverCalls).toHaveLength(0);
  });
});
