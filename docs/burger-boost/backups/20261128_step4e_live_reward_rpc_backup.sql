-- ============================================================================
-- FLAMIO BURGER BOOST — STEP 4E LIVE REWARD RPC BACKUP EXPORT
-- BACKUP EXPORT ONLY. NOT AN EXECUTABLE MIGRATION. DO NOT RUN THIS FILE.
-- ============================================================================
-- Project ref   : avwrptztixaketchgmsh (approved TEST Supabase project ONLY)
-- Never         : production (psckjmopvxaqvroaltfu), Attendance Master
-- Capture date  : 2026-11-28
-- Capture method: SELECT-only query on pg_catalog.pg_proc / pg_catalog.pg_namespace
--                 using pg_get_functiondef(), pg_get_function_identity_arguments(),
--                 proargnames, pg_get_userbyid(proowner), prosecdef, proconfig, proacl.
--                 Run by the user in the TEST SQL Editor; pasted into the chat
--                 twice. Both pastes held the same text; the second one left out
--                 the trailing newline that pg_get_functiondef adds.
-- Secrets       : none. This file holds no keys, passwords, tokens or connection strings.
--
-- WHY THIS FILE IS INERT
--   Every definition below sits inside ONE SQL block comment (STEP4E-INERT-BACKUP-
--   BEGIN ... STEP4E-INERT-BACKUP-END). Running this file runs no statement.
--   None of the three definitions contains '/*' or '*/', so the comment cannot
--   end early.
--
-- EXACT TEXT RULE
--   For each function, the definition is exactly the lines between its
--   '==== BEGIN DEFINITION' and '==== END DEFINITION' marker lines. It has no
--   trailing newline and NO trailing semicolon, the same as pg_get_functiondef
--   output. SHA-256 below is of that exact text (UTF-8, LF line endings, no
--   trailing newline).
--
-- ----------------------------------------------------------------------------
-- burger_boost.claim_reward_reservation
--   identity_arguments : p_session_id uuid, p_user_id uuid
--   parameter_names    : {p_session_id,p_user_id}
--   function_owner     : burger_boost_owner
--   security_definer   : true  (SECURITY DEFINER)
--   function_settings  : {search_path=""}  (SET search_path TO '')
--   function_acl       : {burger_boost_owner=X/burger_boost_owner,service_role=X/burger_boost_owner}
--   returns / language : RETURNS jsonb / LANGUAGE plpgsql
--   definition length  : 2244 characters
--   definition sha256  : 300a8b19199f41fab69fc26955687498e2dfcedc390cfaa38e59928d759e2994
-- ----------------------------------------------------------------------------
-- burger_boost.complete_reward_session
--   identity_arguments : p_id uuid, p_user_id uuid, p_final_meter integer, p_telemetry_hash text
--   parameter_names    : {p_id,p_user_id,p_final_meter,p_telemetry_hash}
--   function_owner     : burger_boost_owner
--   security_definer   : true  (SECURITY DEFINER)
--   function_settings  : {search_path=""}  (SET search_path TO '')
--   function_acl       : {burger_boost_owner=X/burger_boost_owner,service_role=X/burger_boost_owner}
--   returns / language : RETURNS jsonb / LANGUAGE plpgsql
--   definition length  : 2130 characters
--   definition sha256  : ac3de351c2669ce500e948f1dfc2cfdbd7dc0b1cc4043de2e417681655992ed7
-- ----------------------------------------------------------------------------
-- burger_boost.place_order_with_reward
--   identity_arguments : p_user_id uuid, p_reservation_id uuid, p_idempotency_key text, p_order jsonb, p_items jsonb
--   parameter_names    : {p_user_id,p_reservation_id,p_idempotency_key,p_order,p_items}
--   function_owner     : burger_boost_owner
--   security_definer   : true  (SECURITY DEFINER)
--   function_settings  : {search_path=""}  (SET search_path TO '')
--   function_acl       : {burger_boost_owner=X/burger_boost_owner,service_role=X/burger_boost_owner}
--   returns / language : RETURNS jsonb / LANGUAGE plpgsql
--   definition length  : 7843 characters
--   definition sha256  : 0ac71f8e231862c9c4c04877a0040fe3828bc1c718056920017a686770b83159
-- ----------------------------------------------------------------------------
--
-- RESTORATION NOTES (TEST only; needs a separate, explicit approval; never production)
--   1. Restore ONLY from this file. Never restore from older docs drafts
--      (step58 / consolidated drafts). They are not proven identical to live.
--   2. Copy each definition verbatim from between its markers. Then append ';'
--      after the final '$function$', because the export has no terminating
--      semicolon. Change nothing else, including whitespace inside the body.
--   3. Run all three in one transaction as the owner:
--        BEGIN;
--        SET LOCAL ROLE burger_boost_owner;
--        <claim_reward_reservation definition>;
--        <complete_reward_session definition>;
--        <place_order_with_reward definition>;
--        -- owner + exact ACL (see note 4), then:
--        RESET ROLE;
--        COMMIT;
--   4. CREATE OR REPLACE keeps the function OID/identity, owner and current
--      ACL. It also re-applies SECURITY DEFINER and SET search_path TO '' from
--      the definition text. Any ALTER OWNER / REVOKE / GRANT run after the
--      capture (for example by the Step 4B draft) is NOT undone by it. So
--      re-assert, for each of the three signatures:
--        ALTER FUNCTION burger_boost.<fn>(<identity args>) OWNER TO burger_boost_owner;
--        REVOKE ALL ON FUNCTION burger_boost.<fn>(<identity args>) FROM PUBLIC, anon, authenticated;
--        GRANT EXECUTE ON FUNCTION burger_boost.<fn>(<identity args>) TO service_role;
--      (grantor must be burger_boost_owner, so run under SET LOCAL ROLE burger_boost_owner)
--   5. Verify after restore. For each function, all of these must hold:
--        pg_get_userbyid(proowner) = 'burger_boost_owner'
--        prosecdef = true
--        proconfig = '{search_path=""}'
--        proacl::text = '{burger_boost_owner=X/burger_boost_owner,service_role=X/burger_boost_owner}'
--        sha256 of pg_get_functiondef(oid) with its trailing newline removed = the sha256 listed above
-- ============================================================================

/* STEP4E-INERT-BACKUP-BEGIN — documentation only; nothing in this comment executes.

==== BEGIN DEFINITION: burger_boost.claim_reward_reservation ====
CREATE OR REPLACE FUNCTION burger_boost.claim_reward_reservation(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s burger_boost.sessions%ROWTYPE; cfg burger_boost.settings%ROWTYPE; r burger_boost.reward_reservations%ROWTYPE; c burger_boost.coupons%ROWTYPE; v_code text;
BEGIN
 SELECT * INTO s FROM burger_boost.sessions WHERE id=p_session_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND OR s.mode<>'reward' OR s.status<>'completed' THEN RETURN jsonb_build_object('result','not_eligible'); END IF;
 IF coalesce(s.awarded_discount_percent,0)<=0 THEN RETURN jsonb_build_object('result','no_reward'); END IF;
 SELECT * INTO r FROM burger_boost.reward_reservations WHERE session_id=p_session_id FOR UPDATE;
 IF FOUND THEN SELECT * INTO c FROM burger_boost.coupons WHERE id=r.coupon_id; RETURN jsonb_build_object('result','existing','id',r.id,'coupon_id',r.coupon_id,'coupon_code',c.code,'tier',r.tier,'discount_percent',r.discount_percent,'status',r.status,'expires_at',r.expires_at); END IF;
 SELECT * INTO cfg FROM burger_boost.settings WHERE singleton_key=true;
 IF NOT FOUND OR NOT cfg.reward_system_enabled THEN RETURN jsonb_build_object('result','reward_disabled'); END IF;
 v_code:='BB-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 INSERT INTO burger_boost.coupons(user_id,code,discount_percent,status,issued_at,expires_at) VALUES(p_user_id,v_code,least(s.awarded_discount_percent::numeric,cfg.reward_max_discount_percent::numeric),'active',pg_catalog.now(),pg_catalog.now()+make_interval(days=>cfg.reward_coupon_validity_days)) RETURNING * INTO c;
 INSERT INTO burger_boost.reward_reservations(user_id,session_id,dhaka_date,tier,discount_percent,status,expires_at,coupon_id) VALUES(p_user_id,p_session_id,(s.started_at AT TIME ZONE 'Asia/Dhaka')::date,'full',s.awarded_discount_percent::smallint,'reserved',pg_catalog.now()+make_interval(mins=>cfg.claim_expiry_minutes),c.id) RETURNING * INTO r;
 RETURN jsonb_build_object('result','reserved','id',r.id,'coupon_id',c.id,'coupon_code',c.code,'tier',r.tier,'discount_percent',r.discount_percent,'status',r.status,'expires_at',r.expires_at,'coupon_expires_at',c.expires_at);
END $function$
==== END DEFINITION: burger_boost.claim_reward_reservation ====

==== BEGIN DEFINITION: burger_boost.complete_reward_session ====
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
 UPDATE burger_boost.sessions SET status='completed',verified_score=greatest(p_final_meter,0),final_meter=p_final_meter,telemetry_hash=p_telemetry_hash,completed_at=v_now,allocated_tier=CASE WHEN v_pct>0 THEN 'full' ELSE NULL END,awarded_discount_percent=v_pct,updated_at=v_now WHERE id=s.id AND status='in_progress';
 RETURN jsonb_build_object('result',CASE WHEN v_pct>0 THEN 'reward_ready' ELSE 'no_reward' END,'final_meter',p_final_meter,'awarded_discount_percent',v_pct);
END $function$
==== END DEFINITION: burger_boost.complete_reward_session ====

==== BEGIN DEFINITION: burger_boost.place_order_with_reward ====
CREATE OR REPLACE FUNCTION burger_boost.place_order_with_reward(p_user_id uuid, p_reservation_id uuid, p_idempotency_key text, p_order jsonb, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  r burger_boost.reward_reservations%ROWTYPE;
  c burger_boost.coupons%ROWTYPE;
  cfg burger_boost.settings%ROWTYPE;
  v_order_id uuid;
  v_code text;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_delivery numeric := 0;
  v_total numeric := 0;
  v_item_count int := 0;
  v_existing uuid;
BEGIN
  IF (select auth.uid()) IS DISTINCT FROM p_user_id THEN RAISE EXCEPTION 'not authorized'; END IF;
  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN RAISE EXCEPTION 'invalid idempotency key'; END IF;
  IF coalesce(p_order->>'channel','online') <> 'online' THEN RAISE EXCEPTION 'reward checkout is online only'; END IF;
  IF coalesce(p_order->>'fulfillment','') NOT IN ('delivery','pickup') THEN RAISE EXCEPTION 'invalid fulfillment'; END IF;

  SELECT id INTO v_existing
  FROM public.orders
  WHERE idempotency_key=p_idempotency_key
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('result','existing_order','order_id',v_existing);
  END IF;

  SELECT * INTO cfg FROM burger_boost.settings WHERE singleton_key=true;
  IF NOT FOUND OR NOT cfg.reward_system_enabled THEN RETURN jsonb_build_object('result','reward_disabled'); END IF;

  SELECT * INTO r
  FROM burger_boost.reward_reservations
  WHERE id=p_reservation_id AND user_id=p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN RETURN jsonb_build_object('result','reservation_invalid'); END IF;

  IF r.status='redeemed' AND r.redeemed_order_id IS NOT NULL THEN
    RETURN jsonb_build_object('result','existing_order','order_id',r.redeemed_order_id);
  END IF;

  IF r.status <> 'reserved' THEN RETURN jsonb_build_object('result','reservation_invalid'); END IF;

  IF pg_catalog.now() >= r.expires_at THEN
    UPDATE burger_boost.reward_reservations SET status='expired'
    WHERE id=r.id AND status='reserved';
    IF r.coupon_id IS NOT NULL THEN
      UPDATE burger_boost.coupons SET status='expired'
      WHERE id=r.coupon_id AND status='active';
    END IF;
    RETURN jsonb_build_object('result','reservation_expired');
  END IF;

  IF r.coupon_id IS NULL THEN RAISE EXCEPTION 'coupon missing'; END IF;

  SELECT * INTO c
  FROM burger_boost.coupons
  WHERE id=r.coupon_id AND user_id=p_user_id
  FOR UPDATE;

  IF NOT FOUND OR c.status <> 'active' OR pg_catalog.now() >= c.expires_at THEN
    RETURN jsonb_build_object('result','coupon_invalid');
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items)=0 THEN
    RAISE EXCEPTION 'items required';
  END IF;

  IF coalesce(p_order->>'customer_name','')='' OR
     coalesce(p_order->>'customer_phone','')='' OR
     coalesce(p_order->>'fulfillment','')='' OR
     coalesce(p_order->>'payment_method','')='' OR
     coalesce(p_order->>'payment_label','')='' THEN
    RAISE EXCEPTION 'required order fields missing';
  END IF;

  WITH input_items AS (
    SELECT (x->>'product_id')::uuid AS product_id,
           nullif(x->>'variant_id','')::uuid AS variant_id,
           (x->>'quantity')::int AS quantity,
           x->>'combo_name' AS combo_name,
           x->>'combo_key' AS combo_key
    FROM jsonb_array_elements(p_items) x
  ),
  priced AS (
    SELECT i.*,p.slug AS product_slug,p.name AS product_name,p.is_available AS product_available,
           pv.name AS variant_name,pv.price AS variant_price,pv.is_available AS variant_available,p.base_price
    FROM input_items i
    JOIN public.products p ON p.id=i.product_id
    LEFT JOIN public.product_variants pv ON pv.id=i.variant_id AND pv.product_id=i.product_id
  )
  SELECT count(*),
         coalesce(sum((CASE WHEN variant_id IS NULL THEN base_price ELSE variant_price END)*quantity),0)
  INTO v_item_count,v_subtotal
  FROM priced
  WHERE quantity>0 AND product_available=true AND
        (variant_id IS NULL OR (variant_price IS NOT NULL AND variant_available=true));

  IF v_item_count <> jsonb_array_length(p_items) THEN
    RAISE EXCEPTION 'invalid or unavailable order item';
  END IF;

  IF v_subtotal < cfg.min_order_bdt THEN
    RETURN jsonb_build_object('result','below_minimum','minimum_order_bdt',cfg.min_order_bdt);
  END IF;

  IF p_order->>'fulfillment'='pickup' THEN
    v_delivery:=0;
  ELSE
    v_delivery:=greatest(coalesce((p_order->>'delivery_charge')::numeric,0),0);
    IF coalesce(p_order->>'address_line','')='' THEN
      RAISE EXCEPTION 'delivery address required';
    END IF;
  END IF;

  v_discount:=round(v_subtotal*least(r.discount_percent::numeric,cfg.reward_max_discount_percent::numeric)/100.0,2);
  v_total:=greatest(v_subtotal-v_discount+v_delivery,0);
  v_code:='FLM-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));

  INSERT INTO public.orders(
    code,user_id,customer_name,customer_phone,fulfillment,status,address_line,area,landmark,
    delivery_notes,pickup_note,zone_id,zone_name,estimated_time,payment_method,payment_label,
    coupon_code,subtotal,discount,delivery_charge,total,channel,order_kind,scheduled_for,
    scheduled_activate_at,payment_status,idempotency_key
  )
  VALUES(
    v_code,p_user_id,p_order->>'customer_name',p_order->>'customer_phone',p_order->>'fulfillment',
    CASE WHEN nullif(p_order->>'scheduled_for','') IS NULL THEN 'placed' ELSE 'scheduled' END,
    p_order->>'address_line',p_order->>'area',p_order->>'landmark',p_order->>'delivery_notes',
    CASE WHEN p_order->>'fulfillment'='pickup' THEN p_order->>'pickup_note' ELSE NULL END,
    CASE WHEN p_order->>'fulfillment'='delivery' THEN p_order->>'zone_id' ELSE NULL END,
    CASE WHEN p_order->>'fulfillment'='delivery' THEN p_order->>'zone_name' ELSE NULL END,
    p_order->>'estimated_time',p_order->>'payment_method',p_order->>'payment_label',
    c.code,v_subtotal,v_discount,v_delivery,v_total,'online',
    CASE WHEN nullif(p_order->>'scheduled_for','') IS NULL THEN 'regular' ELSE 'scheduled' END,
    nullif(p_order->>'scheduled_for',''),nullif(p_order->>'scheduled_activate_at',''),'unpaid',
    p_idempotency_key
  )
  RETURNING id INTO v_order_id;

  WITH input_items AS (
    SELECT (x->>'product_id')::uuid AS product_id,
           nullif(x->>'variant_id','')::uuid AS variant_id,
           (x->>'quantity')::int AS quantity,
           x->>'combo_name' AS combo_name,
           x->>'combo_key' AS combo_key
    FROM jsonb_array_elements(p_items) x
  ),
  priced AS (
    SELECT i.*,p.slug AS product_slug,p.name AS product_name,pv.name AS variant_name,
           pv.price AS variant_price,p.base_price
    FROM input_items i
    JOIN public.products p ON p.id=i.product_id
    LEFT JOIN public.product_variants pv ON pv.id=i.variant_id AND pv.product_id=i.product_id
  )
  INSERT INTO public.order_items(
    order_id,product_id,product_slug,product_name,variant_id,variant_name,
    quantity,unit_price,combo_name,combo_key
  )
  SELECT v_order_id,product_id,product_slug,product_name,variant_id,variant_name,
         quantity,CASE WHEN variant_id IS NULL THEN base_price ELSE variant_price END,
         combo_name,combo_key
  FROM priced;

  UPDATE burger_boost.reward_reservations
  SET status='redeemed',redeemed_order_id=v_order_id,redeemed_at=pg_catalog.now()
  WHERE id=r.id AND status='reserved';

  UPDATE burger_boost.coupons
  SET status='redeemed',redeemed_at=pg_catalog.now(),redeemed_order_id=v_order_id
  WHERE id=c.id AND status='active';

  PERFORM public.consume_inventory_for_order(v_order_id);

  RETURN jsonb_build_object(
    'result','order_created','order_id',v_order_id,'order_code',v_code,
    'subtotal',v_subtotal,'discount',v_discount,'delivery_charge',v_delivery,
    'total',v_total,'discount_percent',r.discount_percent,'coupon_code',c.code
  );
END
$function$
==== END DEFINITION: burger_boost.place_order_with_reward ====

STEP4E-INERT-BACKUP-END */
