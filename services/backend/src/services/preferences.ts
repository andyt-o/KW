// Validates preference payloads and maps them to user_preferences columns; contract fields without a column use defaults.
import { errors } from "../common/errors";

export interface Preferences {
  theme: "notebook" | "professional";
  colorMode: "light" | "dark" | "system";
  accentColor: string;
  fontFamily: "fraunces-inter" | "system";
  zoomPercent: 90 | 100 | 110 | 125 | 150;
  textSize: "small" | "default" | "large";
  density: "comfortable" | "compact";
  planFormat: "paper" | "canvas";
  annotationStyle: "sticky" | "flat";
  showStickers: boolean;
  defaultAnnotationColor: string;
  mapStyleId: string | null;
  showMapLabels: boolean;
  routeLineStyle: "solid" | "dashed";
  reducedMotion: "on" | "off" | "system";
  highContrast: boolean;
  focusRing: "default" | "thick";
  locale: string;
  timeFormat: "12h" | "24h";
  dateOrder: "day_first" | "month_first";
  units: "metric" | "imperial";
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "notebook",
  colorMode: "light",
  accentColor: "preset-1",
  fontFamily: "fraunces-inter",
  zoomPercent: 100,
  textSize: "default",
  density: "comfortable",
  planFormat: "paper",
  annotationStyle: "sticky",
  showStickers: true,
  defaultAnnotationColor: "neutral",
  mapStyleId: null,
  showMapLabels: true,
  routeLineStyle: "solid",
  reducedMotion: "system",
  highContrast: false,
  focusRing: "default",
  locale: "system",
  timeFormat: "24h",
  dateOrder: "day_first",
  units: "metric",
};

const ENUMS: Record<string, readonly (string | number)[]> = {
  theme: ["notebook", "professional"],
  colorMode: ["light", "dark", "system"],
  accentColor: ["preset-1", "preset-2", "preset-3", "preset-4", "preset-5"],
  fontFamily: ["fraunces-inter", "system"],
  zoomPercent: [90, 100, 110, 125, 150],
  textSize: ["small", "default", "large"],
  density: ["comfortable", "compact"],
  planFormat: ["paper", "canvas"],
  annotationStyle: ["sticky", "flat"],
  defaultAnnotationColor: ["neutral", "pastel-yellow", "pastel-blue", "pastel-green", "pastel-pink", "pastel-purple"],
  routeLineStyle: ["solid", "dashed"],
  reducedMotion: ["on", "off", "system"],
  focusRing: ["default", "thick"],
  timeFormat: ["12h", "24h"],
  dateOrder: ["day_first", "month_first"],
  units: ["metric", "imperial"],
};

const BOOLEAN_FIELDS = ["showStickers", "showMapLabels", "highContrast"] as const;

export function parsePreferences(input: unknown): Preferences {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw errors.validation("The preferences must be an object.");
  }
  const body = input as Record<string, unknown>;
  const allowed = new Set(Object.keys(DEFAULT_PREFERENCES));
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) {
      throw errors.validation(`Unknown preference: ${key}.`);
    }
  }
  for (const key of Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[]) {
    if (!(key in body)) {
      throw errors.validation(`The preference ${key} is required.`);
    }
  }
  for (const field of BOOLEAN_FIELDS) {
    if (typeof body[field] !== "boolean") {
      throw errors.validation(`${field} must be true or false.`);
    }
  }
  for (const [field, allowedValues] of Object.entries(ENUMS)) {
    if (!allowedValues.some((value) => value === body[field])) {
      throw errors.validation(`${field} has an unsupported value.`);
    }
  }
  if (body.mapStyleId !== null && typeof body.mapStyleId !== "string") {
    throw errors.validation("mapStyleId must be a string or null.");
  }
  if (typeof body.locale !== "string" || body.locale.length === 0 || body.locale.length > 35) {
    throw errors.validation("locale must be a language tag.");
  }
  if (typeof body.defaultAnnotationColor !== "string" || typeof body.accentColor !== "string") {
    throw errors.validation("Colour preferences must be strings.");
  }
  return body as unknown as Preferences;
}

export interface PreferenceRow {
  theme: string;
  color_mode: string;
  zoom: number;
  text_size: string;
  density: string;
  map_style: string | null;
  reduced_motion: number | boolean;
  high_contrast: number | boolean;
  locale: string;
  date_format: string | null;
  units: string;
}

export function preferenceValues(prefs: Preferences): (string | number | boolean | null)[] {
  return [
    prefs.theme,
    prefs.colorMode,
    prefs.zoomPercent / 100,
    prefs.textSize,
    prefs.density,
    prefs.mapStyleId,
    prefs.reducedMotion === "on",
    prefs.highContrast,
    prefs.locale,
    prefs.dateOrder,
    prefs.units,
  ];
}

export function preferencesFromRow(row: PreferenceRow | undefined): Preferences {
  if (!row) {
    return { ...DEFAULT_PREFERENCES };
  }
  const zoomPercent = Math.round(row.zoom * 100);
  const dateOrder = row.date_format === "month_first" ? "month_first" : "day_first";
  return {
    ...DEFAULT_PREFERENCES,
    theme: row.theme === "professional" ? "professional" : "notebook",
    colorMode: row.color_mode === "dark" || row.color_mode === "system" ? row.color_mode : "light",
    zoomPercent: ENUMS.zoomPercent.includes(zoomPercent) ? (zoomPercent as Preferences["zoomPercent"]) : 100,
    textSize: row.text_size === "small" || row.text_size === "large" ? row.text_size : "default",
    density: row.density === "compact" ? "compact" : "comfortable",
    mapStyleId: row.map_style,
    reducedMotion: row.reduced_motion === true || row.reduced_motion === 1 ? "on" : "off",
    highContrast: row.high_contrast === true || row.high_contrast === 1,
    locale: row.locale,
    dateOrder,
    units: row.units === "imperial" ? "imperial" : "metric",
  };
}
