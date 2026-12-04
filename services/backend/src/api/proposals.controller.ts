// HTTP routes for proposals: list, create, accept, decline, and withdraw.
import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Access, Caller, CurrentCaller } from "../auth/access";
import { ProposalsService } from "../services/proposals.service";
import { CreateProposalDto, ProposalQueryDto } from "./dto/request.dto";

@Controller()
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService) {}

  @Get("maps/:mapId/proposals")
  @Access({ level: "map", permission: "canAcceptProposals" })
  async listProposals(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: ProposalQueryDto) {
    return this.proposals.listProposals(caller, mapId, query.status ?? "pending", query);
  }

  @Post("maps/:mapId/proposals")
  @HttpCode(201)
  @Access({ level: "map", permission: "canView" })
  async createProposal(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: CreateProposalDto) {
    return this.proposals.createProposal(caller, mapId, body);
  }

  @Post("maps/:mapId/proposals/:proposalId/accept")
  @HttpCode(200)
  @Access({ level: "map", permission: "canAcceptProposals" })
  async acceptProposal(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.proposals.acceptProposal(caller, mapId, proposalId);
  }

  @Post("maps/:mapId/proposals/:proposalId/decline")
  @HttpCode(200)
  @Access({ level: "map", permission: "canAcceptProposals" })
  async declineProposal(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.proposals.declineProposal(caller, mapId, proposalId);
  }

  @Post("maps/:mapId/proposals/:proposalId/withdraw")
  @HttpCode(200)
  @Access({ level: "map", permission: "canView" })
  async withdrawProposal(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.proposals.withdrawProposal(caller, mapId, proposalId);
  }
}
