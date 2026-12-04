// Billing operations for the subscription, checkout, and return pages. Wraps the typed API client with the generated request and response types.
import { api, type ApiClient } from './client';
import type { BillingCheckoutSessionStatus, BillingEmbeddedCheckoutSession, BillingSession, BillingSubscription } from './generated';

export function getSubscription(client: ApiClient = api): Promise<BillingSubscription> {
  return client.call('getBillingSubscription');
}

export function createPortalSession(client: ApiClient = api): Promise<BillingSession> {
  return client.call('createBillingPortalSession');
}

export function createEmbeddedCheckout(client: ApiClient = api): Promise<BillingEmbeddedCheckoutSession> {
  return client.call('createBillingEmbeddedCheckoutSession');
}

export function getCheckoutStatus(sessionId: string, client: ApiClient = api): Promise<BillingCheckoutSessionStatus> {
  return client.call('getBillingCheckoutSession', { params: { sessionId } });
}
