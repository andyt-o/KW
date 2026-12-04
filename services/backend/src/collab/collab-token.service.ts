// Issues short-lived signed tokens that let a member's browser join a map's Hocuspocus document, read-only unless the member can edit the plan.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { errors } from "../common/errors";
import { signPayload } from "../common/signed-payload";
import { isoAfterMinutes } from "../common/time";
import { MapAccessService } from "../services/map-access.service";

export const COLLAB_TOKEN_TTL_MINUTES = 10;
export const COLLAB_DOCUMENT_PREFIX = "map:";

@Injectable()
export class CollabTokenService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: MapAccessService,
  ) {}

  async issue(caller: Caller, mapId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    if (access.userId === null || access.permissions === null) {
      throw errors.unauthenticated();
    }
    const expiresAt = isoAfterMinutes(COLLAB_TOKEN_TTL_MINUTES);
    const token = signPayload(
      {
        mapId,
        userId: access.userId,
        exp: Math.floor(Date.parse(expiresAt) / 1000),
      },
      this.config.appSecret,
    );
    return {
      token,
      url: this.config.collabPublicUrl,
      documentName: `${COLLAB_DOCUMENT_PREFIX}${mapId}`,
      readOnly: !access.permissions.canEditPlan,
      expiresAt,
    };
  }
}
