// Reads the request Cookie header and writes the session and map access cookies with contract attributes.
import type { HttpReply, HttpRequest } from "../common/http";

export const SESSION_COOKIE = "waytogether_session";
export const MAP_COOKIE = "waytogether_map_access";

export function readCookie(request: HttpRequest, name: string): string | undefined {
  const header = request.headers.cookie;
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

export function setCookie(
  reply: HttpReply,
  name: string,
  value: string,
  maxAgeSeconds: number,
  secure: boolean,
): void {
  void reply.header("Set-Cookie", cookieString(name, value, maxAgeSeconds, secure));
}

export function clearCookie(reply: HttpReply, name: string, secure: boolean): void {
  void reply.header("Set-Cookie", cookieString(name, "", 0, secure));
}

function cookieString(name: string, value: string, maxAgeSeconds: number, secure: boolean): string {
  const attributes = [`${name}=${value}`, "Path=/v1", "HttpOnly", "SameSite=Lax", `Max-Age=${String(maxAgeSeconds)}`];
  if (secure) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}
