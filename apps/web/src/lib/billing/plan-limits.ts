// Plan prices and per-tier limits from docs/plans.md, with the label and value rows the subscription page shows. Used by Billing.svelte.
import type { BillingSubscription } from '../api/generated';
import type { MessageKey } from '../i18n/en';
import { t } from '../i18n';

export type PlanTier = BillingSubscription['planTier'];

export const PLAN_TIERS: readonly PlanTier[] = ['free', 'paid'];

export interface PlanLimits {
  mapStorageBytes: number;
  agentChatStorageBytes: number;
  agentModelUsageMicroUsd: number | null;
  agentRunsPerDay: number;
}

export const PAID_PRICE_CENTS_PER_MONTH = 500;

const MICRO_USD_PER_USD = 1_000_000;
const KIB = 1024;
const MIB = 1024 * KIB;

export const PLAN_LIMITS: Readonly<Record<PlanTier, PlanLimits>> = {
  free: {
    mapStorageBytes: 52_428_800,
    agentChatStorageBytes: 204_800,
    agentModelUsageMicroUsd: null,
    agentRunsPerDay: 50,
  },
  paid: {
    mapStorageBytes: 262_144_000,
    agentChatStorageBytes: 1_048_576,
    agentModelUsageMicroUsd: 1_000_000,
    agentRunsPerDay: 50,
  },
};

export interface LimitRow {
  label: MessageKey;
  value: string;
}

export function describeBytes(bytes: number): string {
  if (bytes % MIB === 0) {
    return t('billing.size.mib', { count: bytes / MIB });
  }
  return t('billing.size.kib', { count: bytes / KIB });
}

function describeUsd(cents: number): string {
  return t('billing.money.usd', { amount: (cents / 100).toFixed(2) });
}

export function limitRows(tier: PlanTier): LimitRow[] {
  const limits = PLAN_LIMITS[tier];
  const usage =
    limits.agentModelUsageMicroUsd === null
      ? t('billing.value.byokOnly')
      : t('billing.value.modelUsage', {
          amount: (limits.agentModelUsageMicroUsd / MICRO_USD_PER_USD).toFixed(2),
        });
  return [
    { label: 'billing.limit.mapStorage', value: describeBytes(limits.mapStorageBytes) },
    { label: 'billing.limit.chatStorage', value: describeBytes(limits.agentChatStorageBytes) },
    { label: 'billing.limit.modelUsage', value: usage },
    { label: 'billing.limit.runsPerDay', value: t('billing.value.runs', { count: limits.agentRunsPerDay }) },
  ];
}

export function priceLabel(): string {
  return describeUsd(PAID_PRICE_CENTS_PER_MONTH);
}
