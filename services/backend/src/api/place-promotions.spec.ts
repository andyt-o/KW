// HTTP tests for place promotions: activeOnly defaults to true and keeps only promotions whose validity window contains now.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isoAfterDays, isoBeforeMinutes } from "../common/time";
import type { Harness, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

interface Seed {
  title: string;
  validFrom: string | null;
  validTo: string | null;
}

const SEEDS: Seed[] = [
  { title: "running now", validFrom: isoBeforeMinutes(24 * 60), validTo: isoAfterDays(1) },
  { title: "open ended", validFrom: null, validTo: null },
  { title: "already ended", validFrom: null, validTo: isoBeforeMinutes(60) },
  { title: "starts tomorrow", validFrom: isoAfterDays(1), validTo: null },
];

describe("place promotions activeOnly", () => {
  let h: Harness;
  let owner: Session;
  let placeId: string;

  beforeEach(async () => {
    h = await createHarness();
    owner = await createUser(h, "promo-owner@example.com", "promo_owner");
    const geo = await call(h, "GET", `/geocode?q=${encodeURIComponent("Promo Square")}`, { cookies: owner.cookies });
    const [first] = geo.body.results as { candidateToken: string }[];
    const place = await call(h, "POST", "/places", { body: { candidateToken: first.candidateToken }, cookies: owner.cookies });
    expect(place.status).toBe(201);
    placeId = place.body.id as string;
    for (const seed of SEEDS) {
      await h.db.run(
        `INSERT INTO promotions (id, place_id, title, url, valid_from, valid_to, source_type, source_ref)
         VALUES ($1, $2, $3, NULL, $4, $5, 'user_feed', NULL)`,
        [randomUUID(), placeId, seed.title, seed.validFrom, seed.validTo],
      );
    }
  });

  afterEach(async () => {
    await h.close();
  });

  async function titlesFor(query: string): Promise<{ status: number; titles: string[] }> {
    const reply = await call(h, "GET", `/places/${placeId}/promotions${query}`, { cookies: owner.cookies });
    const items = (reply.body.items ?? []) as { title: string }[];
    return { status: reply.status, titles: items.map((item) => item.title).sort() };
  }

  it("returns only promotions whose window contains now when activeOnly is omitted", async () => {
    expect(await titlesFor("")).toEqual({ status: 200, titles: ["open ended", "running now"] });
  });

  it("returns only active promotions when activeOnly is true", async () => {
    expect(await titlesFor("?activeOnly=true")).toEqual({ status: 200, titles: ["open ended", "running now"] });
  });

  it("returns every promotion when activeOnly is false", async () => {
    expect(await titlesFor("?activeOnly=false")).toEqual({
      status: 200,
      titles: ["already ended", "open ended", "running now", "starts tomorrow"],
    });
  });

  it("rejects a non-boolean activeOnly with a validation error", async () => {
    const reply = await call(h, "GET", `/places/${placeId}/promotions?activeOnly=maybe`, { cookies: owner.cookies });
    expect(reply.status).toBe(422);
  });
});
