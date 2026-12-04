// Minimal request and reply shapes used by guards, cookies, and controllers, so the code does not import fastify directly.
import type { Caller } from "../auth/access";

export interface HttpRequest {
  readonly method: string;
  readonly headers: {
    cookie?: string;
    "content-type"?: string;
    "user-agent"?: string;
    "x-waytogether-client"?: string;
    "stripe-signature"?: string;
  };
  readonly ip: string;
  readonly params: Record<string, string | undefined>;
  readonly body?: unknown;
  rawBody?: Buffer;
  caller?: Caller;
}

export interface HttpReply {
  header(name: string, value: string): HttpReply;
  status(code: number): HttpReply;
  send(body?: unknown): HttpReply;
}
