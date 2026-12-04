// Root NestJS module: wires configuration, database, providers, rate limits, guards, pipes, filter, controllers, and services.
import { Module, ValidationPipe } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AccessController } from "./api/access.controller";
import { AiAssistsController } from "./api/ai-assists.controller";
import { BillingController } from "./api/billing.controller";
import { AccountsController } from "./api/accounts.controller";
import { InvitationsController } from "./api/invitations.controller";
import { MapsController } from "./api/maps.controller";
import { PlanController } from "./api/plan.controller";
import { PollsController } from "./api/polls.controller";
import { ProposalsController } from "./api/proposals.controller";
import { SocialController } from "./api/social.controller";
import { UploadsController } from "./api/uploads.controller";
import { AccessGuard } from "./auth/access.guard";
import { CallerService } from "./auth/caller.service";
import { AppConfig } from "./config/config";
import { APP_CONFIG, AppConfigModule } from "./config/config.module";
import { CollabTokenService } from "./collab/collab-token.service";
import { CollabServer } from "./collab/collab.server";
import { ApiErrorFilter } from "./common/error.filter";
import { CsrfGuard } from "./common/csrf.guard";
import { errors } from "./common/errors";
import { DbModule } from "./db/db.module";
import { ProvidersModule } from "./providers/providers.module";
import { AccessRequestsService } from "./services/access-requests.service";
import { AccountsService } from "./services/accounts.service";
import { AiRunsService } from "./services/ai-runs.service";
import { DiscoverAssistService } from "./services/discover-assist.service";
import { MapAssistService } from "./services/map-assist.service";
import { InvitationsService } from "./services/invitations.service";
import { MapAccessService } from "./services/map-access.service";
import { MapsService } from "./services/maps.service";
import { PlanService } from "./services/plan.service";
import { OwnershipService } from "./services/ownership.service";
import { PollsService } from "./services/polls.service";
import { ProposalsService } from "./services/proposals.service";
import { SocialService } from "./services/social.service";
import { TiebreakService } from "./services/tiebreak.service";
import { TrashRestoreService } from "./services/trash-restore.service";
import { UploadsService } from "./services/uploads.service";
import { UPLOAD_SETTINGS, uploadSettingsFrom } from "./uploads/upload-settings";
import { BillingService, createStripeClient, STRIPE_CLIENT } from "./services/billing.service";

const MINUTE_MS = 60_000;

@Module({
  imports: [
    AppConfigModule,
    DbModule,
    ProvidersModule,
    ThrottlerModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        throttlers: [{ name: "default", ttl: MINUTE_MS, limit: config.rateLimitDefaultPerMinute }],
      }),
    }),
  ],
  controllers: [
    AccessController,
    AccountsController,
    MapsController,
    InvitationsController,
    PlanController,
    PollsController,
    ProposalsController,
    SocialController,
    UploadsController,
    BillingController,
    AiAssistsController,
  ],
  providers: [
    AccountsService,
    AiRunsService,
    DiscoverAssistService,
    MapAssistService,
    CallerService,
    CollabTokenService,
    CollabServer,
    InvitationsService,
    MapAccessService,
    MapsService,
    PlanService,
    PollsService,
    ProposalsService,
    OwnershipService,
    AccessRequestsService,
    SocialService,
    TiebreakService,
    TrashRestoreService,
    UploadsService,
    BillingService,
    { provide: UPLOAD_SETTINGS, useFactory: () => uploadSettingsFrom((key) => process.env[key]) },
    { provide: STRIPE_CLIENT, inject: [APP_CONFIG], useFactory: (config: AppConfig) => createStripeClient(config) },
    { provide: APP_FILTER, useClass: ApiErrorFilter },
    {
      provide: APP_PIPE,
      useFactory: () =>
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
          exceptionFactory: (issues) =>
            errors.validation(`Check these fields: ${issues.map((issue) => issue.property).join(", ")}.`),
        }),
    },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}
