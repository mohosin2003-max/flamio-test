-- FLAMIO BURGER BOOST — STEP 4B RELEASE-LOCK SECURITY REPAIR (INACTIVE DRAFT — UNEXECUTED)
-- Target: TEST Supabase ONLY (avwrptztixaketchgmsh). NEVER production (psckjmopvxaqvroaltfu).
-- Kept in docs/ (not supabase/migrations) so no tooling applies it by accident.
-- Applying it requires a separate, explicit approval. Checkout and coupon
-- issuance remain explicitly LOCKED pending a separate release approval.
--
-- Step 4E revision: corrected against the live pg_get_functiondef export captured
-- 2026-11-28 from avwrptztixaketchgmsh, stored inert in
--   docs/burger-boost/backups/20261128_step4e_live_reward_rpc_backup.sql
--
-- Scope (additive / fail-closed only):
--   1. bb_sessions_discount_locked CHECK (awarded_discount_percent = 0) NOT VALID
--      — enforces every new/updated session row; historical rows are NOT rewritten.
--   2. bb_coupons_phase1_locked CHECK (false) — validated (live audit: 0 rows).
--   3. BEFORE INSERT/UPDATE trigger on burger_boost.sessions forcing
--      awarded_discount_percent = 0 and allocated_tier = NULL (defence in depth).
--   4. complete_reward_session(p_id uuid, p_user_id uuid, p_final_meter integer,
--      p_telemetry_hash text) replaced with the EXACT live definition plus exactly
--      one added line, `v_pct := 0;`, directly after the existing owner-max cap.
--      Validation, advisory lock, row lock, ownership, daily-attempt check, expiry,
--      reward_disabled branch, and the verified_score / final_meter / telemetry_hash /
--      completed_at / status / updated_at update are unchanged. Result: the row
--      stores awarded_discount_percent 0 and allocated_tier NULL, and the JSON
--      response is always result 'no_reward' with awarded_discount_percent 0. This
--      fixes the previous draft, where the live body still echoed a positive v_pct
--      that the app's lock-closed echo check rejects. That made completion fail
--      even though the trigger zeroed the row.
--   5. claim_reward_reservation(p_session_id uuid, p_user_id uuid) replaced with a
--      fail-closed stub (live signature and parameter names kept).
--   6. place_order_with_reward(p_user_id uuid, p_reservation_id uuid,
--      p_idempotency_key text, p_order jsonb, p_items jsonb) replaced with a
--      fail-closed stub (live signature and parameter names kept).
--   All replaced functions and the trigger helper use SET search_path TO '' (as live).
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
  -- Live parameter names and owner must still match the Step 4E export.
  IF EXISTS (SELECT 1
               FROM (VALUES
                 ('burger_boost.complete_reward_session(uuid,uuid,integer,text)',
                  ARRAY['p_id','p_user_id','p_final_meter','p_telemetry_hash']),
                 ('burger_boost.claim_reward_reservation(uuid,uuid)',
                  ARRAY['p_session_id','p_user_id']),
                 ('burger_boost.place_order_with_reward(uuid,uuid,text,jsonb,jsonb)',
                  ARRAY['p_user_id','p_reservation_id','p_idempotency_key','p_order','p_items'])
               ) AS v(sig, names)
               JOIN pg_catalog.pg_proc p
                 ON p.oid = pg_catalog.to_regprocedure(v.sig)::pg_catalog.oid
              WHERE p.proargnames IS DISTINCT FROM v.names::text[]
                 OR pg_catalog.pg_get_userbyid(p.proowner) <> 'burger_boost_owner') THEN
    RAISE EXCEPTION 'preflight: live parameter names or owner differ from the Step 4E export';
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
-- 3. Zero-award trigger (defence in depth): any write to a session row is
--    coerced to 0 / NULL tier before the CHECK runs. Only assigns NEW fields,
--    so it needs no non-empty search_path.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION burger_boost.enforce_session_release_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $fn$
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
-- 4. Completion: EXACT live definition (Step 4E backup) + one added line
--    `v_pct := 0;` after the owner-max cap. Nothing else differs.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION burger_boost.complete_reward_session(p_id uuid, p_user_id uuid, p_final_meter integer, p_telemetry_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_now timestamptz:=pg_catalog.now(); s burger_boost.sessions%ROWTYPE; cfg burger_boost.settings%ROWTYPE; v_meter int; v_pct int;
BEGIN
 IF p_id IS NULL OR p_user_id IS NULL OR p_final_meter IS NULL OR p_telemetry_hash IS NULL OR p_telemetry_hash !~ '^[0-9a-f]{64}$' THEN RETURN jsonb_build_object('result','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(pg_catalog.hashtextextended('bb58:reward:'||p_user_id::text,0));
 SELECT * INTO s FROM burger_boost.sessions WHERE id=p_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND OR s.mode<>'reward' OR s.status<>'in_progress' THEN RETURN jsonb_build_object('result','not_eligible'); END IF;
 IF NOT EXISTS (SELECT 1 FROM burger_boost.daily_reward_attempts x WHERE x.session_id=s.id AND x.user_id=p_user_id) THEN RETURN jsonb_build_object('result','integrity_violation'); END IF;
 IF v_now>s.expires_at THEN UPDATE burger_boost.sessions SET status='expired',updated_at=v_now WHERE id=s.id AND status='in_progress'; RETURN jsonb_build_object('result','expired'); END IF;
 SELECT * INTO cfg FROM burger_boost.settings WHERE singleton_key=true;
 IF NOT FOUND OR NOT cfg.reward_system_enabled THEN RETURN jsonb_build_object('result','reward_disabled','awarded_discount_percent',0); END IF;
 v_meter:=least(greatest(p_final_meter,0),100);
 v_pct:=floor(cfg.reward_default_discount_percent*v_meter/100.0)::int;
 v_pct:=least(v_pct,cfg.reward_max_discount_percent);
 v_pct := 0;
 UPDATE burger_boost.sessions SET status='completed',verified_score=greatest(p_final_meter,0),final_meter=p_final_meter,telemetry_hash=p_telemetry_hash,completed_at=v_now,allocated_tier=CASE WHEN v_pct>0 THEN 'full' ELSE NULL END,awarded_discount_percent=v_pct,updated_at=v_now WHERE id=s.id AND status='in_progress';
 RETURN jsonb_build_object('result',CASE WHEN v_pct>0 THEN 'reward_ready' ELSE 'no_reward' END,'final_meter',p_final_meter,'awarded_discount_percent',v_pct);
END $function$;

-- ---------------------------------------------------------------------------
-- 5. Claim: fail closed. No coupon, reservation, allocation or any row write.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION burger_boost.claim_reward_reservation(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Coupon issuance is locked pending a separate release approval.
  RETURN pg_catalog.jsonb_build_object('result','release_locked');
END $function$;

-- ---------------------------------------------------------------------------
-- 6. Reward checkout: fail closed. No order, item, redemption or inventory effect.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION burger_boost.place_order_with_reward(p_user_id uuid, p_reservation_id uuid, p_idempotency_key text, p_order jsonb, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Reward checkout is locked pending a separate release approval.
  RETURN pg_catalog.jsonb_build_object('result','release_locked');
END $function$;

-- ---------------------------------------------------------------------------
-- 7. Ownership + service_role-only EXECUTE (get_public_owner_max untouched).
--    Run as burger_boost_owner, so the resulting ACL equals the captured live ACL
--    {burger_boost_owner=X/burger_boost_owner,service_role=X/burger_boost_owner}.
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
-- 8. POSTCHECK — any failure rolls the whole transaction back.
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
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger
                  WHERE tgname = 'bb_sessions_release_lock' AND NOT tgisinternal
                    AND tgrelid = 'burger_boost.sessions'::pg_catalog.regclass) THEN
    RAISE EXCEPTION 'postcheck: bb_sessions_release_lock trigger missing';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'burger_boost'
                AND p.proname IN ('complete_reward_session','claim_reward_reservation','place_order_with_reward')
                AND (NOT p.prosecdef
                     OR pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
                     OR pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'))) THEN
    RAISE EXCEPTION 'postcheck: reward RPC not SECURITY DEFINER or executable by anon/authenticated';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'burger_boost'
         AND p.proname IN ('complete_reward_session','claim_reward_reservation','place_order_with_reward')
         AND pg_catalog.pg_get_userbyid(p.proowner) = 'burger_boost_owner'
         AND p.proconfig = ARRAY['search_path=""']::text[]
         AND p.proacl::text = '{burger_boost_owner=X/burger_boost_owner,service_role=X/burger_boost_owner}') <> 3 THEN
    RAISE EXCEPTION 'postcheck: reward RPC owner, search_path or ACL differs from the captured live values';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc
                  WHERE oid = 'burger_boost.enforce_session_release_lock()'::pg_catalog.regprocedure
                    AND proconfig = ARRAY['search_path=""']::text[]) THEN
    RAISE EXCEPTION 'postcheck: enforce_session_release_lock search_path is not empty';
  END IF;
END $post$;

COMMIT;

-- ROLLBACK (do NOT run unless a separate approval says so; TEST only, never production):
-- 1. Remove the additions made by this draft:
--      DROP TRIGGER IF EXISTS bb_sessions_release_lock ON burger_boost.sessions;
--      DROP FUNCTION IF EXISTS burger_boost.enforce_session_release_lock();
--      ALTER TABLE burger_boost.sessions DROP CONSTRAINT IF EXISTS bb_sessions_discount_locked;
--      ALTER TABLE burger_boost.coupons  DROP CONSTRAINT IF EXISTS bb_coupons_phase1_locked;
--    Removing them RE-OPENS positive awards and coupon inserts; only do so as part
--    of an approved rollback or release.
-- 2. Restore ALL THREE functions (complete_reward_session, claim_reward_reservation,
--    place_order_with_reward) from their exact live definitions in
--      docs/burger-boost/backups/20261128_step4e_live_reward_rpc_backup.sql
--    Copy each definition verbatim from between its markers and append ';'. The
--    export has no trailing semicolon. Run them under SET LOCAL ROLE
--    burger_boost_owner in one transaction. Each restored definition re-applies
--    SECURITY DEFINER and SET search_path TO ''.
--    Do NOT restore from older docs drafts (step58 / consolidated). They are not
--    the live bodies.
-- 3. CREATE OR REPLACE keeps each function's identity (OID, signature), owner and
--    current ACL. It does not undo the explicit ALTER OWNER / REVOKE / GRANT in
--    section 7. So re-assert the captured values for each signature:
--      owner burger_boost_owner (ALTER FUNCTION ... OWNER TO burger_boost_owner);
--      REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;
--    and verify proacl::text is exactly
--      {burger_boost_owner=X/burger_boost_owner,service_role=X/burger_boost_owner}
--    with prosecdef = true and proconfig = {search_path=""}.
-- 4. The one historical session row with a non-zero award is not rewritten by this
--    draft. While the trigger exists, any UPDATE to that row sets its award to 0.
