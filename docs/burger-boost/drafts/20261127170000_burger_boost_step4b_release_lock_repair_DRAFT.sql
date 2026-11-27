-- FLAMIO BURGER BOOST — STEP 4B RELEASE-LOCK SECURITY REPAIR (INACTIVE DRAFT — UNEXECUTED)
-- Target: TEST Supabase ONLY (avwrptztixaketchgmsh). NEVER production (psckjmopvxaqvroaltfu).
-- Kept in docs/ (not supabase/migrations) so no tooling applies it by accident.
-- Applying it requires a separate, explicit approval. Checkout and coupon
-- issuance remain explicitly LOCKED pending a separate release approval.
--
-- Scope (additive / fail-closed only):
--   1. bb_sessions_discount_locked CHECK (awarded_discount_percent = 0) NOT VALID
--      — enforces every new/updated session row; historical rows are NOT rewritten.
--   2. bb_coupons_phase1_locked CHECK (false) — validated (live audit: 0 rows).
--   3. BEFORE INSERT/UPDATE trigger on burger_boost.sessions forcing
--      awarded_discount_percent = 0 and allocated_tier = NULL, so the LIVE
--      complete_reward_session(uuid,uuid,integer,text) keeps its validation,
--      advisory lock, row lock, ownership, attempt, hard-cutoff, score and
--      telemetry behaviour but can no longer persist a positive award.
--      The function body itself is NOT replaced here: its exact live
--      definition has not been exported, so it cannot be safely preserved.
--   4. claim_reward_reservation(uuid,uuid) replaced with a fail-closed stub.
--   5. place_order_with_reward(uuid,uuid,text,jsonb,jsonb) replaced with a fail-closed stub.
-- Not touched: settings values, game_enabled, historical sessions, reservations,
-- orders, inventory, get_public_owner_max grants, cancel_order_and_restore_reward.

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. PREFLIGHT — stop (whole transaction rolls back) if any assumption differs.
-- ---------------------------------------------------------------------------
DO $pre$
BEGIN
  IF pg_catalog.to_regprocedure('burger_boost.complete_reward_session(uuid,uuid,integer,text)') IS NULL THEN
    RAISE EXCEPTION 'preflight: complete_reward_session(uuid,uuid,integer,text) missing';
  END IF;
  IF pg_catalog.to_regprocedure('burger_boost.claim_reward_reservation(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'preflight: claim_reward_reservation(uuid,uuid) missing';
  END IF;
  IF pg_catalog.to_regprocedure('burger_boost.place_order_with_reward(uuid,uuid,text,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'preflight: place_order_with_reward(uuid,uuid,text,jsonb,jsonb) missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_attribute
                  WHERE attrelid = 'burger_boost.sessions'::pg_catalog.regclass
                    AND attname = 'allocated_tier' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'preflight: burger_boost.sessions.allocated_tier missing';
  END IF;
  IF EXISTS (SELECT 1 FROM burger_boost.coupons) THEN
    RAISE EXCEPTION 'preflight: burger_boost.coupons is not empty; review before locking';
  END IF;
END $pre$;

SET LOCAL ROLE burger_boost_owner;

-- ---------------------------------------------------------------------------
-- 1. Session discount lock (NOT VALID: existing rows untouched, new writes enforced).
-- ---------------------------------------------------------------------------
DO $c1$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
                  WHERE conrelid = 'burger_boost.sessions'::pg_catalog.regclass
                    AND conname = 'bb_sessions_discount_locked') THEN
    ALTER TABLE burger_boost.sessions
      ADD CONSTRAINT bb_sessions_discount_locked CHECK (awarded_discount_percent = 0) NOT VALID;
  END IF;
END $c1$;

-- ---------------------------------------------------------------------------
-- 2. Coupon issuance lock (validated; preflight proved the table is empty).
-- ---------------------------------------------------------------------------
DO $c2$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
                  WHERE conrelid = 'burger_boost.coupons'::pg_catalog.regclass
                    AND conname = 'bb_coupons_phase1_locked') THEN
    ALTER TABLE burger_boost.coupons
      ADD CONSTRAINT bb_coupons_phase1_locked CHECK (false) NOT VALID;
  END IF;
END $c2$;
ALTER TABLE burger_boost.coupons VALIDATE CONSTRAINT bb_coupons_phase1_locked;

-- ---------------------------------------------------------------------------
-- 3. Zero-award trigger: positive awards from the live completion RPC are
--    coerced to 0 / NULL tier before the CHECK runs, so completion and score
--    recording keep working while no discount is ever persisted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION burger_boost.enforce_session_release_lock()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, burger_boost, pg_temp AS $fn$
BEGIN
  -- Release lock: coupon issuance and reward checkout remain locked.
  NEW.awarded_discount_percent := 0;
  NEW.allocated_tier := NULL;
  RETURN NEW;
END $fn$;
ALTER FUNCTION burger_boost.enforce_session_release_lock() OWNER TO burger_boost_owner;
REVOKE ALL ON FUNCTION burger_boost.enforce_session_release_lock() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS bb_sessions_release_lock ON burger_boost.sessions;
CREATE TRIGGER bb_sessions_release_lock
  BEFORE INSERT OR UPDATE ON burger_boost.sessions
  FOR EACH ROW EXECUTE FUNCTION burger_boost.enforce_session_release_lock();

-- ---------------------------------------------------------------------------
-- 4. Claim: fail closed. No coupon, reservation, allocation or any row write.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION burger_boost.claim_reward_reservation(p_session_id uuid, p_user_id uuid)
RETURNS pg_catalog.jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, burger_boost, pg_temp AS $fn$
BEGIN
  -- Coupon issuance is locked pending a separate release approval.
  RETURN pg_catalog.jsonb_build_object('result','release_locked');
END $fn$;

-- ---------------------------------------------------------------------------
-- 5. Reward checkout: fail closed. No order, item, redemption or inventory effect.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION burger_boost.place_order_with_reward(
  p_user_id uuid, p_reservation_id uuid, p_idempotency_key text, p_order jsonb, p_items jsonb)
RETURNS pg_catalog.jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, burger_boost, pg_temp AS $fn$
BEGIN
  -- Reward checkout is locked pending a separate release approval.
  RETURN pg_catalog.jsonb_build_object('result','release_locked');
END $fn$;

-- ---------------------------------------------------------------------------
-- 6. Ownership + service_role-only EXECUTE (get_public_owner_max untouched).
-- ---------------------------------------------------------------------------
DO $g$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
    'burger_boost.complete_reward_session(uuid,uuid,integer,text)',
    'burger_boost.claim_reward_reservation(uuid,uuid)',
    'burger_boost.place_order_with_reward(uuid,uuid,text,jsonb,jsonb)'] LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO burger_boost_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP; END $g$;

RESET ROLE;

-- ---------------------------------------------------------------------------
-- 7. POSTCHECK — any failure rolls the whole transaction back.
-- ---------------------------------------------------------------------------
DO $post$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
                  WHERE conname = 'bb_sessions_discount_locked'
                    AND conrelid = 'burger_boost.sessions'::pg_catalog.regclass) THEN
    RAISE EXCEPTION 'postcheck: bb_sessions_discount_locked missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
                  WHERE conname = 'bb_coupons_phase1_locked' AND convalidated
                    AND conrelid = 'burger_boost.coupons'::pg_catalog.regclass) THEN
    RAISE EXCEPTION 'postcheck: bb_coupons_phase1_locked missing or not validated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'burger_boost'
                AND p.proname IN ('complete_reward_session','claim_reward_reservation','place_order_with_reward')
                AND (NOT p.prosecdef
                     OR pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
                     OR pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'))) THEN
    RAISE EXCEPTION 'postcheck: reward RPC not SECURITY DEFINER or executable by anon/authenticated';
  END IF;
END $post$;

COMMIT;

-- ROLLBACK CONSIDERATIONS (do NOT run unless a separate approval says so):
-- * The two constraints and the trigger are pure additions and can be removed with
--     ALTER TABLE burger_boost.sessions DROP CONSTRAINT bb_sessions_discount_locked;
--     ALTER TABLE burger_boost.coupons  DROP CONSTRAINT bb_coupons_phase1_locked;
--     DROP TRIGGER bb_sessions_release_lock ON burger_boost.sessions;
--     DROP FUNCTION burger_boost.enforce_session_release_lock();
--   Removing them RE-OPENS positive awards and coupon inserts; only do so as part
--   of an approved release.
-- * claim_reward_reservation / place_order_with_reward stubs replace the live bodies.
--   Before applying, export the exact live definitions (pg_get_functiondef) and store
--   them next to this draft; restoring means re-running those exports. Do not restore
--   from older docs drafts — they are not proven identical to the live bodies.
-- * The one historical session row with a non-zero award is not rewritten by this
--   draft. If that row is ever UPDATEd, the trigger sets its award to 0.
-- * complete_reward_session still RETURNS whatever award it computes in its JSON
--   echo; the app rejects any non-zero echo as a lock violation (fail closed).
--   Replacing its body needs the exact live definition export first.
