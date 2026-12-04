// HTTP tests for route options: walk and vehicle store estimates from the router, and bus, train, and plane store no_estimate.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Harness, Json, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

async function stopFor(h: Harness, owner: Session, mapId: string, q: string): Promise<string> {
  const geo = await call(h, "GET", `/geocode?q=${encodeURIComponent(q)}`, { cookies: owner.cookies });
  expect(geo.status).toBe(200);
  const [first] = geo.body.results as { candidateToken: string }[];
  const place = await call(h, "POST", "/places", { body: { candidateToken: first.candidateToken }, cookies: owner.cookies });
  expect(place.status).toBe(201);
  const stop = await call(h, "POST", `/maps/${mapId}/stops`, { body: { placeId: place.body.id }, cookies: owner.cookies });
  expect(stop.status).toBe(201);
  return stop.body.id as string;
}

describe("route options by mode", () => {
  let h: Harness;
  let owner: Session;
  let mapId: string;
  let fromStopId: string;
  let toStopId: string;

  beforeEach(async () => {
    h = await createHarness();
    owner = await createUser(h, "route-owner@example.com", "route_owner");
    const map = await call(h, "POST", "/maps", { body: { name: "Routes" }, cookies: owner.cookies });
    mapId = map.body.id as string;
    fromStopId = await stopFor(h, owner, mapId, "Start Square");
    toStopId = await stopFor(h, owner, mapId, "End Square");
  });

  afterEach(async () => {
    await h.close();
  });

  it("returns estimates for walk and vehicle and no_estimate for bus, train, and plane", async () => {
    const reply = await call(h, "POST", `/maps/${mapId}/route-options`, {
      body: { fromStopId, toStopId, modes: ["walk", "vehicle", "bus", "train", "plane"] },
      cookies: owner.cookies,
    });
    expect(reply.status).toBe(201);
    const items = reply.body.items as Json[];

    expect(items.filter((item) => item.mode === "walk")).toEqual([
      expect.objectContaining({ status: "ok", durationSeconds: 600, distanceMeters: 800 }),
    ]);
    expect(items.filter((item) => item.mode === "vehicle")).toEqual([
      expect.objectContaining({ status: "ok", durationSeconds: 120, distanceMeters: 800 }),
    ]);
    for (const mode of ["bus", "train", "plane"]) {
      expect(items.filter((item) => item.mode === mode)).toEqual([
        expect.objectContaining({ status: "no_estimate", durationSeconds: null, distanceMeters: null, geometry: null }),
      ]);
    }
  });

  it("lists stored route geometry the same way the POST returns it", async () => {
    const created = await call(h, "POST", `/maps/${mapId}/route-options`, {
      body: { fromStopId, toStopId, modes: ["walk", "bus"] },
      cookies: owner.cookies,
    });
    expect(created.status).toBe(201);
    const posted = created.body.items as Json[];
    const walkLine = posted.find((item) => item.mode === "walk")?.geometry;
    expect(walkLine).toEqual({
      type: "LineString",
      coordinates: [
        [106.5, 10.5],
        [106.6, 10.6],
      ],
    });

    const listed = await call(h, "GET", `/maps/${mapId}/route-options`, { cookies: owner.cookies });
    expect(listed.status).toBe(200);
    const items = listed.body.items as Json[];
    expect(items.find((item) => item.mode === "walk")?.geometry).toEqual(walkLine);
    expect(items.find((item) => item.mode === "bus")).toEqual(expect.objectContaining({ status: "no_estimate", geometry: null }));
  });
});
