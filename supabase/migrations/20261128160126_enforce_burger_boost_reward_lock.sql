-- Burger Boost Phase 1 safety lock. TEST-first and idempotent.
-- Keep the table owner explicit because these tables are owned by burger_boost_owner.
SET ROLE burger_boost_owner;

UPDATE burger_boost.settings
SET reward_system_enabled = false,
    updated_at = now()
WHERE singleton_key = true;

CREATE OR REPLACE FUNCTION burger_boost.enforce_reward_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, burger_boost
AS $$
BEGIN
  IF TG_TABLE_NAME = 'sessions' THEN
    IF COALESCE(NEW.awarded_discount_percent, 0) <> 0 THEN
      RAISE EXCEPTION 'reward issuance is disabled';
    END IF;
  ELSIF TG_TABLE_NAME = 'coupons' THEN
    RAISE EXCEPTION 'reward coupon issuance is disabled';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bb_lock_session_awards ON burger_boost.sessions;
CREATE TRIGGER bb_lock_session_awards
BEFORE INSERT OR UPDATE OF awarded_discount_percent ON burger_boost.sessions
FOR EACH ROW EXECUTE FUNCTION burger_boost.enforce_reward_lock();

DROP TRIGGER IF EXISTS bb_lock_coupon_issuance ON burger_boost.coupons;
CREATE TRIGGER bb_lock_coupon_issuance
BEFORE INSERT ON burger_boost.coupons
FOR EACH ROW EXECUTE FUNCTION burger_boost.enforce_reward_lock();

-- Cover the reward-reservation date FK; no existing data is rewritten.
CREATE INDEX IF NOT EXISTS bb_res_dhaka_date_idx
ON burger_boost.reward_reservations (dhaka_date);

RESET ROLE;
