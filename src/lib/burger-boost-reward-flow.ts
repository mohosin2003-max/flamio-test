/**
 * FLAMIO Burger Boost — Step 53 server completion decision (PURE, inactive).
 *
 * Decides what a verified completion WOULD earn, but while the release locks
 * are active it never reserves a slot, never issues a coupon and always
 * reports 0% awarded. TEST DB additionally enforces this with
 * reward_system_enabled=false, a NOT VALID session-award CHECK plus a
 * zero-award BEFORE trigger, and a validated CHECK(false) on reward coupons.
 * Claim and reward-checkout RPCs are server-side release_locked stubs.
 * Real slot reservation must be the atomic database transaction in
 * docs/burger-boost/drafts — this module is not proof of atomicity.
 */
import { allocateReward, type Allocation, type DailyUsage, type RewardSettings, type SessionMode } from "./burger-boost-reward";

/** Mirrors the database locks. Only an approved release changes these. */
export const RELEASE_LOCKS = { couponIssuance: false, checkout: false } as const;

/**
 * Step 4B fail-closed lock read. A lock is open ONLY when the config is a
 * plain object whose key is the literal boolean `true`. Missing, null,
 * non-object, string ("true"), numeric (1) or otherwise invalid config is
 * treated as LOCKED. Checkout and coupon issuance stay locked pending a
 * separate, explicit release approval.
 */
export function isReleaseOpen(locks: unknown, key: "couponIssuance" | "checkout"): boolean {
  if (locks === null || typeof locks !== "object") return false;
  return (locks as Record<string, unknown>)[key] === true;
}

export type CompletionDecision =
  | { kind: "practice"; awardedDiscountPercent: 0 }
  | { kind: "loss"; awardedDiscountPercent: 0 }
  | { kind: "no_reward"; awardedDiscountPercent: 0; reason: "quota_exhausted" | "zero_discount" }
  | { kind: "release_locked"; awardedDiscountPercent: 0; eligibleTier: "full" | "partial"; previewDiscountPercent: number }
  | { kind: "issue"; awardedDiscountPercent: number; tier: "full" | "partial"; expiresAt: number };

export function decideCompletion(input: {
  mode: SessionMode | undefined; finalMeter: number; settings: RewardSettings; usage: DailyUsage;
  sessionStartedAt: number; locks?: { couponIssuance: boolean };
}): CompletionDecision {
  const locks = input.locks ?? RELEASE_LOCKS;
  if (input.mode !== "reward") return { kind: "practice", awardedDiscountPercent: 0 };
  if (!Number.isFinite(input.finalMeter) || input.finalMeter <= 0) return { kind: "loss", awardedDiscountPercent: 0 };
  // Allocation day = the session's START Dhaka date, never completion time.
  if (!isReleaseOpen(locks, "couponIssuance")) {
    const copy: DailyUsage = { ...input.usage };
    const a: Allocation = allocateReward(copy, input.settings, "reward", input.finalMeter, input.sessionStartedAt);
    if (a.tier === "none") return { kind: "no_reward", awardedDiscountPercent: 0, reason: a.reason === "zero_discount" ? "zero_discount" : "quota_exhausted" };
    return { kind: "release_locked", awardedDiscountPercent: 0, eligibleTier: a.tier, previewDiscountPercent: a.discountPercent };
  }
  const a = allocateReward(input.usage, input.settings, "reward", input.finalMeter, input.sessionStartedAt);
  if (a.tier === "none") return { kind: "no_reward", awardedDiscountPercent: 0, reason: a.reason === "zero_discount" ? "zero_discount" : "quota_exhausted" };
  return { kind: "issue", awardedDiscountPercent: a.discountPercent, tier: a.tier, expiresAt: a.expiresAt };
}

/** Owner draft defaults: no invented business values. Not persisted. */
export const DRAFT_SETTINGS: RewardSettings = {
  ownerMax: 0, partialMax: 0, dailyFullLimit: 0, dailyPartialLimit: 0, minOrderBdt: 0, gateCount: 30,
};