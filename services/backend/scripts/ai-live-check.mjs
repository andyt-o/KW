// Live check of the backend to AI service path: signs up, builds a Hanoi map, and runs both AI assists against the real AI service and OpenRouter. Run by the ai-live-check CI job and by `pnpm --filter @waytogether/backend ai:live-check`.
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const API_BASE = `${(process.env.BACKEND_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "")}/v1`;
const READY_TIMEOUT_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const ASSIST_TIMEOUT_MS = 120_000;
const GEOCODE_GAP_MS = 1_100;
const SESSION_COOKIE = "waytogether_session";
const ALLOW_BUDGET_WARN = process.env.AI_MAP_TIMEOUT_OK === "1";
const PROVIDER_KEYS = ["providerRef", "providerName"];
const STORAGE_KEYS = ["storageBytesUsed", "storageQuotaBytes"];

class StepFailure extends Error {}

let sessionValue = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorCodeOf(json) {
  if (isRecord(json) && isRecord(json.error) && typeof json.error.code === "string") {
    return json.error.code;
  }
  return null;
}

function idOf(json) {
  if (isRecord(json) && typeof json.id === "string") {
    return json.id;
  }
  throw new StepFailure("response has no id");
}

function findKey(value, names) {
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findKey(item, names);
      if (hit !== null) {
        return hit;
      }
    }
    return null;
  }
  if (!isRecord(value)) {
    return null;
  }
  for (const [key, child] of Object.entries(value)) {
    if (names.includes(key)) {
      return key;
    }
    const hit = findKey(child, names);
    if (hit !== null) {
      return hit;
    }
  }
  return null;
}

function expectStatus(res, expected) {
  if (res.status !== expected) {
    const code = errorCodeOf(res.json);
    const suffix = code === null ? "" : ` ${code}`;
    throw new StepFailure(`HTTP ${String(res.status)}${suffix}, expected ${String(expected)}`);
  }
}

async function api(method, path, { body, timeoutMs = REQUEST_TIMEOUT_MS, withSession = true } = {}) {
  const headers = { Accept: "application/json" };
  if (method !== "GET") {
    headers["X-WayTogether-Client"] = "web";
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (withSession && sessionValue !== null) {
    headers.Cookie = `${SESSION_COOKIE}=${sessionValue}`;
  }
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text.length > 0 ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json, text, setCookies: res.headers.getSetCookie() };
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new StepFailure(`no complete response within ${String(timeoutMs / 1000)}s`);
    }
    throw new StepFailure(`request to ${method} ${path.split("?")[0]} failed before a response`);
  }
}

async function waitForBackend() {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let lastStatus = "no response";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${API_BASE}/terms/current`, { signal: AbortSignal.timeout(5_000) });
      await res.text();
      if (res.ok) {
        return { http: res.status, text: "backend answered" };
      }
      lastStatus = `HTTP ${String(res.status)}`;
    } catch {
      lastStatus = "connection failed";
    }
    await sleep(1_000);
  }
  throw new StepFailure(`backend not ready within 60s (last: ${lastStatus})`);
}

async function signUp() {
  const terms = await api("GET", "/terms/current", { withSession: false });
  expectStatus(terms, 200);
  if (!isRecord(terms.json) || typeof terms.json.version !== "string") {
    throw new StepFailure("terms response has no version");
  }
  const suffix = randomBytes(6).toString("hex");
  const created = await api("POST", "/accounts", {
    withSession: false,
    body: {
      email: `ai-live-${suffix}@example.com`,
      password: randomBytes(18).toString("base64url"),
      username: `live_${suffix}`,
      acceptedTermsVersion: terms.json.version,
    },
  });
  expectStatus(created, 201);
  const cookie = created.setCookies.map(parseSessionCookie).find((value) => value !== null);
  if (cookie === undefined) {
    throw new StepFailure("sign-up did not set the session cookie");
  }
  sessionValue = cookie;
  const me = await api("GET", "/me");
  expectStatus(me, 200);
  return { http: created.status, text: "account created and session accepted" };
}

function parseSessionCookie(header) {
  const match = /^waytogether_session=([^;]+)/.exec(header);
  return match === null ? null : match[1];
}

function seededSqlitePath() {
  const path = process.env.AI_LIVE_SEED_SQLITE;
  return path === undefined || path.length === 0 ? null : path;
}

function showcaseMap(path, mapId) {
  const db = new DatabaseSync(path, { timeout: 5_000 });
  try {
    const result = db.prepare("UPDATE maps SET showcased_at = ? WHERE id = ?").run(new Date().toISOString(), mapId);
    if (result.changes !== 1) {
      throw new StepFailure(`showcase update changed ${String(result.changes)} rows, expected 1`);
    }
  } finally {
    db.close();
  }
}

async function buildMap(state) {
  const created = await api("POST", "/maps", {
    body: { name: `Hanoi AI live check ${String(Date.now())}`, visibility: "public" },
  });
  expectStatus(created, 201);
  state.mapId = idOf(created.json);
  if (!isRecord(created.json) || created.json.visibility !== "public") {
    throw new StepFailure("created map is not public");
  }
  const sqlitePath = seededSqlitePath();
  if (sqlitePath !== null) {
    showcaseMap(sqlitePath, state.mapId);
  }
  const queries = ["Hoan Kiem Lake, Hanoi", "Old Quarter, Hanoi"];
  for (const [index, query] of queries.entries()) {
    if (index > 0) {
      await sleep(GEOCODE_GAP_MS);
    }
    await addStop(state.mapId, query);
  }
  return { http: created.status, text: `map created with ${String(queries.length)} stops` };
}

async function addStop(mapId, query) {
  const found = await api("GET", `/geocode?${new URLSearchParams({ q: query, lang: "en" }).toString()}`);
  expectStatus(found, 200);
  const first = isRecord(found.json) && Array.isArray(found.json.results) ? found.json.results[0] : undefined;
  if (!isRecord(first) || typeof first.candidateToken !== "string") {
    throw new StepFailure("geocode returned no candidate");
  }
  const place = await api("POST", "/places", { body: { candidateToken: first.candidateToken } });
  if (place.status !== 200 && place.status !== 201) {
    expectStatus(place, 201);
  }
  const stop = await api("POST", `/maps/${mapId}/stops`, { body: { placeId: idOf(place.json) } });
  expectStatus(stop, 201);
}

async function discover() {
  const res = await api("POST", "/discover/ai-assists", {
    timeoutMs: ASSIST_TIMEOUT_MS,
    body: { interests: { destination: "Hanoi", countryCode: "VN", themes: ["food", "coffee"], note: null } },
  });
  expectStatus(res, 200);
  const forbidden = findKey(res.json, [...PROVIDER_KEYS, ...STORAGE_KEYS]);
  if (forbidden !== null) {
    throw new StepFailure(`discover response has forbidden field ${forbidden}`);
  }
  if (!isRecord(res.json) || !Array.isArray(res.json.results) || !isRecord(res.json.usage)) {
    throw new StepFailure("discover response is missing results or usage");
  }
  for (const result of res.json.results) {
    if (!isRecord(result) || !isRecord(result.map)) {
      throw new StepFailure("discover result has no map");
    }
    if (result.map.role !== null || result.map.visibility !== "public") {
      throw new StepFailure("discover map is not public-shaped");
    }
  }
  const count = res.json.results.length;
  const text = `results=${String(count)} keySource=${String(res.json.usage.keySource)}`;
  if (count === 0) {
    const note = "no showcased public maps returned";
    if (seededSqlitePath() !== null) {
      throw new StepFailure(`${text}: ${note} although the seeded map was showcased`);
    }
    return { http: res.status, text: `${text} (${note}, so the map shape was not exercised)`, warn: true };
  }
  return { http: res.status, text };
}

async function mapAssist(mapId) {
  const res = await api("POST", `/maps/${mapId}/ai-assists`, {
    timeoutMs: ASSIST_TIMEOUT_MS,
    body: { intent: { kind: "suggest_places", category: "cafe", city: "Hanoi", country: "VN" } },
  });
  if (res.status === 429 && errorCodeOf(res.json) === "BUDGET_EXCEEDED" && ALLOW_BUDGET_WARN) {
    return { http: res.status, text: "BUDGET_EXCEEDED accepted by AI_MAP_TIMEOUT_OK=1", warn: true };
  }
  expectStatus(res, 200);
  if (res.text.includes("providerRef")) {
    throw new StepFailure("map assist response contains providerRef");
  }
  const forbidden = findKey(res.json, PROVIDER_KEYS);
  if (forbidden !== null) {
    throw new StepFailure(`map assist response has forbidden field ${forbidden}`);
  }
  if (!isRecord(res.json) || !Array.isArray(res.json.proposals) || !Array.isArray(res.json.promotions)) {
    throw new StepFailure("map assist response is missing proposals or promotions");
  }
  if (!Array.isArray(res.json.transport) || !isRecord(res.json.usage)) {
    throw new StepFailure("map assist response is missing transport or usage");
  }
  const { proposals, promotions, transport, usage } = res.json;
  return {
    http: res.status,
    text: `proposals=${String(proposals.length)} promotions=${String(promotions.length)} transport=${String(transport.length)} toolCalls=${String(usage.toolCalls)} keySource=${String(usage.keySource)}`,
  };
}

function formatLine(label, status, startedAt, outcome) {
  const seconds = ((performance.now() - startedAt) / 1000).toFixed(2);
  const http = outcome.http === undefined ? "" : ` http=${String(outcome.http)}`;
  return `${status.padEnd(4)} step=${label}${http} elapsed=${seconds}s ${outcome.text}`;
}

async function runStep(label, work) {
  const startedAt = performance.now();
  try {
    const outcome = await work();
    console.log(formatLine(label, outcome.warn === true ? "WARN" : "PASS", startedAt, outcome));
    return true;
  } catch (error) {
    const reason = error instanceof StepFailure ? error.message : `unexpected ${error instanceof Error ? error.name : "error"}`;
    console.log(formatLine(label, "FAIL", startedAt, { text: reason }));
    return false;
  }
}

async function main() {
  const state = { mapId: null };
  const ok =
    (await runStep("1-backend-ready", waitForBackend)) &&
    (await runStep("2-sign-up", signUp)) &&
    (await runStep("3-map-and-stops", () => buildMap(state))) &&
    (await runStep("4-discover-assists", discover)) &&
    (await runStep("5-map-assists", () => mapAssist(state.mapId)));
  process.exitCode = ok ? 0 : 1;
}

await main();
