// Resolves the session or map access cookie into a Caller and issues or revokes those credentials.
import { Inject, Injectable } from "@nestjs/common";
import type { HttpRequest } from "../common/http";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { DATABASE, Database } from "../db/database";
import { newId } from "../common/ids";
import { isoAfterDays, nowIso } from "../common/time";
import { ANONYMOUS_CALLER, Caller } from "./access";
import { MAP_COOKIE, readCookie, SESSION_COOKIE } from "./cookies";
import { hashToken, newToken } from "./tokens";

export interface IssuedToken {
  token: string;
  maxAgeSeconds: number;
}

@Injectable()
export class CallerService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async resolve(request: HttpRequest): Promise<Caller> {
    const session = readCookie(request, SESSION_COOKIE);
    if (session) {
      const userId = await this.userForSession(session);
      if (userId) {
        return { userId, source: "session", boundMapId: null };
      }
    }
    const mapToken = readCookie(request, MAP_COOKIE);
    if (mapToken) {
      const bound = await this.userForMapToken(mapToken);
      if (bound) {
        return { userId: bound.userId, source: "map", boundMapId: bound.mapId };
      }
    }
    return ANONYMOUS_CALLER;
  }

  async createSession(userId: string, userAgent: string | undefined): Promise<IssuedToken> {
    const token = newToken();
    const now = nowIso();
    await this.db.run(
      "INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, user_agent) VALUES ($1, $2, $3, $4, $5, $4, $6)",
      [newId(), userId, hashToken(token), now, isoAfterDays(this.config.sessionTtlDays), userAgent ?? null],
    );
    return { token, maxAgeSeconds: this.config.sessionTtlDays * 86_400 };
  }

  async revokeSession(token: string): Promise<void> {
    await this.db.run("UPDATE sessions SET revoked_at = $1 WHERE token_hash = $2 AND revoked_at IS NULL", [
      nowIso(),
      hashToken(token),
    ]);
  }

  async createMapToken(mapId: string, userId: string): Promise<IssuedToken> {
    const token = newToken();
    const now = nowIso();
    await this.db.run(
      "INSERT INTO map_access_tokens (id, map_id, user_id, token_hash, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)",
      [newId(), mapId, userId, hashToken(token), now, isoAfterDays(this.config.sessionTtlDays)],
    );
    return { token, maxAgeSeconds: this.config.sessionTtlDays * 86_400 };
  }

  private async userForSession(token: string): Promise<string | null> {
    const row = await this.db.one<{ user_id: string }>(
      `SELECT s.user_id FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > $2 AND u.deleted_at IS NULL`,
      [hashToken(token), nowIso()],
    );
    return row?.user_id ?? null;
  }

  private async userForMapToken(token: string): Promise<{ userId: string; mapId: string } | null> {
    const row = await this.db.one<{ user_id: string; map_id: string }>(
      `SELECT t.user_id, t.map_id FROM map_access_tokens t
       WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND t.expires_at > $2`,
      [hashToken(token), nowIso()],
    );
    return row ? { userId: row.user_id, mapId: row.map_id } : null;
  }
}
