// HTTP routes for polls, poll reads, and votes.
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { Access, Caller, CurrentCaller } from "../auth/access";
import { PollsService } from "../services/polls.service";
import { TiebreakService } from "../services/tiebreak.service";
import { PageQueryDto } from "./dto/common.dto";
import { CreatePollDto, VoteDto } from "./dto/plan.dto";
import { CreateTiebreakDto } from "./dto/request.dto";

@Controller()
export class PollsController {
  constructor(
    private readonly polls: PollsService,
    private readonly tiebreaks: TiebreakService,
  ) {}

  @Get("maps/:mapId/polls")
  @Access({ level: "map", permission: "canView" })
  async listPolls(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.polls.listPolls(caller, mapId, query);
  }

  @Post("maps/:mapId/polls")
  @HttpCode(201)
  @Access({ level: "map", permission: "canPropose" })
  async createPoll(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: CreatePollDto) {
    return this.polls.createPoll(caller, mapId, body);
  }

  @Get("polls/:pollId")
  @Access({ level: "any" })
  async getPoll(@CurrentCaller() caller: Caller, @Param("pollId") pollId: string) {
    return this.polls.getPoll(caller, pollId);
  }

  @Put("polls/:pollId/votes/me")
  @Access({ level: "any" })
  async setMyVote(@CurrentCaller() caller: Caller, @Param("pollId") pollId: string, @Body() body: VoteDto) {
    return this.polls.setVote(caller, pollId, body.optionId);
  }

  @Delete("polls/:pollId/votes/me")
  @HttpCode(204)
  @Access({ level: "any" })
  async deleteMyVote(@CurrentCaller() caller: Caller, @Param("pollId") pollId: string): Promise<void> {
    await this.polls.clearVote(caller, pollId);
  }

  @Post("polls/:pollId/tiebreaks")
  @HttpCode(201)
  @Access({ level: "any" })
  async createTiebreak(
    @CurrentCaller() caller: Caller,
    @Param("pollId") pollId: string,
    @Body() body: CreateTiebreakDto,
  ) {
    return this.tiebreaks.createTiebreak(caller, pollId, body);
  }
}
