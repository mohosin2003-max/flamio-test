# Burger Boost TEST: state audit and next steps

Read-only audit, Sat 28 Nov 2026. No files, database, settings or GitHub were changed.

## 1. Can the agent work now?

Yes. This audit ran without a credit block. The balance is low, though: 4.00 credits left (daily allowance). The 300 bonus credits are used up. The daily allowance resets at 06:00 Dhaka time on 29 Nov. A long build turn could hit the limit again partway through.

## 2. Branch, commit and GitHub sync

- Lovable project: branch `edit/ast-C23UU5ZT`, HEAD `b78838dfb59d65e2956c15cf3beda01f9dfc79c4` ("Fixed Step 4F review gaps"). The working tree is clean. The Step 4F draft edits were committed by the platform.
- Lovable's internal `origin/main` also points to `b78838d`.
- GitHub `mohosin2003-max/flamio-test` main is at `5b2baad5816da4c3e6eadeb8d965fdcd3d0cfca3` (28 Nov 18:18 UTC, "Track applied Burger Boost TEST reward-lock migration").
- **Not synchronized. The two have diverged:** GitHub has 110 commits that Lovable lacks, and Lovable has 32 that GitHub lacks.
  - GitHub carried the Step 4B source over by hand (commit `68ed880`) instead of syncing it.
  - GitHub has no Step 4E backup file.
  - GitHub's `supabase/config.toml` still says `zhfrwnkwumziizwpguxv`.
  - GitHub's migrations folder holds 4 new Burger Boost TEST migrations described as "already applied" (`20261128160126`, `20261128160410`, `20261128162159`, `20261128181516`), plus many Attendance release-candidate migrations.
- I can't see whether Git sync is connected from here, and the workspace has no GitHub API connection. The GitHub state above was read from the public repository.

## 3. Step 4B locked source in the Lovable project

| Check | Result |
|---|---|
| `RELEASE_LOCKS = { couponIssuance: false, checkout: false }` (burger-boost-reward-flow.ts:14) | PASS |
| `isReleaseOpen` opens only for a literal `true`, used at 8 server/lib call sites (claimReward, coupon issue/redeem, atomic order, assertRewardCheckoutAllowed, decideCompletion, reward-service echo) | PASS |
| Server-authoritative pricing: `applyAuthoritativePrices` re-prices lines in orders.functions.ts:247 | PASS (source) |
| Order idempotency mapping: `orderIdempotencyColumns` → `idempotency_key` on insert (orders.functions.ts:356), lookup at :402 | PASS (source) |
| `orders.idempotency_key` column + unique index in TEST database | UNVERIFIED. It exists only in a docs draft, and no tracked migration in either repo adds it. |
| Reward checkout and coupon issuance blocked in code | PASS |
| GitHub main locks | Also `false` / `false`. Same lock logic; it differs only in comments. |
| Focused tests (step4b-release-locks + order-pricing) | 34 pass, **2 fail** |

The 2 failures are stale test checks, not unlocked code. After Step 4F, the draft SQL contains the full live `complete_reward_session` body and the postcheck string literals, and both include `UPDATE burger_boost.sessions`. The tests "no writes to coupons, reservations, orders, settings or inventory" and "claim and reward checkout are fail-closed stubs" scan the whole file or the wrong slice, so they match that text.

## 4. Database targeting

- Lovable project: `.env` → `avwrptztixaketchgmsh`, and `supabase/config.toml` → `avwrptztixaketchgmsh`. PASS.
- GitHub main: `.env` → `avwrptztixaketchgmsh`, but `supabase/config.toml` → `zhfrwnkwumziizwpguxv` (stale).
- Production `psckjmopvxaqvroaltfu` appears in no config or env file in either repo, only in comments and docs. One exception on GitHub: the header comment of `supabase/migrations/20261123150100_attendance_production_base_release_candidate.sql` names it as the production target. That is an Attendance file inside a tracked migrations folder.

## 5. Minimal next steps (build mode, TEST only)

1. **Decide the source of truth (user decision).** GitHub main now claims the Step 4B lock migration is applied in TEST, while Lovable still treats it as an inert docs draft. Choose either:
   - A. Lovable is authoritative: keep the current tree and resolve GitHub separately.
   - B. GitHub is authoritative: bring GitHub's Burger Boost changes in, but only after deciding what happens to the Attendance migrations and the stale config.toml.
2. **Fix the 2 stale draft tests.** Only `src/lib/burger-boost-step4b-release-locks.test.mjs` changes:
   - scope the "no writes" check to the stub bodies and DDL sections;
   - exclude the embedded live `complete_reward_session` body and the postcheck string literals.

   Do not weaken the lock assertions themselves.
3. **Finish the open Step 4F checks** (no SQL execution). Confirm offline that the postcheck's body checks match the draft's own `complete_reward_session` text and would reject the original live body. Recompute the md5 values from the draft.
4. **Run the checks:** the full test suite (capped workers), `oj typecheck -b --noEmit` and `bun run build`.
5. **Verify the database, read-only, with your approval.** You run SELECT-only catalog queries in the TEST SQL Editor to confirm:
   - `public.orders.idempotency_key` and `orders_idempotency_key_uq` exist;
   - the applied lock objects exist (`bb_sessions_release_lock`, both constraints, the stubs).

   Until then, mark them UNVERIFIED.
6. **No unlocks, no migrations, no deploys, no production or Attendance changes.**

Approx cost: steps 2–4 are one small build turn. With 4 credits left, run it after the daily reset, or top up first.
