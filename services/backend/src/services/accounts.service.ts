// Account lifecycle: sign-up, sign-in, profile, username changes, preferences, deletion, export, and terms acceptance.
import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { newId } from "../common/ids";
import { errors, WayTogetherError } from "../common/errors";
import { nextUtcMonthStart, nowIso, sameUtcMonth } from "../common/time";
import { RateLimiter } from "../common/rate-limit";
import { DATABASE, Database, isUniqueViolation } from "../db/database";
import { hashPassword, verifyPassword } from "../auth/password";
import { recordAudit } from "./audit";
import { parsePreferences, Preferences, preferencesFromRow, PreferenceRow, preferenceValues } from "./preferences";

const RATE_WINDOW_MS = 60_000;
const PROFANITY = ["fuck", "shit", "bitch", "cunt", "nigger", "faggot"];

export interface UserRow {
  id: string;
  username: string | null;
  username_changed_at: string | null;
  email: string | null;
  display_name: string | null;
  profile_icon: string | null;
  profile_visibility: string;
  plan_tier: string;
  created_at: string;
  deleted_at: string | null;
}

export interface MeView {
  id: string;
  label: string;
  username: string | null;
  usernameChangeAvailableAt: string | null;
  displayName: string | null;
  profileIcon: string | null;
  profileVisibility: string;
  isGuest: boolean;
  email: string | null;
  planTier: string;
  createdAt: string;
}

export interface SignUpInput {
  email: string;
  password: string;
  username: string;
  displayName: string | null;
  acceptedTermsVersion: string;
}

export interface GuestConversionInput {
  email: string;
  password: string;
  username: string;
}

export interface MeUpdate {
  displayName?: string | null;
  profileIcon?: string | null;
  profileVisibility?: "public" | "private";
}

@Injectable()
export class AccountsService {
  private readonly limiter = new RateLimiter();

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async signUp(input: SignUpInput): Promise<string> {
    if (input.acceptedTermsVersion !== this.config.termsVersion) {
      throw errors.validation("Accept the current terms to create an account.");
    }
    assertUsernameAllowed(input.username);
    const email = input.email.trim().toLowerCase();
    if (await this.db.one("SELECT id FROM users WHERE lower(email) = $1", [email])) {
      throw errors.conflict("EMAIL_TAKEN", "An account already uses this email.");
    }
    await this.assertUsernameFree(input.username, null);
    const userId = newId();
    const now = nowIso();
    const passwordHash = await hashPassword(input.password);
    try {
      await this.db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO users (id, username, username_changed_at, email, password_hash, display_name, profile_visibility, plan_tier, created_at, updated_at)
           VALUES ($1, $2, NULL, $3, $4, $5, 'public', 'free', $6, $6)`,
          [userId, input.username, email, passwordHash, input.displayName, now],
        );
        await tx.run("INSERT INTO user_preferences (user_id) VALUES ($1)", [userId]);
        await recordAudit(tx, {
          mapId: null,
          actorUserId: userId,
          actorLabel: input.username,
          action: "terms.accepted",
          targetType: "terms",
          targetId: input.acceptedTermsVersion,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw errors.conflict("EMAIL_TAKEN", "An account already uses this email.");
      }
      throw error;
    }
    return userId;
  }

  async signIn(email: string, password: string, clientKey: string): Promise<string> {
    const retry = this.limiter.check(`signin:${clientKey}`, this.config.rateLimitAuthPerMinute, RATE_WINDOW_MS);
    if (retry !== null) {
      throw errors.rateLimited(retry);
    }
    const row = await this.db.one<{ id: string; password_hash: string | null }>(
      "SELECT id, password_hash FROM users WHERE lower(email) = $1 AND deleted_at IS NULL",
      [email.trim().toLowerCase()],
    );
    if (!row?.password_hash || !(await verifyPassword(password, row.password_hash))) {
      throw errors.invalidCredentials();
    }
    this.limiter.reset(`signin:${clientKey}`);
    return row.id;
  }

  async me(userId: string): Promise<MeView> {
    const user = await this.userById(userId);
    return toMe(user, nowIso());
  }

  async updateMe(userId: string, patch: MeUpdate): Promise<MeView> {
    const assignments: string[] = [];
    const values: (string | null)[] = [];
    const add = (column: string, value: string | null): void => {
      values.push(value);
      assignments.push(`${column} = $${String(values.length)}`);
    };
    if (patch.displayName !== undefined) {
      add("display_name", patch.displayName);
    }
    if (patch.profileIcon !== undefined) {
      add("profile_icon", patch.profileIcon);
    }
    if (patch.profileVisibility !== undefined) {
      add("profile_visibility", patch.profileVisibility);
    }
    if (assignments.length > 0) {
      values.push(nowIso(), userId);
      await this.db.run(
        `UPDATE users SET ${assignments.join(", ")}, updated_at = $${String(values.length - 1)} WHERE id = $${String(values.length)}`,
        values,
      );
    }
    return this.me(userId);
  }

  async changeUsername(userId: string, username: string): Promise<MeView> {
    const user = await this.userById(userId);
    if (user.username?.toLowerCase() === username.toLowerCase()) {
      return toMe(user, nowIso());
    }
    assertUsernameAllowed(username);
    const now = new Date();
    if (user.username_changed_at && sameUtcMonth(new Date(user.username_changed_at), now)) {
      throw new WayTogetherError(422, "USERNAME_CHANGE_LIMIT", "A username can be changed once per calendar month.");
    }
    await this.assertUsernameFree(username, userId);
    await this.db.run("UPDATE users SET username = $1, username_changed_at = $2, updated_at = $2 WHERE id = $3", [
      username,
      now.toISOString(),
      userId,
    ]);
    return this.me(userId);
  }

  async preferences(userId: string): Promise<Preferences> {
    const row = await this.db.one<PreferenceRow>("SELECT * FROM user_preferences WHERE user_id = $1", [userId]);
    return preferencesFromRow(row);
  }

  async savePreferences(userId: string, input: unknown): Promise<Preferences> {
    const prefs = parsePreferences(input);
    const values = preferenceValues(prefs);
    await this.db.run(
      `INSERT INTO user_preferences (user_id, theme, color_mode, zoom, text_size, density, map_style, reduced_motion, high_contrast, locale, date_format, units)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (user_id) DO UPDATE SET theme = excluded.theme, color_mode = excluded.color_mode, zoom = excluded.zoom,
         text_size = excluded.text_size, density = excluded.density, map_style = excluded.map_style,
         reduced_motion = excluded.reduced_motion, high_contrast = excluded.high_contrast, locale = excluded.locale,
         date_format = excluded.date_format, units = excluded.units`,
      [userId, ...values],
    );
    return prefs;
  }

  async exportData(userId: string): Promise<Record<string, unknown>> {
    const user = await this.me(userId);
    const preferences = await this.preferences(userId);
    const memberships = await this.db.all(
      "SELECT map_id, map_role_id, joined_at FROM map_members WHERE user_id = $1 AND removed_at IS NULL",
      [userId],
    );
    const comments = await this.db.all("SELECT map_id, body, created_at FROM map_comments WHERE user_id = $1", [userId]);
    const chat = await this.db.all("SELECT map_id, body, created_at FROM chat_messages WHERE sender_user_id = $1", [
      userId,
    ]);
    return { generatedAt: nowIso(), user, preferences, memberships, comments, chatMessages: chat };
  }

  async deleteAccount(userId: string, mode: "keep" | "anonymise"): Promise<void> {
    const blocking = await this.db.one<{ id: string }>(
      `SELECT m.id FROM maps m JOIN map_members mm ON mm.map_id = m.id
       WHERE m.owner_user_id = $1 AND m.deleted_at IS NULL AND mm.user_id <> $1 AND mm.removed_at IS NULL`,
      [userId],
    );
    if (blocking) {
      throw errors.conflict("OWNERSHIP_TRANSFER_REQUIRED", "Transfer ownership of your maps before deleting the account.");
    }
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      await tx.run("UPDATE sessions SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL", [now, userId]);
      await tx.run("UPDATE maps SET deleted_at = $1 WHERE owner_user_id = $2 AND deleted_at IS NULL", [now, userId]);
      await tx.run("DELETE FROM map_members WHERE user_id = $1", [userId]);
      await tx.run(
        "UPDATE users SET email = NULL, password_hash = NULL, deleted_at = $1, deletion_mode = $2, updated_at = $1 WHERE id = $3",
        [now, mode, userId],
      );
      if (mode === "anonymise") {
        await this.anonymise(tx, userId);
      }
    });
  }

  async convertGuest(userId: string, input: GuestConversionInput): Promise<void> {
    const user = await this.userById(userId);
    if (user.email !== null || user.username !== null) {
      throw errors.forbidden("This user already has an account.");
    }
    const email = input.email.trim().toLowerCase();
    if (await this.db.one("SELECT id FROM users WHERE lower(email) = $1", [email])) {
      throw errors.conflict("EMAIL_TAKEN", "An account already uses this email.");
    }
    assertUsernameAllowed(input.username);
    await this.assertUsernameFree(input.username, userId);
    const passwordHash = await hashPassword(input.password);
    try {
      await this.db.transaction(async (tx) => {
        await tx.run(
          "UPDATE users SET email = $1, password_hash = $2, username = $3, username_changed_at = NULL, updated_at = $4 WHERE id = $5",
          [email, passwordHash, input.username, nowIso(), userId],
        );
        await tx.run("INSERT INTO user_preferences (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [userId]);
        await recordAudit(tx, {
          mapId: null,
          actorUserId: userId,
          actorLabel: input.username,
          action: "guest.converted",
          targetType: "user",
          targetId: userId,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw errors.conflict("EMAIL_TAKEN", "An account already uses this email.");
      }
      throw error;
    }
  }

  currentTerms(): { version: string; url: string; publishedAt: string } {
    return { version: this.config.termsVersion, url: this.config.termsUrl, publishedAt: this.config.termsPublishedAt };
  }

  async acceptTerms(userId: string, version: string): Promise<{ version: string; acceptedAt: string }> {
    if (version !== this.config.termsVersion) {
      throw errors.validation("Accept the current terms version.");
    }
    const acceptedAt = nowIso();
    const user = await this.userById(userId);
    await recordAudit(this.db, {
      mapId: null,
      actorUserId: userId,
      actorLabel: user.username,
      action: "terms.accepted",
      targetType: "terms",
      targetId: version,
    });
    return { version, acceptedAt };
  }

  private async anonymise(tx: Database, userId: string): Promise<void> {
    await tx.run(
      "UPDATE users SET username = NULL, username_changed_at = NULL, display_name = NULL, profile_icon = NULL WHERE id = $1",
      [userId],
    );
    await tx.run("UPDATE polls SET created_by = NULL WHERE created_by = $1", [userId]);
    await tx.run("UPDATE proposals SET proposed_by = NULL WHERE proposed_by = $1", [userId]);
    await tx.run("UPDATE proposals SET decided_by = NULL WHERE decided_by = $1", [userId]);
    await tx.run("UPDATE chat_messages SET sender_user_id = NULL WHERE sender_user_id = $1", [userId]);
    await tx.run("UPDATE map_comments SET user_id = NULL WHERE user_id = $1", [userId]);
    await tx.run("UPDATE access_requests SET decided_by = NULL WHERE decided_by = $1", [userId]);
    await tx.run("UPDATE audit_log SET actor_user_id = NULL, actor_label = 'Deleted user' WHERE actor_user_id = $1", [
      userId,
    ]);
    await tx.run("UPDATE map_members SET guest_password_hash = NULL WHERE user_id = $1", [userId]);
  }

  private async userById(userId: string): Promise<UserRow> {
    const user = await this.db.one<UserRow>("SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL", [userId]);
    if (!user) {
      throw errors.unauthenticated();
    }
    return user;
  }

  private async assertUsernameFree(username: string, exceptUserId: string | null): Promise<void> {
    const taken = await this.db.one<{ id: string }>(
      "SELECT id FROM users WHERE lower(username) = $1 AND ($2 IS NULL OR id <> $2)",
      [username.toLowerCase(), exceptUserId],
    );
    if (taken) {
      throw errors.conflict("USERNAME_TAKEN", "That username is taken.");
    }
  }
}

function assertUsernameAllowed(username: string): void {
  const lowered = username.toLowerCase();
  if (PROFANITY.some((word) => lowered.includes(word))) {
    throw new WayTogetherError(422, "USERNAME_REJECTED", "That username is not allowed.");
  }
}

function toMe(user: UserRow, now: string): MeView {
  const changed = user.username_changed_at ? new Date(user.username_changed_at) : null;
  const available = changed && sameUtcMonth(changed, new Date(now)) ? nextUtcMonthStart(now) : null;
  return {
    id: user.id,
    label: user.display_name ?? user.username ?? "Guest",
    username: user.username,
    usernameChangeAvailableAt: available,
    displayName: user.display_name,
    profileIcon: user.profile_icon,
    profileVisibility: user.profile_visibility,
    isGuest: user.email === null,
    email: user.email,
    planTier: user.plan_tier,
    createdAt: user.created_at,
  };
}
