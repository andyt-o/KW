// Bounded multipart/form-data reader for upload bodies; splits the buffered body into named parts without a third-party parser.
import { errors, type WayTogetherError } from "../common/errors";

export interface MultipartPart {
  name: string;
  filename: string | null;
  data: Buffer;
}

const MAX_PARTS = 4;
const MAX_HEADER_BYTES = 2048;
const MAX_BOUNDARY_LENGTH = 70;
const CRLF = Buffer.from("\r\n");
const HEADER_END = Buffer.from("\r\n\r\n");
const CLOSE_MARK = Buffer.from("--");

export function parseMultipart(body: Buffer, contentType: string | undefined): MultipartPart[] {
  const delimiter = Buffer.from(`--${boundaryOf(contentType)}`);
  const parts: MultipartPart[] = [];
  let cursor = body.indexOf(delimiter);
  if (cursor < 0) {
    throw malformed();
  }
  for (;;) {
    cursor += delimiter.length;
    const marker = body.subarray(cursor, cursor + 2);
    if (marker.equals(CLOSE_MARK)) {
      return parts;
    }
    if (!marker.equals(CRLF)) {
      throw malformed();
    }
    const start = cursor + 2;
    const next = body.indexOf(delimiter, start);
    if (next < start + 2) {
      throw malformed();
    }
    if (parts.length >= MAX_PARTS) {
      throw errors.validation("The upload has too many parts.");
    }
    parts.push(parsePart(body.subarray(start, next - 2)));
    cursor = next;
  }
}

function boundaryOf(contentType: string | undefined): string {
  if (contentType === undefined || !/^multipart\/form-data\b/i.test(contentType)) {
    throw malformed();
  }
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  if (boundary === undefined || boundary.length > MAX_BOUNDARY_LENGTH) {
    throw malformed();
  }
  return boundary;
}

function parsePart(raw: Buffer): MultipartPart {
  const headerEnd = raw.indexOf(HEADER_END);
  if (headerEnd < 0 || headerEnd > MAX_HEADER_BYTES) {
    throw malformed();
  }
  const headers = raw.subarray(0, headerEnd).toString("utf8");
  const disposition = /content-disposition:\s*form-data;([^\r\n]*)/i.exec(headers);
  const name = /(?:^|;)\s*name="([^"]*)"/i.exec(disposition?.[1] ?? "")?.[1];
  if (name === undefined) {
    throw malformed();
  }
  const filename = /filename="([^"]*)"/i.exec(disposition?.[1] ?? "")?.[1] ?? null;
  return { name, filename, data: raw.subarray(headerEnd + HEADER_END.length) };
}

function malformed(): WayTogetherError {
  return errors.validation("The upload is not valid multipart form data.");
}
