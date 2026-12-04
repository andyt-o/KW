// Unit tests for the upload magic-byte check: JPEG, PNG and WebP headers are accepted with their dimensions, and other or malformed bytes are refused.
import { describe, expect, it } from "vitest";
import { inspectImage } from "./image";

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  bytes[24] = 8;
  bytes[25] = 6;
  return bytes;
}

function jpeg(width: number, height: number): Buffer {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x00, 0x00, 0x00, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]);
}

function webpVp8x(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "latin1");
  bytes.write("WEBP", 8, "latin1");
  bytes.write("VP8X", 12, "latin1");
  bytes.writeUInt32LE(10, 16);
  bytes.writeUIntLE(width - 1, 24, 3);
  bytes.writeUIntLE(height - 1, 27, 3);
  return bytes;
}

function webpLossy(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "latin1");
  bytes.write("WEBP", 8, "latin1");
  bytes.write("VP8 ", 12, "latin1");
  bytes.writeUInt32LE(14, 16);
  bytes[23] = 0x9d;
  bytes[24] = 0x01;
  bytes[25] = 0x2a;
  bytes.writeUInt16LE(width, 26);
  bytes.writeUInt16LE(height, 28);
  return bytes;
}

function webpLossless(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "latin1");
  bytes.write("WEBP", 8, "latin1");
  bytes.write("VP8L", 12, "latin1");
  bytes.writeUInt32LE(10, 16);
  bytes[20] = 0x2f;
  bytes.writeUInt32LE(((height - 1) << 14) | (width - 1), 21);
  return bytes;
}

describe("inspectImage", () => {
  it("reads the dimensions of a PNG from its IHDR chunk", () => {
    expect(inspectImage(png(4, 3))).toMatchObject({ format: "png", width: 4, height: 3, extension: "png", contentType: "image/png" });
  });

  it("reads the dimensions of a JPEG from its start-of-frame marker", () => {
    expect(inspectImage(jpeg(640, 480))).toMatchObject({ format: "jpeg", width: 640, height: 480, extension: "jpg", contentType: "image/jpeg" });
  });

  it("reads the dimensions of extended, lossy and lossless WebP files", () => {
    expect(inspectImage(webpVp8x(1000, 500))).toMatchObject({ format: "webp", width: 1000, height: 500, extension: "webp" });
    expect(inspectImage(webpLossy(320, 240))).toMatchObject({ format: "webp", width: 320, height: 240 });
    expect(inspectImage(webpLossless(64, 32))).toMatchObject({ format: "webp", width: 64, height: 32 });
  });

  it("refuses a GIF, which is not an accepted format", () => {
    const gif = Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.alloc(24)]);
    expect(inspectImage(gif)).toBeNull();
  });

  it("refuses a PNG signature without an IHDR chunk", () => {
    const bytes = png(4, 3);
    bytes.write("IDAT", 12, "latin1");
    expect(inspectImage(bytes)).toBeNull();
  });

  it("refuses a PNG that is cut short of its header", () => {
    expect(inspectImage(png(4, 3).subarray(0, 20))).toBeNull();
  });

  it("refuses an image that declares a zero dimension", () => {
    expect(inspectImage(png(0, 3))).toBeNull();
    expect(inspectImage(jpeg(640, 0))).toBeNull();
  });

  it("refuses a JPEG without a start-of-frame marker", () => {
    const noFrame = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9]);
    expect(inspectImage(noFrame)).toBeNull();
  });

  it("refuses arbitrary bytes", () => {
    expect(inspectImage(Buffer.from("just some text, not an image at all, padded out to length", "utf8"))).toBeNull();
  });
});
