// Pure helpers that validate assist input and turn AI results into the public assist response shapes.
import { errors } from "../common/errors";
import type { AiDiscoverInterests, AiIntent, AiIntentKind, AiSource, AiStop, AiUsage } from "../providers/ai-service.contract";

const INTENT_KINDS: readonly AiIntentKind[] = ["suggest_places", "find_promotions", "find_transport"];
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;
const COUNTRY_CODE = /^[A-Za-z]{2}$/;
const MAX_SOURCES = 5;
const MAX_URL_LENGTH = 2048;

export interface IntentInput {
  kind: string;
  category?: string | null;
  city?: string | null;
  country?: string | null;
  near?: { latitude: number; longitude: number };
  dates?: { start: string; end: string };
  note?: string | null;
}

export interface InterestsInput {
  destination?: string | null;
  countryCode?: string | null;
  themes?: string[];
  note?: string | null;
}

export interface PublicUsage {
  toolCalls: number;
  webSearches: number;
  keySource: "waytogether";
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function cleanText(value: string | null | undefined, max: number): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length === 0 ? null : clip(trimmed, max);
}

function cleanCountry(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length === 0) {
    return null;
  }
  if (!COUNTRY_CODE.test(trimmed)) {
    throw errors.validation("Use a two-letter country code.");
  }
  return trimmed.toUpperCase();
}

function isCalendarDate(value: string): boolean {
  if (!CALENDAR_DATE.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function toAiIntent(input: IntentInput): AiIntent {
  const kind = INTENT_KINDS.find((item) => item === input.kind);
  if (kind === undefined) {
    throw errors.validation("Choose suggest_places, find_promotions, or find_transport.");
  }
  const category = cleanText(input.category, 60);
  if (kind === "suggest_places" && category === null) {
    throw errors.validation("Give a category to suggest places.");
  }
  const intent: AiIntent = {
    kind,
    category,
    city: cleanText(input.city, 120),
    country: cleanText(input.country, 120),
  };
  if (input.near) {
    intent.near = { latitude: round3(input.near.latitude), longitude: round3(input.near.longitude) };
  }
  if (input.dates) {
    const { start, end } = input.dates;
    if (!isCalendarDate(start) || !isCalendarDate(end)) {
      throw errors.validation("Use YYYY-MM-DD dates.");
    }
    if (start > end) {
      throw errors.validation("The travel start date is after the end date.");
    }
    intent.dates = { start, end };
  }
  const note = cleanText(input.note, 500);
  if (note !== null) {
    intent.note = note;
  }
  return intent;
}

export function toAiInterests(input: InterestsInput): AiDiscoverInterests {
  const interests: AiDiscoverInterests = {
    destination: cleanText(input.destination, 120),
    countryCode: cleanCountry(input.countryCode),
    themes: (input.themes ?? [])
      .map((theme) => theme.trim())
      .filter((theme) => theme.length > 0)
      .slice(0, 10)
      .map((theme) => clip(theme, 60)),
    note: cleanText(input.note, 500),
  };
  const hasSignal =
    interests.destination !== null || interests.countryCode !== null || interests.themes.length > 0 || interests.note !== null;
  if (!hasSignal) {
    throw errors.validation("Give a destination, a country, a theme, or a note.");
  }
  return interests;
}

export function localDate(scheduledAt: string | null, timezone: string | null): string | null {
  if (scheduledAt === null) {
    return null;
  }
  const instant = new Date(scheduledAt);
  if (Number.isNaN(instant.getTime())) {
    return null;
  }
  const options: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: timezone ?? "UTC" }).format(instant);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" }).format(instant);
  }
}

export function stopFor(name: string, latitude: number, longitude: number, scheduledAt: string | null, timezone: string | null): AiStop {
  return {
    name: clip(name, 200),
    latitude: round3(latitude),
    longitude: round3(longitude),
    date: localDate(scheduledAt, timezone),
  };
}

export function countryOf(address: unknown): string | null {
  const record = parseAddress(address);
  const code = record?.countryCode;
  return typeof code === "string" && COUNTRY_CODE.test(code) ? code.toUpperCase() : null;
}

function parseAddress(address: unknown): Record<string, unknown> | null {
  let value: unknown = address;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

// Most frequent country across a map's places; ties go to the first country seen.
export function dominantCountry(addresses: unknown[]): string | null {
  const counts = new Map<string, number>();
  for (const address of addresses) {
    const code = countryOf(address);
    if (code !== null) {
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [code, count] of counts) {
    if (count > bestCount) {
      best = code;
      bestCount = count;
    }
  }
  return best;
}

export function httpsUrl(value: string | null): string | null {
  if (value === null || value.length > MAX_URL_LENGTH) {
    return null;
  }
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export function sourcesView(sources: AiSource[]): { title: string; url: string; excerpt: string }[] {
  const views: { title: string; url: string; excerpt: string }[] = [];
  for (const source of sources) {
    const url = httpsUrl(source.url);
    if (url !== null) {
      views.push({ title: clip(source.title, 200), url, excerpt: clip(source.excerpt, 500) });
    }
    if (views.length === MAX_SOURCES) {
      break;
    }
  }
  return views;
}

export function publicUsage(usage: AiUsage): PublicUsage {
  return { toolCalls: usage.toolCalls, webSearches: usage.webSearches, keySource: usage.keySource };
}
