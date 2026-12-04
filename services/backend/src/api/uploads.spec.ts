// HTTP tests for map image uploads: magic-byte acceptance, per-file and per-map limits, server-generated storage names, and trash visibility.
import { readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Harness, Session } from "../test-support/harness";
import { call, callRaw, createHarness, createUser } from "../test-support/harness";

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();
const BOUNDARY = "wtUploadBoundary";

interface Part {
  name: string;
  filename?: string;
  data: Buffer;
}

function multipart(parts: Part[]): { body: Buffer; contentType: string } {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    const filename = part.filename === undefined ? "" : `; filename="${part.filename}"`;
    chunks.push(Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="${part.name}"${filename}\r\nContent-Type: application/octet-stream\r\n\r\n`, "latin1"));
    chunks.push(part.data);
    chunks.push(Buffer.from("\r\n", "latin1"));
  }
  chunks.push(Buffer.from(`--${BOUNDARY}--\r\n`, "latin1"));
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${BOUNDARY}` };
}

function pngBytes(width: number, height: number, padTo = 0): Buffer {
  const bytes = Buffer.alloc(Math.max(33, padTo));
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function gifBytes(): Buffer {
  return Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.alloc(40)]);
}

async function upload(h: Harness, mapId: string, session: Session, parts: Part[]): Promise<{ status: number; body: Record<string, unknown> }> {
  const multi = multipart(parts);
  return callRaw(h, "POST", `/maps/${mapId}/uploads`, { body: multi.body, contentType: multi.contentType, cookies: session.cookies });
}

async function fetchImage(h: Harness, mapId: string, uploadId: string, session: Session): Promise<{ status: number; type: string; bytes: Buffer }> {
  const cookie = Object.entries(session.cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  const res = await h.app.getHttpAdapter().getInstance().inject({
    method: "GET",
    url: `/v1/maps/${mapId}/uploads/${uploadId}`,
    headers: { cookie, "x-waytogether-client": "web" },
  });
  return { status: res.statusCode, type: typeof res.headers["content-type"] === "string" ? res.headers["content-type"] : "", bytes: res.rawPayload };
}

describe("map uploads", () => {
  let h: Harness;
  let owner: Session;
  let mapId: string;

  beforeEach(async () => {
    h = await createHarness({ uploadMaxBytes: 4096 });
    owner = await createUser(h, "upload-owner@example.com", "upload_owner");
    const created = await call(h, "POST", "/maps", { body: { name: "Photos" }, cookies: owner.cookies });
    expect(created.status).toBe(201);
    mapId = created.body.id as string;
  });

  afterEach(async () => {
    await h.close();
  });

  it("stores a PNG under a server-generated name and returns its dimensions", async () => {
    const reply = await upload(h, mapId, owner, [{ name: "file", filename: "../../etc/passwd.png", data: pngBytes(4, 3) }]);
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ mapId, width: 4, height: 3, bytes: 33 });
    const id = reply.body.id as string;
    expect(readdirSync(h.uploadDir)).toEqual([`${id}.png`]);

    const image = await fetchImage(h, mapId, id, owner);
    expect(image.status).toBe(200);
    expect(image.type).toBe("image/png");
    expect(image.bytes.equals(pngBytes(4, 3))).toBe(true);
  });

  it("refuses a GIF with 422 and writes nothing", async () => {
    const reply = await upload(h, mapId, owner, [{ name: "file", filename: "anim.gif", data: gifBytes() }]);
    expect(reply.status).toBe(422);
    expect(readdirSync(h.uploadDir)).toEqual([]);
  });

  it("refuses an upload without a file field", async () => {
    const reply = await upload(h, mapId, owner, [{ name: "caption", data: Buffer.from("hi") }]);
    expect(reply.status).toBe(422);
  });

  it("refuses a file over the per-file limit with 413", async () => {
    const reply = await upload(h, mapId, owner, [{ name: "file", filename: "big.png", data: pngBytes(4, 3, 5000) }]);
    expect(reply.status).toBe(413);
    expect(reply.body.error).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    expect(readdirSync(h.uploadDir)).toEqual([]);
  });

  it("refuses an upload when the map quota has no room, and writes nothing", async () => {
    await h.db.run("UPDATE maps SET storage_bytes_used = $1 WHERE id = $2", [h.config.defaultQuotaBytes - 10, mapId]);
    const reply = await upload(h, mapId, owner, [{ name: "file", filename: "a.png", data: pngBytes(4, 3) }]);
    expect(reply.status).toBe(409);
    expect(reply.body.error).toMatchObject({ code: "QUOTA_FULL" });
    expect(readdirSync(h.uploadDir)).toEqual([]);
  });

  it("hides an upload from reads once it is in trash", async () => {
    const reply = await upload(h, mapId, owner, [{ name: "file", filename: "a.png", data: pngBytes(4, 3) }]);
    const id = reply.body.id as string;
    await h.db.run("UPDATE uploads SET trashed_at = $1 WHERE id = $2", [new Date().toISOString(), id]);

    const image = await fetchImage(h, mapId, id, owner);
    expect(image.status).toBe(404);
  });

  it("restores a trashed upload for an editor and serves it again", async () => {
    const reply = await upload(h, mapId, owner, [{ name: "file", filename: "a.png", data: pngBytes(4, 3) }]);
    const id = reply.body.id as string;
    const trashId = randomUUID();
    await h.db.run("UPDATE uploads SET trashed_at = $1 WHERE id = $2", [new Date().toISOString(), id]);
    await h.db.run(
      `INSERT INTO trash_items (id, map_id, item_type, item_ref, payload, size_bytes, trashed_at, purge_at)
       VALUES ($1, $2, 'upload', $3, NULL, 33, $4, $5)`,
      [trashId, mapId, id, new Date().toISOString(), FUTURE],
    );

    const restored = await call(h, "POST", `/maps/${mapId}/trash/${trashId}/restore`, { cookies: owner.cookies });
    expect(restored.status).toBe(200);
    expect(restored.body).toEqual({ itemType: "upload", itemRef: id });
    expect((await fetchImage(h, mapId, id, owner)).status).toBe(200);
  });
});
