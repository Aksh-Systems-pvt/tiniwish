-- Read-only/rolled-back checks. Run as the staging DB owner with the schema migrated.
BEGIN;
DO $$
DECLARE
  tbl text;
  r text;
  table_count integer := 0;
  tables CONSTANT text[] := ARRAY[
    'User','Address','Category','Product','ProductImage','ProductVariant',
    'Inventory','InventoryMovement','Cart','CartItem','Wishlist','WishlistItem',
    'Order','OrderItem','Payment','WebhookEvent','Shipment','Coupon','Review',
    'GiftMessage','ReturnRequest','Notification','Banner','AuditLog','SiteSetting','SearchLog','RateLimitBucket'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = format('public.%I',tbl)::regclass AND relrowsecurity) THEN
      RAISE EXCEPTION 'RLS missing on %',tbl;
    END IF;
    FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN CONTINUE; END IF;
      IF has_table_privilege(r, format('public.%I',tbl), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(r,format('public.%I',tbl),'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Browser role % has access to %',r,tbl;
      END IF;
    END LOOP;
    table_count := table_count + 1;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='Order_idempotencyKey_key' AND indexdef LIKE 'CREATE UNIQUE INDEX%') THEN
    RAISE EXCEPTION 'Missing unique order idempotency index';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='Payment_providerTransactionId_key' AND indexdef LIKE 'CREATE UNIQUE INDEX%') THEN
    RAISE EXCEPTION 'Missing unique payment transaction index';
  END IF;
  IF EXISTS (SELECT 1 FROM public."Inventory" WHERE "quantityAvailable" < 0 OR "quantityReserved" < 0 OR "quantityReserved" > "quantityAvailable") THEN
    RAISE EXCEPTION 'Inventory reconciliation required before validation';
  END IF;
  IF EXISTS (SELECT 1 FROM public."CartItem" WHERE "quantity" <= 0)
     OR EXISTS (SELECT 1 FROM public."OrderItem" WHERE "quantity" <= 0)
     OR EXISTS (SELECT 1 FROM public."Payment" WHERE "amount" < 0 OR "amountInPaise" < 0) THEN
    RAISE EXCEPTION 'Existing invalid quantity or payment rows require reconciliation';
  END IF;
  RAISE NOTICE '% application tables protected from client roles',table_count;
END $$;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM 1 FROM public."Payment" LIMIT 0;
    RAISE EXCEPTION 'Anonymous payment read unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    UPDATE public."User" SET "role" = 'ADMIN' WHERE false;
    RAISE EXCEPTION 'Authenticated role write unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public."Review" SET "isVerifiedBuyer" = true WHERE false;
    RAISE EXCEPTION 'Review trust flag write unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public."Order" SET "status" = 'PROCESSING' WHERE false;
    RAISE EXCEPTION 'Order state write unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
-- The app role is optional on staging (if a dedicated role has not yet been created).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='tiniwish_app') AND
     NOT has_table_privilege('tiniwish_app','public."Order"','SELECT') THEN
    RAISE EXCEPTION 'Dedicated backend role cannot read orders';
  END IF;
END $$;
ROLLBACK;
