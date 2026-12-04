// Tests the offline test style list and its self-contained MapLibre JSON, used by GET /v1/map-styles in NODE_ENV=test.
import { describe, expect, it } from "vitest";
import { parseConfig } from "./config";
import { buildTestMapStyle } from "./test-map-style";
import { listMapStyles, TEST_STYLE_ID, TEST_STYLE_PATH } from "./map-styles";

const SECRET = "map-style-test-secret-with-more-than-32-characters";

function configFor(nodeEnv: string) {
  return parseConfig((key) => (key === "NODE_ENV" ? nodeEnv : key === "APP_SECRET" ? SECRET : undefined));
}

describe("listMapStyles", () => {
  it("lists only the backend-served offline style when NODE_ENV is test", () => {
    expect(listMapStyles(configFor("test"))).toEqual([
      { id: TEST_STYLE_ID, name: "Offline test", styleUrl: TEST_STYLE_PATH },
    ]);
  });

  it("keeps the configured provider styles outside test", () => {
    const config = configFor("development");
    expect(listMapStyles(config)).toEqual(config.mapStyles);
  });
});

describe("buildTestMapStyle", () => {
  it("is version 8 with an inline GeoJSON source and no external resources", () => {
    const style = buildTestMapStyle();
    const json = JSON.stringify(style);

    expect(style.version).toBe(8);
    expect(style.layers.length).toBeGreaterThan(0);
    expect(Object.keys(style.sources)).toEqual(["offline"]);
    expect(style.sources.offline.type).toBe("geojson");
    expect(style.sources.offline.data.features.map((feature) => feature.properties.kind).sort()).toEqual([
      "land",
      "land",
      "route",
      "water",
    ]);
    expect(json).not.toMatch(/https?:\/\//);
    expect(style).not.toHaveProperty("glyphs");
    expect(style).not.toHaveProperty("sprite");
  });
});
