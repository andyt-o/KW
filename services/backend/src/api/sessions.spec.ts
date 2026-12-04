// HTTP tests for sign-in, session revocation, the CSRF header guard, and the shared error shape.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Harness } from "../test-support/harness";
import { call, createUser, createHarness, PASSWORD, signUp, TERMS_VERSION } from "../test-support/harness";

describe("sessions", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("issues a session cookie on sign-in and revokes it on sign-out", async () => {
    await signUp(h, "ana@example.com", "ana_01");
    const signedIn = await call(h, "POST", "/sessions", { body: { email: "ana@example.com", password: PASSWORD } });
    expect(signedIn.status).toBe(200);
    const cookies = { waytogether_session: signedIn.cookies.waytogether_session };
    expect(cookies.waytogether_session).toBeTruthy();

    const me = await call(h, "GET", "/me", { cookies });
    expect(me.status).toBe(200);

    const signedOut = await call(h, "DELETE", "/sessions/current", { cookies });
    expect(signedOut.status).toBe(204);

    const after = await call(h, "GET", "/me", { cookies });
    expect(after.status).toBe(401);
  });

  it("rejects a wrong password with INVALID_CREDENTIALS", async () => {
    await signUp(h, "ben@example.com", "ben_01");
    const reply = await call(h, "POST", "/sessions", { body: { email: "ben@example.com", password: "not-the-password" } });
    expect(reply.status).toBe(401);
    expect(reply.body.error).toMatchObject({ code: "INVALID_CREDENTIALS" });
  });

  it("rejects a state-changing request without the X-WayTogether-Client header", async () => {
    const session = await createUser(h, "cara@example.com", "cara_01");
    const reply = await h.app.getHttpAdapter().getInstance().inject({
      method: "POST",
      url: "/v1/maps",
      headers: { cookie: `waytogether_session=${session.cookies.waytogether_session}`, "content-type": "application/json" },
      payload: { name: "No header" },
    });
    expect(reply.statusCode).toBe(403);
    expect(JSON.parse(reply.body)).toEqual({
      error: { code: "FORBIDDEN", message: "The X-WayTogether-Client header must be web, ios, or android." },
    });
  });

  it.each(["web", "ios", "android"])("accepts a state-changing request from the %s client", async (client) => {
    const session = await createUser(h, `client-${client}@example.com`, `client_${client}`);
    const reply = await h.app.getHttpAdapter().getInstance().inject({
      method: "POST",
      url: "/v1/maps",
      headers: {
        cookie: `waytogether_session=${session.cookies.waytogether_session}`,
        "content-type": "application/json",
        "x-waytogether-client": client,
      },
      payload: { name: `Client ${client}` },
    });
    expect(reply.statusCode).toBe(201);
  });

  it("rejects an unknown X-WayTogether-Client value", async () => {
    const session = await createUser(h, "unknown-client@example.com", "unknown_client");
    const reply = await h.app.getHttpAdapter().getInstance().inject({
      method: "POST",
      url: "/v1/maps",
      headers: {
        cookie: `waytogether_session=${session.cookies.waytogether_session}`,
        "content-type": "application/json",
        "x-waytogether-client": "desktop",
      },
      payload: { name: "Desktop" },
    });
    expect(reply.statusCode).toBe(403);
    expect(JSON.parse(reply.body)).toMatchObject({ error: { code: "FORBIDDEN" } });
  });

  it("returns the shared error shape with only error.code and error.message", async () => {
    const reply = await call(h, "GET", "/maps");
    expect(reply.status).toBe(401);
    expect(Object.keys(reply.body)).toEqual(["error"]);
    expect(Object.keys(reply.body.error as object).sort()).toEqual(["code", "message"]);
    expect(reply.body.error).toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("returns 404 NOT_FOUND for an unknown map id", async () => {
    const session = await createUser(h, "dan@example.com", "dan_01");
    const reply = await call(h, "GET", "/maps/3f2c9a7e-1b4d-4c8e-9a6f-2d5e7b8c9d01", { cookies: session.cookies });
    expect(reply.status).toBe(404);
    expect(reply.body.error).toMatchObject({ code: "NOT_FOUND" });
  });

  it("issues a session cookie on sign-up so GET /me succeeds without a separate sign-in", async () => {
    const reply = await call(h, "POST", "/accounts", {
      body: { email: "eli@example.com", password: PASSWORD, username: "eli_01", acceptedTermsVersion: TERMS_VERSION },
    });
    expect(reply.status).toBe(201);
    const token = reply.cookies.waytogether_session;
    expect(token).toBeTruthy();

    const me = await call(h, "GET", "/me", { cookies: { waytogether_session: token } });
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: reply.body.id, username: "eli_01" });
  });
});
