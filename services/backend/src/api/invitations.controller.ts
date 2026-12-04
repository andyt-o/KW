// HTTP routes for invitations, invitation acceptance and guest joins, join requests, and guest sessions.
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, Req, Res } from "@nestjs/common";
import { HttpReply, HttpRequest } from "../common/http";
import { Access, Caller, CurrentCaller } from "../auth/access";
import { MAP_COOKIE, setCookie } from "../auth/cookies";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { InvitationsService } from "../services/invitations.service";
import { PageQueryDto } from "./dto/common.dto";
import { CreateInvitationDto, GuestSessionDto } from "./dto/map.dto";

@Controller()
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get("maps/:mapId/invitations")
  @Access({ level: "map", permission: "canInvite" })
  async listInvitations(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.invitations.listInvitations(caller, mapId, query);
  }

  @Post("maps/:mapId/invitations")
  @HttpCode(201)
  @Access({ level: "map", permission: "canView" })
  async createInvitation(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Body() body: CreateInvitationDto,
  ) {
    return this.invitations.createInvitation(caller, mapId, {
      kind: body.kind,
      roleId: body.roleId,
      expiresAt: body.expiresAt,
    });
  }

  @Delete("maps/:mapId/invitations/:invitationId")
  @HttpCode(204)
  @Access({ level: "map", permission: "canInvite" })
  async revokeInvitation(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("invitationId") invitationId: string,
  ): Promise<void> {
    await this.invitations.revokeInvitation(caller, mapId, invitationId);
  }

  @Get("invitations/:token")
  @Access({ level: "public" })
  async previewInvitation(@Param("token") token: string) {
    return this.invitations.preview(token);
  }

  @Post("invitations/:token/acceptances")
  @Access({ level: "account" })
  async acceptInvitation(
    @CurrentCaller() caller: Caller,
    @Param("token") token: string,
    @Res() reply: HttpReply,
  ): Promise<void> {
    const result = await this.invitations.acceptInvitation(caller, token);
    void reply.status(result.status === "joined" ? 200 : 202).send(result);
  }

  @Post("invitations/:token/guest-joins")
  @Access({ level: "public" })
  async joinAsGuest(@Param("token") token: string, @Res() reply: HttpReply): Promise<void> {
    const outcome = await this.invitations.joinAsGuest(token);
    if (outcome.pending || outcome.body === null) {
      void reply.status(202).send();
      return;
    }
    if (outcome.cookie !== null) {
      setCookie(reply, MAP_COOKIE, outcome.cookie.token, outcome.cookie.maxAgeSeconds, this.config.secureCookies);
    }
    void reply.status(201).send(outcome.body);
  }

  @Get("invitations/:token/guest-joins/:joinRequestId")
  @Access({ level: "public" })
  async guestJoinStatus(
    @Param("token") token: string,
    @Param("joinRequestId") joinRequestId: string,
    @Res() reply: HttpReply,
  ): Promise<void> {
    const outcome = await this.invitations.guestJoinStatus(token, joinRequestId);
    if (outcome.cookie !== null) {
      setCookie(reply, MAP_COOKIE, outcome.cookie.token, outcome.cookie.maxAgeSeconds, this.config.secureCookies);
    }
    void reply.status(200).send(outcome.body);
  }

  @Get("maps/:mapId/join-requests")
  @Access({ level: "map", permission: "canInvite" })
  async listJoinRequests(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.invitations.listJoinRequests(caller, mapId, query);
  }

  @Post("maps/:mapId/join-requests/:joinRequestId/approve")
  @HttpCode(200)
  @Access({ level: "map", permission: "canView" })
  async approveJoinRequest(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("joinRequestId") joinRequestId: string,
  ) {
    return this.invitations.approveJoinRequest(caller, mapId, joinRequestId);
  }

  @Post("maps/:mapId/join-requests/:joinRequestId/decline")
  @Access({ level: "map", permission: "canInvite" })
  async declineJoinRequest(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("joinRequestId") joinRequestId: string,
  ) {
    return this.invitations.declineJoinRequest(caller, mapId, joinRequestId);
  }

  @Post("maps/:mapId/guest-sessions")
  @HttpCode(200)
  @Access({ level: "public" })
  async createGuestSession(
    @Param("mapId") mapId: string,
    @Body() body: GuestSessionDto,
    @Req() request: HttpRequest,
    @Res({ passthrough: true }) reply: HttpReply,
  ) {
    const session = await this.invitations.createGuestSession(mapId, body.guestName, body.password, request.ip);
    setCookie(reply, MAP_COOKIE, session.cookie.token, session.cookie.maxAgeSeconds, this.config.secureCookies);
    return { mapId: session.mapId, guestName: session.guestName };
  }
}
