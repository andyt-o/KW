// Hand-written types and response parsers for the internal services/ai contract (packages/contracts/ai-service.yaml); used by ai-service.ts and the assist services.
export type AiIntentKind = "suggest_places" | "find_promotions" | "find_transport";
export type AiTransportMode = "walk" | "vehicle" | "bus" | "train" | "plane";
export type AiFailure =
  | "budget_exceeded"
  | "model_unavailable"
  | "provider_unavailable"
  | "unauthorized"
  | "byok_rejected"
  | "validation"
  | "bad_response";

export class AiServiceError extends Error {
  constructor(readonly failure: AiFailure) {
    super(failure);
    this.name = "AiServiceError";
  }
}

export interface AiStop {
  name: string;
  latitude: number;
  longitude: number;
  date: string | null;
}

export interface AiMapContext {
  mapId: string;
  title: string;
  countryCode: string | null;
  stops: AiStop[];
}

export interface AiIntent {
  kind: AiIntentKind;
  category: string | null;
  city: string | null;
  country: string | null;
  near?: { latitude: number; longitude: number };
  dates?: { start: string; end: string };
  note?: string;
}

export interface AiMapAssistRequest {
  requestId: string;
  map: AiMapContext;
  intent: AiIntent;
}

export interface AiDiscoverCandidate {
  mapId: string;
  title: string;
  description: string | null;
  countryCode: string | null;
  stopNames: string[];
  tags: string[];
}

export interface AiDiscoverInterests {
  destination: string | null;
  countryCode: string | null;
  themes: string[];
  note: string | null;
}

export interface AiDiscoverAssistRequest {
  requestId: string;
  interests: AiDiscoverInterests;
  candidates: AiDiscoverCandidate[];
}

export interface AiSource {
  title: string;
  url: string;
  excerpt: string;
}

export interface AiUsage {
  model: string;
  promptTokens: number;
  completionTokens: number;
  costMicroUsd: number;
  toolCalls: number;
  webSearches: number;
  keySource: "waytogether";
}

export interface AiPlaceProposal {
  kind: "add_stop";
  place: {
    name: string;
    address: string | null;
    latitude: number;
    longitude: number;
    category: string | null;
    providerRef: string | null;
  };
  rationale: string;
  verified: boolean;
  sources: AiSource[];
}

export interface AiPromotion {
  title: string;
  url: string | null;
  validFrom: string | null;
  validTo: string | null;
  placeName: string;
  sourceType: "external_api" | "llm_search";
  verified: boolean;
  sources: AiSource[];
}

export interface AiTransport {
  mode: AiTransportMode;
  fromName: string;
  toName: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  summary: string;
  verified: boolean;
  sources: AiSource[];
}

export interface AiMapAssistResponse {
  requestId: string;
  proposals: AiPlaceProposal[];
  promotions: AiPromotion[];
  transport: AiTransport[];
  usage: AiUsage;
}

export interface AiDiscoverResult {
  mapId: string;
  score: number;
  reason: string;
}

export interface AiDiscoverAssistResponse {
  requestId: string;
  results: AiDiscoverResult[];
  usage: AiUsage;
}

type Json = Record<string, unknown>;

function bad(): never {
  throw new AiServiceError("bad_response");
}

function record(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return bad();
  }
  return value as Json;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    return bad();
  }
  return value;
}

function text(value: unknown): string {
  if (typeof value !== "string") {
    return bad();
  }
  return value;
}

function nullableText(value: unknown): string | null {
  return value === null ? null : text(value);
}

function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return bad();
  }
  return value;
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return bad();
  }
  return value;
}

function nullableCount(value: unknown): number | null {
  return value === null ? null : count(value);
}

function flag(value: unknown): boolean {
  if (typeof value !== "boolean") {
    return bad();
  }
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T {
  const match = allowed.find((item) => item === value);
  if (match === undefined) {
    return bad();
  }
  return match;
}

function parseUsage(value: unknown): AiUsage {
  const usage = record(value);
  return {
    model: text(usage.model),
    promptTokens: count(usage.promptTokens),
    completionTokens: count(usage.completionTokens),
    costMicroUsd: count(usage.costMicroUsd),
    toolCalls: count(usage.toolCalls),
    webSearches: count(usage.webSearches),
    keySource: oneOf(usage.keySource, ["waytogether"] as const),
  };
}

function parseSources(value: unknown): AiSource[] {
  return list(value).map((item) => {
    const source = record(item);
    return { title: text(source.title), url: text(source.url), excerpt: text(source.excerpt) };
  });
}

function parseProposal(value: unknown): AiPlaceProposal {
  const proposal = record(value);
  const place = record(proposal.place);
  return {
    kind: oneOf(proposal.kind, ["add_stop"] as const),
    place: {
      name: text(place.name),
      address: nullableText(place.address),
      latitude: finite(place.latitude),
      longitude: finite(place.longitude),
      category: nullableText(place.category),
      providerRef: nullableText(place.providerRef),
    },
    rationale: text(proposal.rationale),
    verified: flag(proposal.verified),
    sources: parseSources(proposal.sources),
  };
}

function parsePromotion(value: unknown): AiPromotion {
  const promotion = record(value);
  return {
    title: text(promotion.title),
    url: nullableText(promotion.url),
    validFrom: nullableText(promotion.validFrom),
    validTo: nullableText(promotion.validTo),
    placeName: text(promotion.placeName),
    sourceType: oneOf(promotion.sourceType, ["external_api", "llm_search"] as const),
    verified: flag(promotion.verified),
    sources: parseSources(promotion.sources),
  };
}

function parseTransport(value: unknown): AiTransport {
  const transport = record(value);
  return {
    mode: oneOf(transport.mode, ["walk", "vehicle", "bus", "train", "plane"] as const),
    fromName: text(transport.fromName),
    toName: text(transport.toName),
    durationSeconds: nullableCount(transport.durationSeconds),
    distanceMeters: nullableCount(transport.distanceMeters),
    summary: text(transport.summary),
    verified: flag(transport.verified),
    sources: parseSources(transport.sources),
  };
}

export function parseMapAssistResponse(raw: unknown, requestId: string): AiMapAssistResponse {
  const body = record(raw);
  if (body.requestId !== requestId) {
    return bad();
  }
  return {
    requestId,
    proposals: list(body.proposals).map(parseProposal),
    promotions: list(body.promotions).map(parsePromotion),
    transport: list(body.transport).map(parseTransport),
    usage: parseUsage(body.usage),
  };
}

export function parseDiscoverAssistResponse(raw: unknown, requestId: string): AiDiscoverAssistResponse {
  const body = record(raw);
  if (body.requestId !== requestId) {
    return bad();
  }
  return {
    requestId,
    results: list(body.results).map((item) => {
      const result = record(item);
      return { mapId: text(result.mapId), score: finite(result.score), reason: text(result.reason) };
    }),
    usage: parseUsage(body.usage),
  };
}
