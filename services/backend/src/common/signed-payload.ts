// HMAC-SHA256 signing for short-lived JSON payloads such as geocode candidates and collaboration tokens.
import { createHmac, timingSafeEqual } from "node:crypto";

function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function signPayload(payload: Record<string, unknown>, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function verifyPayload(token: string, secret: string): Record<string, unknown> | null {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) {
    return null;
  }
  const body = token.slice(0, separator);
  const given = Buffer.from(token.slice(separator + 1), "utf8");
  const expected = Buffer.from(sign(body, secret), "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  const parsed: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
}
