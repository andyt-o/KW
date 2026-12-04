// Tests the Hocuspocus collaboration server over real WebSocket connections on an ephemeral port: auth scope, read-only enforcement, and snapshot persistence.
import type { Server } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import * as Y from "yjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MapAccessService } from "../services/map-access.service";
import type { AppConfig } from "../config/config";
import { parseConfig } from "../config/config";
import { SqliteDatabase } from "../db/sqlite.database";
import type { Database } from "../db/database";
import { signPayload } from "../common/signed-payload";
import { CollabServer } from "./collab.server";
import { COLLAB_DOCUMENT_PREFIX } from "./collab-token.service";

const SECRET = "collab-test-secret-with-more-than-32-characters";
const MAP_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const EDITOR_ID = "aaaaaaaa-0000-4000-8000-000000000002";
const VIEWER_ID = "aaaaaaaa-0000-4000-8000-000000000003";
const OUTSIDER_ID = "aaaaaaaa-0000-4000-8000-000000000004";
const DOCUMENT = `${COLLAB_DOCUMENT_PREFIX}${MAP_ID}`;

const MESSAGE_SYNC = 0;
const MESSAGE_AUTH = 2;
const MESSAGE_SYNC_STATUS = 8;
const SYNC_UPDATE = 2;
const AUTH_PERMISSION_DENIED = 1;
const AUTH_AUTHENTICATED = 2;

class Writer {
  private readonly bytes: number[] = [];

  varUint(value: number): this {
    let rest = value;
    while (rest >= 0x80) {
      this.bytes.push((rest & 0x7f) | 0x80);
      rest = Math.floor(rest / 0x80);
    }
    this.bytes.push(rest);
    return this;
  }

  varString(value: string): this {
    const encoded = Buffer.from(value, "utf8");
    this.varUint(encoded.length);
    this.bytes.push(...encoded);
    return this;
  }

  varBytes(value: Uint8Array): this {
    this.varUint(value.length);
    this.bytes.push(...value);
    return this;
  }

  toBuffer(): Buffer {
    return Buffer.from(this.bytes);
  }
}

class Reader {
  private position = 0;

  constructor(private readonly buffer: Buffer) {}

  varUint(): number {
    let result = 0;
    let shift = 0;
    for (;;) {
      if (this.position >= this.buffer.length) {
        throw new Error("truncated message");
      }
      const byte = this.buffer[this.position];
      this.position += 1;
      result += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) {
        return result;
      }
      shift += 7;
    }
  }

  varString(): string {
    const length = this.varUint();
    const value = this.buffer.subarray(this.position, this.position + length).toString("utf8");
    this.position += length;
    return value;
  }
}

function authMessage(token: string): Buffer {
  return new Writer().varString(DOCUMENT).varUint(MESSAGE_AUTH).varUint(0).varString(token).toBuffer();
}

function updateMessage(update: Uint8Array): Buffer {
  return new Writer().varString(DOCUMENT).varUint(MESSAGE_SYNC).varUint(SYNC_UPDATE).varBytes(update).toBuffer();
}

function tokenFor(userId: string, secret = SECRET): string {
  return signPayload({ mapId: MAP_ID, userId, exp: Math.floor(Date.now() / 1000) + 600 }, secret);
}

interface Session {
  socket: WebSocket;
  messages: Buffer[];
}

function connect(url: string): Promise<Session> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    const messages: Buffer[] = [];
    socket.addEventListener("message", (event: MessageEvent<ArrayBuffer>) => {
      messages.push(Buffer.from(event.data));
    });
    socket.addEventListener("open", () => { resolve({ socket, messages }); });
    socket.addEventListener("error", () => { reject(new Error("socket error")); });
  });
}

async function waitFor<T>(read: () => T | undefined, timeoutMs = 5000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error("timed out");
    }
    await new Promise((done) => setTimeout(done, 20));
  }
}

function authReply(messages: Buffer[]): { scope: string } | { denied: true } | undefined {
  for (const message of messages) {
    const reader = new Reader(message);
    reader.varString();
    if (reader.varUint() !== MESSAGE_AUTH) {
      continue;
    }
    const kind = reader.varUint();
    if (kind === AUTH_AUTHENTICATED) {
      return { scope: reader.varString() };
    }
    if (kind === AUTH_PERMISSION_DENIED) {
      return { denied: true };
    }
  }
  return undefined;
}

function syncStatusCount(messages: Buffer[]): number {
  return messages.filter((message) => {
    const reader = new Reader(message);
    reader.varString();
    return reader.varUint() === MESSAGE_SYNC_STATUS;
  }).length;
}

describe("CollabServer", () => {
  let db: Database;
  let http: Server;
  let collab: CollabServer;
  let config: AppConfig;
  let baseUrl: string;

  beforeAll(async () => {
    config = parseConfig((key) => (key === "APP_SECRET" ? SECRET : key === "NODE_ENV" ? "test" : undefined));
    db = SqliteDatabase.open(":memory:");
    await seed(db);
    collab = new CollabServer(db, config, new MapAccessService(db));
    http = createServer();
    collab.attach(http);
    await new Promise<void>((listening) => http.listen(0, "127.0.0.1", listening));
    const address = http.address() as AddressInfo;
    baseUrl = `ws://127.0.0.1:${String(address.port)}`;
  });

  afterAll(async () => {
    collab.onModuleDestroy();
    http.closeAllConnections();
    await new Promise<void>((closed) => http.close(() => { closed(); }));
    await db.close();
  });

  it("grants read-write to an editor and readonly to a viewer", async () => {
    const editor = await connect(`${baseUrl}/collab`);
    const viewer = await connect(`${baseUrl}/collab`);
    editor.socket.send(authMessage(tokenFor(EDITOR_ID)));
    viewer.socket.send(authMessage(tokenFor(VIEWER_ID)));

    expect(await waitFor(() => authReply(editor.messages))).toEqual({ scope: "read-write" });
    expect(await waitFor(() => authReply(viewer.messages))).toEqual({ scope: "readonly" });
    editor.socket.close();
    viewer.socket.close();
  });

  it("denies a token for a user who is not a member", async () => {
    const outsider = await connect(`${baseUrl}/collab`);
    outsider.socket.send(authMessage(tokenFor(OUTSIDER_ID)));

    expect(await waitFor(() => authReply(outsider.messages))).toEqual({ denied: true });
    outsider.socket.close();
  });

  it("denies a token signed with another secret", async () => {
    const forged = await connect(`${baseUrl}/collab`);
    forged.socket.send(authMessage(tokenFor(EDITOR_ID, "another-secret-that-is-long-enough-1234")));

    expect(await waitFor(() => authReply(forged.messages))).toEqual({ denied: true });
    forged.socket.close();
  });

  it("refuses a connection on a path other than /collab", async () => {
    const outcome = await new Promise<string>((resolve) => {
      const socket = new WebSocket(`${baseUrl}/other`);
      socket.addEventListener("open", () => {
        socket.close();
        resolve("opened");
      });
      socket.addEventListener("error", () => { resolve("refused"); });
      socket.addEventListener("close", () => { resolve("refused"); });
    });
    expect(outcome).toBe("refused");
  });

  it("ignores updates from a read-only connection and persists updates from an editor", async () => {
    const viewer = await connect(`${baseUrl}/collab`);
    viewer.socket.send(authMessage(tokenFor(VIEWER_ID)));
    await waitFor(() => authReply(viewer.messages));

    const forbidden = new Y.Doc();
    forbidden.getText("plan").insert(0, "viewer-text");
    viewer.socket.send(updateMessage(Y.encodeStateAsUpdate(forbidden)));
    await waitFor(() => (syncStatusCount(viewer.messages) > 0 ? true : undefined));
    viewer.socket.close();

    const editor = await connect(`${baseUrl}/collab`);
    editor.socket.send(authMessage(tokenFor(EDITOR_ID)));
    await waitFor(() => authReply(editor.messages));
    const allowed = new Y.Doc();
    allowed.getText("plan").insert(0, "editor-text");
    editor.socket.send(updateMessage(Y.encodeStateAsUpdate(allowed)));
    await waitFor(() => (syncStatusCount(editor.messages) > 0 ? true : undefined));
    editor.socket.close();

    const stored = await waitForSnapshot(db);
    const restored = new Y.Doc();
    Y.applyUpdate(restored, stored);
    const text = restored.getText("plan").toJSON();
    expect(text).toContain("editor-text");
    expect(text).not.toContain("viewer-text");
  });
});

async function waitForSnapshot(db: Database, timeoutMs = 15000): Promise<Uint8Array> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const row = await db.one<{ state: Uint8Array }>(
      "SELECT state FROM document_snapshots WHERE map_id = $1 ORDER BY seq DESC LIMIT 1",
      [MAP_ID],
    );
    if (row) {
      return row.state;
    }
    if (Date.now() > deadline) {
      throw new Error("no snapshot was stored");
    }
    await new Promise((done) => setTimeout(done, 100));
  }
}

async function seed(db: Database): Promise<void> {
  const now = "2025-01-01T00:00:00.000Z";
  for (const [id, email] of [
    [OWNER_ID, "owner@example.test"],
    [EDITOR_ID, "editor@example.test"],
    [VIEWER_ID, "viewer@example.test"],
    [OUTSIDER_ID, "outsider@example.test"],
  ] as const) {
    await db.run("INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)", [
      id,
      id.slice(-12),
      email,
      now,
    ]);
  }
  await db.run("INSERT INTO maps (id, name, owner_user_id, created_at) VALUES ($1, 'Collab test', $2, $3)", [
    MAP_ID,
    OWNER_ID,
    now,
  ]);
  await db.run(
    "INSERT INTO map_roles (id, map_id, name, can_view, can_edit_plan) VALUES ('editor-role', $1, 'Editor', 1, 1)",
    [MAP_ID],
  );
  await db.run("INSERT INTO map_roles (id, map_id, name, can_view) VALUES ('viewer-role', $1, 'Viewer', 1)", [MAP_ID]);
  await db.run("INSERT INTO map_members (map_id, user_id, map_role_id, joined_at) VALUES ($1, $2, 'editor-role', $3)", [
    MAP_ID,
    EDITOR_ID,
    now,
  ]);
  await db.run("INSERT INTO map_members (map_id, user_id, map_role_id, joined_at) VALUES ($1, $2, 'viewer-role', $3)", [
    MAP_ID,
    VIEWER_ID,
    now,
  ]);
}
