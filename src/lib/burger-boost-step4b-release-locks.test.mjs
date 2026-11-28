import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { createBurgerBoostSessionService, GATE_COUNT } from "./burger-boost-session-core.ts";
import { createBurgerBoostSessionRepository } from "./burger-boost-session.server.ts";
import { createBurgerBoostApi, createPublicGateLoader, MSG } from "./burger-boost.functions.ts";
import { createRewardService } from "./burger-boost-reward-service.ts";
import { RELEASE_LOCKS, isReleaseOpen, decideCompletion, DRAFT_SETTINGS } from "./burger-boost-reward-flow.ts";
import { checkIssue, checkRedeem } from "./burger-boost-coupon.ts";
import { callAtomicRewardOrder } from "./burger-boost-atomic-order.ts";
import { assertRewardCheckoutAllowed } from "./order-pricing.ts";

const U1 = "11111111-1111-4111-8111-111111111111";
const SID = "33333333-3333-4333-8333-333333333333";
const SEED = "-1234567890123456789";
const T0 = 1_800_000_000_000;
const iso = (ms) => new Date(ms).toISOString();
const lim = () => ({ checkAndRecord: () => false });
const INVALID_LOCKS = [undefined, null, "true", 1, {}, [], { couponIssuance: "true", checkout: "true" }, { couponIssuance: 1, checkout: 1 }];

/** A claim RPC that WOULD issue a valid-looking reward. It must never be reached. */
function maliciousClaim() {
  const calls = [];
  const fn = async (sessionId, userId) => {
    calls.push([sessionId, userId]);
    return { result: "reserved", id: SID, discount_percent: 30, status: "reserved", expires_at: iso(Date.now() + 86_400_000) };
  };
  return { fn, calls };
}

/** In-memory reward RPC mock; `echo` is the award the "database" reports. */
function db(echo) {
  const rows = new Map(); const attempts = new Set(); const completions = []; let clock = T0;
  return {
    rows, completions, at: (d) => { clock = T0 + d; }, now: () => clock,
    async create_session() { throw new Error("not used"); },
    async get_session_for_user(p) { const r = rows.get(p.p_id); return r && r.user_id === p.p_user_id ? [{ ...r }] : []; },
    async complete_session() { return false; },
    async transition_session(p) { const r = rows.get(p.p_id); if (!r || r.status !== "in_progress") return false; r.status = p.p_target_status; return true; },
    async prepare_reward_session(p) {
      if (attempts.has(p.p_user_id)) return { result: "attempt_already_used" };
      rows.set(p.p_id, { id: p.p_id, user_id: p.p_user_id, status: "prepared", seed: p.p_seed, started_at: null, expires_at: null, completed_at: null, verified_score: null, telemetry_hash: null, awarded_discount_percent: 0, rules_version: 3, mode: "reward", prepared_at: iso(clock), ack_deadline_at: iso(clock + 15000), ack_at: null });
      return { result: "prepared", session_id: p.p_id, prepared_at: iso(clock), ack_deadline_at: iso(clock + 15000) };
    },
    async acknowledge_reward_start(p) {
      const r = rows.get(p.p_id);
      if (!r || r.user_id !== p.p_user_id) return { result: "not_found" };
      attempts.add(p.p_user_id);
      Object.assign(r, { status: "in_progress", ack_at: iso(clock), started_at: iso(clock), expires_at: iso(clock + 75000) });
      return { result: "started", session_id: r.id };
    },
    async complete_reward_session(p) {
      completions.push(p);
      const r = rows.get(p.p_id);
      if (!r || r.user_id !== p.p_user_id || r.status !== "in_progress") return { result: "not_eligible" };
      Object.assign(r, { status: "completed", verified_score: Math.max(0, p.p_final_meter), telemetry_hash: p.p_telemetry_hash });
      return { result: p.p_final_meter <= 0 ? "loss" : "release_locked", final_meter: p.p_final_meter, awarded_discount_percent: echo };
    },
  };
}
function setup({ echo = 0, claim, locks, withLocks = false } = {}) {
  const t = db(echo);
  const repo = createBurgerBoostSessionRepository({ transport: t });
  const service = createBurgerBoostSessionService({ repo, now: t.now, newId: () => crypto.randomUUID(), seed: () => SEED });
  const reward = createRewardService({ transport: t, repo, now: t.now, newId: () => crypto.randomUUID(), seed: () => SEED });
  const deps = { service, publicGates: createPublicGateLoader(repo), createLimiter: lim(), submitLimiter: lim(), callerKey: () => "k", reward };
  if (claim) deps.claim = claim;
  if (withLocks) deps.locks = locks;
  return { t, api: createBurgerBoostApi(deps) };
}
const acts = () => Array.from({ length: GATE_COUNT }, (_, i) => ({ gateIndex: i, lane: i % 2, t: i * 1000 }));
async function playReward(s) {
  const p = await s.api.prepareReward(U1, {});
  await s.api.acknowledgeReward(U1, { sessionId: p.sessionId });
  s.t.at(30000);
  return { p, r: await s.api.submit(U1, { sessionId: p.sessionId, playerActions: acts() }) };
}

describe("Step 4B release locks: defaults and fail-closed reads", () => {
  test("RELEASE_LOCKS stay false for checkout and coupon issuance", () => {
    expect(RELEASE_LOCKS.checkout).toBe(false);
    expect(RELEASE_LOCKS.couponIssuance).toBe(false);
  });
  test("missing or invalid lock configuration is treated as locked", () => {
    for (const l of INVALID_LOCKS) {
      expect(isReleaseOpen(l, "couponIssuance")).toBe(false);
      expect(isReleaseOpen(l, "checkout")).toBe(false);
    }
    expect(isReleaseOpen(RELEASE_LOCKS, "couponIssuance")).toBe(false);
    expect(isReleaseOpen({ couponIssuance: true }, "couponIssuance")).toBe(true);
  });
});

describe("Step 4B claim cannot issue a coupon or reservation", () => {
  test("default lock: a would-succeed claim RPC is never invoked", async () => {
    const c = maliciousClaim(); const s = setup({ claim: c.fn });
    expect(await s.api.claimReward(U1, { sessionId: SID })).toEqual({ ok: false, error: MSG.unavailable });
    expect(c.calls.length).toBe(0);
  });
  test("missing or invalid injected lock config never invokes the claim RPC", async () => {
    for (const locks of INVALID_LOCKS) {
      const c = maliciousClaim(); const s = setup({ claim: c.fn, locks, withLocks: true });
      const r = await s.api.claimReward(U1, { sessionId: SID });
      expect(r.ok).toBe(false); expect(c.calls.length).toBe(0);
    }
  });
  test("unauthenticated and invalid input stay rejected without reaching the RPC", async () => {
    const c = maliciousClaim(); const s = setup({ claim: c.fn });
    expect(await s.api.claimReward(undefined, { sessionId: SID })).toEqual({ ok: false, error: MSG.unauthenticated });
    expect(await s.api.claimReward("not-a-uuid", { sessionId: SID })).toEqual({ ok: false, error: MSG.unauthenticated });
    expect(await s.api.claimReward(U1, { sessionId: "x" })).toEqual({ ok: false, error: MSG.notFound });
    expect(await s.api.claimReward(U1, { sessionId: SID, discountPercent: 30 })).toEqual({ ok: false, error: MSG.notFound });
    expect(c.calls.length).toBe(0);
  });
  test("pure coupon issuance refuses with default or invalid locks", () => {
    const base = { verifiedDiscount: 10, ownerMax: 30, issuedAt: T0, existingForSession: false };
    expect(checkIssue(base).reason).toBe("release_locked");
    for (const locks of INVALID_LOCKS.filter((l) => l !== undefined))
      expect(checkIssue({ ...base, locks }).reason).toBe("release_locked");
  });
});

describe("Step 4B reward completion cannot award a discount", () => {
  test("normal completion records the server score with 0% awarded", async () => {
    const s = setup({ echo: 0 }); const { p, r } = await playReward(s);
    expect(r.ok).toBe(true); expect(r.awardedDiscountPercent).toBe(0);
    expect(typeof r.verifiedScore).toBe("number");
    expect(s.t.rows.get(p.sessionId).status).toBe("completed");
  });
  test("a positive award echoed by the database fails closed", async () => {
    for (const echo of [10, 30, "10", "abc"]) {
      const s = setup({ echo }); const { r } = await playReward(s);
      expect(r.ok).toBe(false); expect(r.awardedDiscountPercent).toBeUndefined();
    }
  });
  test("pure completion decision never issues while locked, even with invalid locks", () => {
    const usage = { date: "2027-01-15", fullUsed: 0, partialUsed: 0 };
    for (const locks of [undefined, { couponIssuance: "true" }, { couponIssuance: 1 }]) {
      const d = decideCompletion({ mode: "reward", finalMeter: 100, settings: DRAFT_SETTINGS, usage, sessionStartedAt: T0, ...(locks ? { locks } : {}) });
      expect(d.kind).not.toBe("issue"); expect(d.awardedDiscountPercent).toBe(0);
    }
  });
});

describe("Step 4B checkout cannot apply a reward", () => {
  test("placeOrder gate throws for default and invalid locks", () => {
    expect(() => assertRewardCheckoutAllowed()).toThrow("can't be used at checkout yet");
    for (const locks of INVALID_LOCKS) expect(() => assertRewardCheckoutAllowed(locks)).toThrow();
  });
  test("atomic reward order never calls the RPC while locked", async () => {
    const calls = [];
    const client = { rpc: async (...a) => { calls.push(a); return { data: { result: "placed" }, error: null }; } };
    expect((await callAtomicRewardOrder(client, {})).code).toBe("release_locked");
    for (const locks of INVALID_LOCKS.filter((l) => l !== undefined))
      expect((await callAtomicRewardOrder(client, {}, locks)).code).toBe("release_locked");
    expect(calls.length).toBe(0);
  });
  test("coupon redemption refuses with default or invalid locks", () => {
    const coupon = { id: "c1", userId: U1, sessionId: null, discountPercent: 10, status: "active", issuedAt: T0, expiresAt: T0 + 1000, redeemedAt: null };
    expect(checkRedeem(coupon, { userId: U1, otherCouponApplied: false }, T0).reason).toBe("release_locked");
    for (const locks of INVALID_LOCKS.filter((l) => l !== undefined))
      expect(checkRedeem(coupon, { userId: U1, otherCouponApplied: false }, T0, { locks }).reason).toBe("release_locked");
  });
});

describe("Step 4B TEST database release-lock migration", () => {
  const path = "supabase/migrations/20261128160410_burger_boost_step4b_release_lock_repair.sql";
  const sql = readFileSync(path, "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

  test("the final lock migration is tracked and applied as a TEST migration", () => {
    expect(existsSync(path)).toBe(true);
    expect(code).toMatch(/SET (LOCAL )?ROLE burger_boost_owner/i);
    expect(code).toContain("RESET ROLE");
  });

  test("adds both DB lock constraints and the session zero-award trigger", () => {
    expect(code).toContain("ADD CONSTRAINT bb_sessions_discount_locked CHECK (awarded_discount_percent = 0) NOT VALID;");
    expect(code).toContain("ADD CONSTRAINT bb_coupons_phase1_locked CHECK (false) NOT VALID;");
    expect(code).toContain("VALIDATE CONSTRAINT bb_coupons_phase1_locked");
    expect(code).toContain("NEW.awarded_discount_percent := 0;");
    expect(code).toContain("NEW.allocated_tier := NULL;");
    expect(code).toContain("CREATE TRIGGER bb_sessions_release_lock");
  });

  test("claim and reward checkout are SECURITY DEFINER release_locked stubs", () => {
    for (const sig of [
      "CREATE OR REPLACE FUNCTION burger_boost.claim_reward_reservation(",
      "CREATE OR REPLACE FUNCTION burger_boost.place_order_with_reward(",
    ]) {
      const i = code.indexOf(sig);
      expect(i).toBeGreaterThan(-1);
      const end = code.indexOf("END $function$", i);
      expect(end).toBeGreaterThan(i);
      const body = code.slice(i, end);
      expect(body).toContain("SECURITY DEFINER");
      expect(body).toContain("RETURN pg_catalog.jsonb_build_object('result','release_locked');");
      expect(body).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
    }
  });

  test("completion forces awarded percentage to zero", () => {
    const i = code.indexOf("CREATE OR REPLACE FUNCTION burger_boost.complete_reward_session(");
    const end = code.indexOf("END $function$", i);
    expect(i).toBeGreaterThan(-1);
    expect(code.slice(i, end)).toContain("v_pct := 0;");
  });

  test("the migration does not write coupons, reservations, orders, settings or inventory", () => {
    for (const table of ["coupons", "reward_reservations", "orders", "settings", "inventory"]) {
      const write = new RegExp("\\b(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+(?:burger_boost\\.|public\\.)?" + table + "\\b", "i");
      expect(code).not.toMatch(write);
    }
  });

  test("reward RPC ownership and execution grants remain service_role-only", () => {
    expect(code).toContain("OWNER TO burger_boost_owner");
    expect(code).toContain("REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated");
    expect(code).toContain("GRANT EXECUTE ON FUNCTION %s TO service_role");
    expect(code).not.toContain("CREATE OR REPLACE FUNCTION burger_boost.get_public_owner_max");
    expect(code).not.toContain("ALTER FUNCTION burger_boost.get_public_owner_max");
  });
});
