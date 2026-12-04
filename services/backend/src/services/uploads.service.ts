// Stores and reads map images: checks the file signature and size, enforces the map quota, and writes files under UPLOAD_DIR with server-generated names (24.24.8).
import { Inject, Injectable } from "@nestjs/common";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { nowIso } from "../common/time";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { DATABASE, Database } from "../db/database";
import { parseMultipart } from "../uploads/multipart";
import { ImageInfo, inspectImage } from "../uploads/image";
import { UPLOAD_SETTINGS, UploadSettings } from "../uploads/upload-settings";

const STORAGE_KEY = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

interface UploadRow {
  id: string;
  map_id: string;
  storage_key: string;
  width: number;
  height: number;
  bytes: number;
  created_at: string;
}

@Injectable()
export class UploadsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(UPLOAD_SETTINGS) private readonly settings: UploadSettings,
  ) {}

  async store(mapId: string, body: Buffer, contentType: string | undefined): Promise<Record<string, unknown>> {
    const file = parseMultipart(body, contentType).find((part) => part.name === "file");
    if (file === undefined) {
      throw errors.validation("The upload needs a file field.");
    }
    if (file.data.length > this.settings.maxBytes) {
      throw errors.tooLarge("The image is larger than the upload limit.");
    }
    const image = inspectImage(file.data);
    if (image === null) {
      throw errors.validation("The file is not a JPEG, PNG, or WebP image.");
    }
    const id = newId();
    const storageKey = `${id}.${image.extension}`;
    const createdAt = nowIso();
    await this.persist({ id, mapId, storageKey, createdAt, image, bytes: file.data });
    return { id, mapId, width: image.width, height: image.height, bytes: file.data.length, createdAt };
  }

  async read(mapId: string, uploadId: string): Promise<{ bytes: Buffer; contentType: string }> {
    const row = await this.db.one<UploadRow>(
      "SELECT id, map_id, storage_key, width, height, bytes, created_at FROM uploads WHERE id = $1 AND map_id = $2 AND trashed_at IS NULL",
      [uploadId, mapId],
    );
    if (!row || !STORAGE_KEY.test(row.storage_key)) {
      throw errors.notFound("The image was not found.");
    }
    const extension = row.storage_key.slice(row.storage_key.lastIndexOf(".") + 1);
    const bytes = await readFile(join(this.settings.dir, row.storage_key)).catch((error: unknown) => {
      if (isMissingFile(error)) {
        throw errors.notFound("The image was not found.");
      }
      throw error;
    });
    return { bytes, contentType: CONTENT_TYPES[extension] ?? "application/octet-stream" };
  }

  private async persist(upload: {
    id: string;
    mapId: string;
    storageKey: string;
    createdAt: string;
    image: ImageInfo;
    bytes: Buffer;
  }): Promise<void> {
    const path = join(this.settings.dir, upload.storageKey);
    const size = upload.bytes.length;
    const state = { written: false };
    try {
      await mkdir(this.settings.dir, { recursive: true });
      await this.db.transaction(async (tx) => {
        const changed = await tx.run(
          "UPDATE maps SET storage_bytes_used = storage_bytes_used + $1 WHERE id = $2 AND storage_bytes_used + $1 <= $3",
          [size, upload.mapId, this.config.defaultQuotaBytes],
        );
        if (changed === 0) {
          throw errors.conflict("QUOTA_FULL", "This map has no storage left for new images.");
        }
        await writeFile(path, upload.bytes, { flag: "wx" });
        state.written = true;
        await tx.run(
          "INSERT INTO uploads (id, map_id, storage_key, width, height, bytes, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
          [upload.id, upload.mapId, upload.storageKey, upload.image.width, upload.image.height, size, upload.createdAt],
        );
      });
    } catch (error) {
      if (state.written) {
        await unlink(path).catch(() => undefined);
      }
      throw error;
    }
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
