// Tests the offline geocoder and router fixtures and that ProvidersModule binds them only when NODE_ENV=test.
import { Test } from "@nestjs/testing";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../config/config";
import { parseConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import type { Geocoder, Router } from "./base";
import { GEOCODER, ROUTER } from "./base";
import { FIXTURE_PROVIDER, FixtureGeocoder, FixtureRouter } from "./fixtures";
import { NominatimGeocoder } from "./nominatim";
import { OsrmRouter } from "./osrm";
import { ProvidersModule } from "./providers.module";

const PRODUCTION_SECRET = "production-secret-with-more-than-32-characters";
const LISBON = { latitude: 38.7223, longitude: -9.1393 };
const SINTRA = { latitude: 38.7969, longitude: -9.3907 };

async function bindingsFor(config: AppConfig): Promise<{ geocoder: Geocoder; router: Router }> {
  const moduleRef = await Test.createTestingModule({ imports: [ProvidersModule] })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .compile();
  const bindings = { geocoder: moduleRef.get<Geocoder>(GEOCODER), router: moduleRef.get<Router>(ROUTER) };
  await moduleRef.close();
  return bindings;
}

describe("ProvidersModule binding", () => {
  it("binds the offline fixtures when NODE_ENV is test", async () => {
    const config = parseConfig((key) => (key === "NODE_ENV" ? "test" : undefined));
    const { geocoder, router } = await bindingsFor(config);
    expect(geocoder).toBeInstanceOf(FixtureGeocoder);
    expect(router).toBeInstanceOf(FixtureRouter);
  });

  it("binds Nominatim and OSRM in development and production, never the fixtures", async () => {
    const development = await bindingsFor(parseConfig(() => undefined));
    expect(development.geocoder).toBeInstanceOf(NominatimGeocoder);
    expect(development.router).toBeInstanceOf(OsrmRouter);

    const production = await bindingsFor(
      parseConfig((key) =>
        key === "NODE_ENV" ? "production" : key === "APP_SECRET" ? PRODUCTION_SECRET : key === "AI_SERVICE_URL" ? "https://ai.example.com" : undefined,
      ),
    );
    expect(production.geocoder).toBeInstanceOf(NominatimGeocoder);
    expect(production.geocoder).not.toBeInstanceOf(FixtureGeocoder);
    expect(production.router).toBeInstanceOf(OsrmRouter);
    expect(production.router).not.toBeInstanceOf(FixtureRouter);
  });
});

describe("FixtureGeocoder", () => {
  const geocoder = new FixtureGeocoder();

  it("returns fixed Portugal coordinates for the known queries, ignoring case, accents, and spacing", async () => {
    const cases: [string, string, number, number][] = [
      ["Lisbon", "Lisbon", 38.7223, -9.1393],
      ["Belem Tower", "Belém Tower", 38.6916, -9.216],
      ["  belém   tower ", "Belém Tower", 38.6916, -9.216],
      ["Alfama", "Alfama", 38.7113, -9.129],
      ["Sintra", "Sintra", 38.7969, -9.3907],
    ];
    for (const [q, name, latitude, longitude] of cases) {
      const results = await geocoder.search({ q });
      expect(results).toEqual([
        {
          providerPlaceId: expect.stringMatching(/^fixture:/) as unknown,
          name,
          formatted: `${name}, Portugal`,
          countryCode: "PT",
          latitude,
          longitude,
        },
      ]);
    }
  });

  it("derives a deterministic point near Lisbon for any other query", async () => {
    const first = await geocoder.search({ q: "Nowhere Street 12" });
    const second = await geocoder.search({ q: "Nowhere Street 12" });
    const other = await geocoder.search({ q: "Somewhere Else" });
    expect(first).toHaveLength(1);
    expect(second).toEqual(first);
    expect(other[0]?.providerPlaceId).not.toBe(first[0]?.providerPlaceId);

    const [result] = first;
    expect(result).toMatchObject({ name: "Nowhere Street 12", countryCode: "PT" });
    expect(Math.abs(result.latitude - LISBON.latitude)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(result.longitude - LISBON.longitude)).toBeLessThanOrEqual(0.1);
  });
});

describe("FixtureRouter", () => {
  const router = new FixtureRouter();

  it("reports the fixture provider name", () => {
    expect(router.provider).toBe(FIXTURE_PROVIDER);
  });

  it("returns a straight line with haversine distance and a fixed speed per walk or vehicle", async () => {
    const walk = await router.route("walk", LISBON, SINTRA);
    const vehicle = await router.route("vehicle", LISBON, SINTRA);

    expect(walk.distanceMeters).toBeGreaterThan(23_000);
    expect(walk.distanceMeters).toBeLessThan(23_500);
    expect(vehicle.distanceMeters).toBe(walk.distanceMeters);
    expect(walk.durationSeconds).toBe(Math.round(walk.distanceMeters / 1.4));
    expect(vehicle.durationSeconds).toBe(Math.round(vehicle.distanceMeters / 13.9));
    expect(vehicle.durationSeconds).toBeLessThan(walk.durationSeconds);
    expect(walk.geometry).toEqual({
      type: "LineString",
      coordinates: [
        [LISBON.longitude, LISBON.latitude],
        [SINTRA.longitude, SINTRA.latitude],
      ],
    });
  });

  it("returns zero distance for identical endpoints", async () => {
    const same = await router.route("walk", LISBON, LISBON);
    expect(same).toMatchObject({ distanceMeters: 0, durationSeconds: 0 });
  });
});
