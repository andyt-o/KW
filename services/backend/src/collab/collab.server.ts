// Hocuspocus collaboration server on the /collab upgrade path of the Nest HTTP server; checks collab tokens and stores Yjs snapshots.
import type { Server as HttpServer, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import * as Y from "yjs";
import { Database as HocuspocusDatabase } from "@hocuspocus/extension-database";
import {
  fetchPayload,
  onAuthenticatePayload,
  Server as HocuspocusServer,
  storePayload,
} from "@hocuspocus/server";
import { Inject, Injectable, OnModuleDestroy } from "@nestjs/common";
import { Caller } from "../auth/access";
import { verifyPayload } from "../common/signed-payload";
import { nowIso } from "../common/time";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { DATABASE, Database } from "../db/database";
import { MapAccessService } from "../services/map-access.service";
import { COLLAB_DOCUMENT_PREFIX } from "./collab-token.service";

export const COLLAB_PATH = "/collab";
const MAP_ID_PATTERN = /^[0-9a-fA-F-]{36}$/;

interface CollabContext {
  userId: string;
  mapId: string;
}

@Injectable()
export class CollabServer implements OnModuleDestroy {
  private readonly server: HocuspocusServer;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: MapAccessService,
  ) {
    this.server = new HocuspocusServer({
      quiet: true,
      extensions: [
        new HocuspocusDatabase({
          fetch: (data: fetchPayload) => this.fetchState(data),
          store: (data: storePayload) => this.storeState(data),
        }),
      ],
      onAuthenticate: (data: onAuthenticatePayload) => this.authenticate(data),
    });
  }

  attach(httpServer: HttpServer): void {
    httpServer.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (pathOf(request) !== COLLAB_PATH) {
        socket.destroy();
        return;
      }
      this.server.webSocketServer.handleUpgrade(request, socket, head, (ws) => {
        this.server.hocuspocus.handleConnection(ws, request);
      });
    });
  }

  async applyUpdates(mapId: string, updates: Uint8Array[]): Promise<void> {
    const connection = await this.server.hocuspocus.openDirectConnection(`${COLLAB_DOCUMENT_PREFIX}${mapId}`);
    try {
      await connection.transact((document) => {
        for (const update of updates) {
          Y.applyUpdate(document, update);
        }
      });
    } finally {
      await connection.disconnect();
    }
  }

  onModuleDestroy(): void {
    this.server.webSocketServer.close();
  }

  private async authenticate(data: onAuthenticatePayload): Promise<CollabContext> {
    const claims = verifyPayload(data.token, this.config.appSecret);
    const mapId = claims ? stringClaim(claims, "mapId") : null;
    const userId = claims ? stringClaim(claims, "userId") : null;
    const exp = claims && typeof claims.exp === "number" ? claims.exp : 0;
    if (!mapId || !userId || exp * 1000 <= Date.now() || data.documentName !== `${COLLAB_DOCUMENT_PREFIX}${mapId}`) {
      throw new Error("The collaboration token is not valid for this document.");
    }
    const caller: Caller = { userId, source: "session", boundMapId: null };
    let canEditPlan: boolean;
    try {
      const access = await this.access.authorize(caller, mapId, "canView");
      canEditPlan = access.permissions?.canEditPlan === true;
    } catch {
      throw new Error("The collaboration token is not valid for this document.");
    }
    data.connectionConfig.readOnly = !canEditPlan;
    return { userId, mapId };
  }

  private async fetchState(data: fetchPayload): Promise<Uint8Array | null> {
    const mapId = mapIdOf(data.documentName);
    if (mapId === null) {
      return null;
    }
    const row = await this.db.one<{ state: Uint8Array }>(
      "SELECT state FROM document_snapshots WHERE map_id = $1 ORDER BY seq DESC LIMIT 1",
      [mapId],
    );
    return row ? row.state : null;
  }

  private async storeState(data: storePayload): Promise<void> {
    const mapId = mapIdOf(data.documentName);
    if (mapId === null) {
      throw new Error("The collaboration document name is not a map.");
    }
    await this.db.transaction(async (tx) => {
      const next = await tx.one<{ next: number | string }>(
        "SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM document_snapshots WHERE map_id = $1",
        [mapId],
      );
      await tx.run("INSERT INTO document_snapshots (map_id, seq, state, created_at) VALUES ($1, $2, $3, $4)", [
        mapId,
        Number(next?.next ?? 1),
        data.state,
        nowIso(),
      ]);
    });
  }
}

function pathOf(request: IncomingMessage): string {
  return new URL(request.url ?? "/", "http://localhost").pathname;
}

function mapIdOf(documentName: string): string | null {
  if (!documentName.startsWith(COLLAB_DOCUMENT_PREFIX)) {
    return null;
  }
  const mapId = documentName.slice(COLLAB_DOCUMENT_PREFIX.length);
  return MAP_ID_PATTERN.test(mapId) ? mapId : null;
}

function stringClaim(claims: Record<string, unknown>, key: string): string | null {
  const value = claims[key];
  return typeof value === "string" ? value : null;
}
