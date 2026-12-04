// Account billing routes for subscription checkout (hosted and embedded), checkout outcome, portal sessions, status, and Stripe webhooks.
import { Controller, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import { Access, CurrentCaller, requireUser } from "../auth/access";
import type { Caller } from "../auth/access";
import type { HttpRequest } from "../common/http";
import { SkipCsrf } from "../common/csrf.guard";
import { BillingService } from "../services/billing.service";
import { CheckoutSessionParamsDto } from "./dto/billing.dto";

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Post("billing/checkout-sessions")
  @HttpCode(201)
  @Access({ level: "account" })
  createCheckoutSession(@CurrentCaller() caller: Caller) {
    return this.billing.createCheckoutSession(requireUser(caller));
  }

  @Post("billing/embedded-checkout-sessions")
  @HttpCode(201)
  @Access({ level: "account" })
  createEmbeddedCheckoutSession(@CurrentCaller() caller: Caller) {
    return this.billing.createEmbeddedCheckoutSession(requireUser(caller));
  }

  @Get("billing/checkout-sessions/:sessionId")
  @Access({ level: "account" })
  getCheckoutSessionStatus(@CurrentCaller() caller: Caller, @Param() params: CheckoutSessionParamsDto) {
    return this.billing.getCheckoutSessionStatus(requireUser(caller), params.sessionId);
  }

  @Post("billing/portal-sessions")
  @HttpCode(201)
  @Access({ level: "account" })
  createPortalSession(@CurrentCaller() caller: Caller) {
    return this.billing.createPortalSession(requireUser(caller));
  }

  @Get("billing/subscription")
  @Access({ level: "account" })
  getSubscription(@CurrentCaller() caller: Caller) {
    return this.billing.getSubscription(requireUser(caller));
  }

  @Post("webhooks/stripe")
  @HttpCode(204)
  @Access({ level: "public" })
  @SkipCsrf()
  async receiveStripeWebhook(@Req() request: HttpRequest): Promise<void> {
    await this.billing.handleWebhook(request.rawBody, request.headers["stripe-signature"]);
  }
}
