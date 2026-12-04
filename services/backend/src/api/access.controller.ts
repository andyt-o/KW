// HTTP routes for access requests, requestable roles, and ownership offers.
import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Access, Caller, CurrentCaller, requireUser } from "../auth/access";
import { AccessRequestsService } from "../services/access-requests.service";
import { OwnershipService } from "../services/ownership.service";
import {
  AccessRequestQueryDto,
  CreateAccessRequestDto,
  CreateOwnershipOfferDto,
  DeclineOwnershipOfferDto,
} from "./dto/request.dto";

@Controller()
export class AccessController {
  constructor(
    private readonly requests: AccessRequestsService,
    private readonly ownership: OwnershipService,
  ) {}

  @Get("maps/:mapId/requestable-roles")
  @Access({ level: "account", publicRead: true })
  async requestableRoles(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string) {
    return this.requests.requestableRoles(caller, mapId);
  }

  @Get("maps/:mapId/access-requests")
  @Access({ level: "map", permission: "canInvite" })
  async listAccessRequests(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Query() query: AccessRequestQueryDto,
  ) {
    return this.requests.listRequests(caller, mapId, query.status ?? "pending", query);
  }

  @Post("maps/:mapId/access-requests")
  @HttpCode(201)
  @Access({ level: "account", publicRead: true })
  async createAccessRequest(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Body() body: CreateAccessRequestDto,
  ) {
    return this.requests.createRequest(caller, mapId, body.requestedRoleId);
  }

  @Post("maps/:mapId/access-requests/:accessRequestId/approve")
  @HttpCode(200)
  @Access({ level: "map", permission: "canView" })
  async approveAccessRequest(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("accessRequestId") accessRequestId: string,
  ) {
    return this.requests.approveRequest(caller, mapId, accessRequestId);
  }

  @Post("maps/:mapId/access-requests/:accessRequestId/decline")
  @HttpCode(200)
  @Access({ level: "map", permission: "canInvite" })
  async declineAccessRequest(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("accessRequestId") accessRequestId: string,
  ) {
    return this.requests.declineRequest(caller, mapId, accessRequestId);
  }

  @Post("maps/:mapId/access-requests/:accessRequestId/withdraw")
  @HttpCode(200)
  @Access({ level: "account", publicRead: true })
  async withdrawAccessRequest(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("accessRequestId") accessRequestId: string,
  ) {
    return this.requests.withdrawRequest(caller, mapId, accessRequestId);
  }

  @Post("maps/:mapId/ownership-offers")
  @HttpCode(201)
  @Access({ level: "account", permission: "canView" })
  async createOwnershipOffer(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Body() body: CreateOwnershipOfferDto,
  ) {
    return this.ownership.createOffer(caller, mapId, body.recipientUserId);
  }

  @Post("ownership-offers/:offerId/accept")
  @HttpCode(200)
  @Access({ level: "account" })
  async acceptOwnershipOffer(@CurrentCaller() caller: Caller, @Param("offerId") offerId: string) {
    return this.ownership.acceptOffer(requireUser(caller), offerId);
  }

  @Post("ownership-offers/:offerId/decline")
  @HttpCode(200)
  @Access({ level: "account" })
  async declineOwnershipOffer(
    @CurrentCaller() caller: Caller,
    @Param("offerId") offerId: string,
    @Body() body: DeclineOwnershipOfferDto | undefined,
  ) {
    return this.ownership.declineOffer(requireUser(caller), offerId, body?.deleteMap === true);
  }
}
