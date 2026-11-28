-- Burger Boost TEST Phase 1 release lock.
-- Matches the migration version already applied to TEST Supabase.
-- No historical session or order records are deleted or rewritten.
SET ROLE burger_boost_owner;
UPDATE burger_boost.settings
SET reward_system_enabled = false,
    updated_at = now()
WHERE singleton_key = true;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'burger_boost.coupons'::regclass
      AND conname = 'bb_coupons_phase1_locked'
      AND convalidated
  ) THEN
    RAISE EXCEPTION 'Reward coupon database lock is missing or not validated';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'burger_boost.sessions'::regclass
      AND tgname = 'bb_sessions_release_lock'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Reward session database lock trigger is missing';
  END IF;
END $$;
RESET ROLE;
