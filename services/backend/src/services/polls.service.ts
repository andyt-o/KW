// Polls: create with option rules, list and read with vote totals, and cast or remove the caller's vote.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, Page, pageFrom } from "../common/pagination";
import { nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import { MapAccess, MapAccessService } from "./map-access.service";
import { MapsService, PageQuery } from "./maps.service";
import { recordAudit } from "./audit";

export interface PollOptionInput {
  label: string;
  allowGuests: boolean;
  roleIds: string[];
}

export interface PollInput {
  question: string;
  closesAt?: string | null;
  options: PollOptionInput[];
}

interface PollRow {
  id: string;
  map_id: string;
  question: string;
  visibility: string;
  created_at: string;
  closes_at: string | null;
}

interface OptionRow {
  id: string;
  label: string;
  allow_guests: boolean | number;
  vote_count: number | string;
}

@Injectable()
export class PollsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: MapAccessService,
    private readonly maps: MapsService,
  ) {}

  async listPolls(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<PollRow>(
      `SELECT p.* FROM polls p WHERE p.map_id = $1 ORDER BY p.created_at, p.id LIMIT $2 OFFSET $3`,
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    const items = await Promise.all(page.items.map((poll) => this.pollView(poll, access.userId)));
    return { items, nextCursor: page.nextCursor };
  }

  async createPoll(caller: Caller, mapId: string, input: PollInput): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canPropose");
    const closesAt = normalizeClosesAt(input.closesAt);
    for (const option of input.options) {
      for (const roleId of option.roleIds) {
        await this.maps.assertRoleOnMap(mapId, roleId);
      }
    }
    const pollId = newId();
    await this.db.transaction(async (tx) => {
      await tx.run(
        "INSERT INTO polls (id, map_id, question, visibility, created_by, created_at, closes_at) VALUES ($1, $2, $3, 'members', $4, $5, $6)",
        [pollId, mapId, input.question, access.userId, nowIso(), closesAt],
      );
      for (const option of input.options) {
        const optionId = newId();
        await tx.run("INSERT INTO poll_options (id, poll_id, label, allow_guests) VALUES ($1, $2, $3, $4)", [
          optionId,
          pollId,
          option.label,
          option.allowGuests,
        ]);
        for (const roleId of option.roleIds) {
          await tx.run(
            "INSERT INTO poll_option_roles (option_id, poll_id, map_id, map_role_id) VALUES ($1, $2, $3, $4)",
            [optionId, pollId, mapId, roleId],
          );
        }
      }
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "poll.created",
        targetType: "poll",
        targetId: pollId,
      });
    });
    return this.pollById(pollId, access.userId);
  }

  async getPoll(caller: Caller, pollId: string): Promise<Record<string, unknown>> {
    const poll = await this.pollRow(pollId);
    const access = await this.access.authorize(caller, poll.map_id, "canView", poll.visibility === "public");
    return this.pollView(poll, access.userId);
  }

  async setVote(caller: Caller, pollId: string, optionId: string): Promise<Record<string, unknown>> {
    const poll = await this.pollRow(pollId);
    const access = await this.access.authorize(caller, poll.map_id, "canView");
    if (access.userId === null) {
      throw errors.unauthenticated();
    }
    if (isClosed(poll)) {
      throw errors.conflict("POLL_CLOSED", "This poll is closed.");
    }
    const option = await this.db.one<{ id: string; allow_guests: boolean | number }>(
      "SELECT id, allow_guests FROM poll_options WHERE id = $1 AND poll_id = $2",
      [optionId, pollId],
    );
    if (!option) {
      throw errors.validation("The option does not belong to this poll.");
    }
    await this.assertMayVote(access, option.allow_guests, optionId);
    await this.db.run(
      `INSERT INTO votes (poll_id, option_id, user_id, created_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (poll_id, user_id) DO UPDATE SET option_id = excluded.option_id, created_at = excluded.created_at`,
      [pollId, optionId, access.userId, nowIso()],
    );
    return this.pollById(pollId, access.userId);
  }

  async clearVote(caller: Caller, pollId: string): Promise<void> {
    const poll = await this.pollRow(pollId);
    const access = await this.access.authorize(caller, poll.map_id, "canView");
    if (access.userId === null) {
      throw errors.unauthenticated();
    }
    if (isClosed(poll)) {
      throw errors.conflict("POLL_CLOSED", "This poll is closed.");
    }
    await this.db.run("DELETE FROM votes WHERE poll_id = $1 AND user_id = $2", [pollId, access.userId]);
  }

  private async assertMayVote(access: MapAccess, allowGuests: boolean | number, optionId: string): Promise<void> {
    const isGuest = access.membership?.guest_name !== null && access.membership?.guest_name !== undefined;
    if (isGuest && !(allowGuests === true || allowGuests === 1)) {
      throw errors.forbidden("Guests cannot vote on this option.");
    }
    if (access.isOwner || !access.membership) {
      return;
    }
    const restrictions = await this.db.all<{ map_role_id: string }>(
      "SELECT map_role_id FROM poll_option_roles WHERE option_id = $1",
      [optionId],
    );
    if (restrictions.length === 0) {
      return;
    }
    if (!restrictions.some((row) => row.map_role_id === access.membership?.map_role_id)) {
      throw errors.forbidden("Your role cannot vote on this option.");
    }
  }

  private async pollRow(pollId: string): Promise<PollRow> {
    const row = await this.db.one<PollRow>("SELECT * FROM polls WHERE id = $1", [pollId]);
    if (!row) {
      throw errors.notFound("The poll was not found.");
    }
    return row;
  }

  private async pollById(pollId: string, userId: string | null): Promise<Record<string, unknown>> {
    return this.pollView(await this.pollRow(pollId), userId);
  }

  private async pollView(poll: PollRow, userId: string | null): Promise<Record<string, unknown>> {
    const options = await this.db.all<OptionRow>(
      `SELECT o.id, o.label, o.allow_guests,
              (SELECT COUNT(*) FROM votes v WHERE v.option_id = o.id) AS vote_count
       FROM poll_options o WHERE o.poll_id = $1 ORDER BY o.label, o.id`,
      [poll.id],
    );
    const roles = await this.db.all<{ option_id: string; map_role_id: string }>(
      "SELECT option_id, map_role_id FROM poll_option_roles WHERE poll_id = $1",
      [poll.id],
    );
    const mine =
      userId === null
        ? undefined
        : await this.db.one<{ option_id: string }>("SELECT option_id FROM votes WHERE poll_id = $1 AND user_id = $2", [
            poll.id,
            userId,
          ]);
    return {
      id: poll.id,
      mapId: poll.map_id,
      question: poll.question,
      closesAt: poll.closes_at,
      isClosed: isClosed(poll),
      createdAt: poll.created_at,
      options: options.map((option) => ({
        id: option.id,
        label: option.label,
        allowGuests: option.allow_guests === true || option.allow_guests === 1,
        roleIds: roles.filter((role) => role.option_id === option.id).map((role) => role.map_role_id),
        voteCount: Number(option.vote_count),
      })),
      myOptionId: mine?.option_id ?? null,
      latestTiebreak: null,
    };
  }
}

function isClosed(poll: PollRow): boolean {
  return poll.closes_at !== null && poll.closes_at <= nowIso();
}

function normalizeClosesAt(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    throw errors.validation("The poll must close in the future.");
  }
  return date.toISOString();
}
