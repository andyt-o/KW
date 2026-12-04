// Upload settings (UPLOAD_DIR, UPLOAD_MAX_BYTES) parsed from the environment and provided as UPLOAD_SETTINGS to the uploads service.
import { resolve } from "node:path";

export const UPLOAD_SETTINGS = "UPLOAD_SETTINGS";
export const DEFAULT_UPLOAD_DIR = ".data/uploads";
export const DEFAULT_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const UPLOAD_BODY_LIMIT = MAX_UPLOAD_BYTES + 64 * 1024;

export interface UploadSettings {
  dir: string;
  maxBytes: number;
}

export function uploadSettingsFrom(read: (key: string) => string | undefined): UploadSettings {
  const dir = read("UPLOAD_DIR")?.trim() || DEFAULT_UPLOAD_DIR;
  const raw = read("UPLOAD_MAX_BYTES")?.trim();
  const maxBytes = raw ? Number(raw) : DEFAULT_UPLOAD_MAX_BYTES;
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_UPLOAD_BYTES) {
    throw new Error(`UPLOAD_MAX_BYTES must be an integer from 1 to ${String(MAX_UPLOAD_BYTES)}.`);
  }
  return { dir: resolve(dir), maxBytes };
}
