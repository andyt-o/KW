// HTTP routes for accounts, sessions, the signed-in profile, preferences, data export, and terms acceptance.
import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Query, Req, Res } from "@nestjs/common";
import { HttpReply, HttpRequest } from "../common/http";
import { Access, Caller, CurrentCaller, requireUser } from "../auth/access";
import { CallerService } from "../auth/caller.service";
import { clearCookie, MAP_COOKIE, readCookie, SESSION_COOKIE, setCookie } from "../auth/cookies";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { errors } from "../common/errors";
import { hasFields, pickDefined } from "../common/pick";
import { AccountsService } from "../services/accounts.service";
import {
  AcceptTermsDto,
  DeleteMeQuery,
  GuestConversionDto,
  SignInDto,
  SignUpDto,
  UpdateMeDto,
  UpdateUsernameDto,
} from "./dto/account.dto";

@Controller()
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly callers: CallerService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post("accounts")
  @HttpCode(201)
  @Access({ level: "public" })
  async createAccount(
    @Body() body: SignUpDto,
    @Req() request: HttpRequest,
    @Res({ passthrough: true }) reply: HttpReply,
  ) {
    const userId = await this.accounts.signUp({
      email: body.email,
      password: body.password,
      username: body.username,
      displayName: body.displayName ?? null,
      acceptedTermsVersion: body.acceptedTermsVersion,
    });
    const session = await this.callers.createSession(userId, request.headers["user-agent"]);
    setCookie(reply, SESSION_COOKIE, session.token, session.maxAgeSeconds, this.config.secureCookies);
    return this.accounts.me(userId);
  }

  @Post("sessions")
  @HttpCode(200)
  @Access({ level: "public" })
  async createSession(
    @Body() body: SignInDto,
    @Req() request: HttpRequest,
    @Res({ passthrough: true }) reply: HttpReply,
  ) {
    const userId = await this.accounts.signIn(body.email, body.password, request.ip);
    const session = await this.callers.createSession(userId, request.headers["user-agent"]);
    setCookie(reply, SESSION_COOKIE, session.token, session.maxAgeSeconds, this.config.secureCookies);
    return this.accounts.me(userId);
  }

  @Post("me/guest-conversions")
  @HttpCode(200)
  @Access({ level: "any" })
  async convertGuest(
    @CurrentCaller() caller: Caller,
    @Body() body: GuestConversionDto,
    @Req() request: HttpRequest,
    @Res({ passthrough: true }) reply: HttpReply,
  ) {
    const userId = requireUser(caller);
    await this.accounts.convertGuest(userId, body);
    const session = await this.callers.createSession(userId, request.headers["user-agent"]);
    setCookie(reply, SESSION_COOKIE, session.token, session.maxAgeSeconds, this.config.secureCookies);
    return this.accounts.me(userId);
  }

  @Delete("sessions/current")
  @HttpCode(204)
  @Access({ level: "account" })
  async deleteCurrentSession(@Req() request: HttpRequest, @Res({ passthrough: true }) reply: HttpReply) {
    const token = readCookie(request, SESSION_COOKIE);
    if (token !== undefined) {
      await this.callers.revokeSession(token);
    }
    clearCookie(reply, SESSION_COOKIE, this.config.secureCookies);
  }

  @Get("me")
  @Access({ level: "any" })
  async getMe(@CurrentCaller() caller: Caller) {
    return this.accounts.me(requireUser(caller));
  }

  @Patch("me")
  @Access({ level: "account" })
  async updateMe(@CurrentCaller() caller: Caller, @Body() body: UpdateMeDto) {
    if (!hasFields(body)) {
      throw errors.validation("Send at least one profile field to change.");
    }
    return this.accounts.updateMe(requireUser(caller), pickDefined(body));
  }

  @Delete("me")
  @HttpCode(204)
  @Access({ level: "account" })
  async deleteMe(
    @CurrentCaller() caller: Caller,
    @Query() query: DeleteMeQuery,
    @Res({ passthrough: true }) reply: HttpReply,
  ) {
    await this.accounts.deleteAccount(requireUser(caller), query.deletionMode ?? "anonymise");
    clearCookie(reply, SESSION_COOKIE, this.config.secureCookies);
    clearCookie(reply, MAP_COOKIE, this.config.secureCookies);
  }

  @Put("me/username")
  @Access({ level: "account" })
  async updateUsername(@CurrentCaller() caller: Caller, @Body() body: UpdateUsernameDto) {
    return this.accounts.changeUsername(requireUser(caller), body.username);
  }

  @Get("me/preferences")
  @Access({ level: "account" })
  async getPreferences(@CurrentCaller() caller: Caller) {
    return this.accounts.preferences(requireUser(caller));
  }

  @Put("me/preferences")
  @Access({ level: "account" })
  async updatePreferences(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return this.accounts.savePreferences(requireUser(caller), body);
  }

  @Get("me/export")
  @Access({ level: "account" })
  async exportMyData(@CurrentCaller() caller: Caller) {
    return this.accounts.exportData(requireUser(caller));
  }

  @Get("terms/current")
  @Access({ level: "public" })
  getCurrentTerms() {
    return this.accounts.currentTerms();
  }

  @Post("me/terms-acceptances")
  @HttpCode(201)
  @Access({ level: "account" })
  async acceptTerms(@CurrentCaller() caller: Caller, @Body() body: AcceptTermsDto) {
    return this.accounts.acceptTerms(requireUser(caller), body.version);
  }
}
