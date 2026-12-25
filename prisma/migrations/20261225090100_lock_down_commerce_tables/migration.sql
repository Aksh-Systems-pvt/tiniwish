-- Commerce is server-mediated (Prisma); Supabase clients authenticate only.
-- Keep all TiniWish tables inaccessible to public/anon/authenticated, even
-- when permissive Supabase default grants or older RLS policies exist.
-- The migration/owner connection still works. A separately provisioned
-- dedicated backend role can receive explicit policies and grants (see runbook).
BEGIN;
DO $$
DECLARE
  tbl text;
  role_name text;
  grantee_sql text;
  column_list text;
  pol record;
  fn text;
  tables CONSTANT text[] := ARRAY[
    'User','Address','Category','Product','ProductImage','ProductVariant',
    'Inventory','InventoryMovement','Cart','CartItem','Wishlist','WishlistItem',
    'Order','OrderItem','Payment','WebhookEvent','Shipment','Coupon','Review',
    'GiftMessage','ReturnRequest','Notification','Banner','AuditLog','SiteSetting','SearchLog'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    -- Deliberately fail if a required table was not migrated.
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    -- Eliminate previous permissive policies on these application-owned tables.
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, tbl);
    END LOOP;
    SELECT string_agg(format('%I', attname), ', ' ORDER BY attnum) INTO column_list
      FROM pg_attribute WHERE attrelid = format('public.%I', tbl)::regclass AND attnum > 0 AND NOT attisdropped;
    FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated'] LOOP
      IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        CONTINUE;
      END IF;
      grantee_sql := CASE WHEN role_name = 'PUBLIC' THEN 'PUBLIC' ELSE format('%I', role_name) END;
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %s', tbl, grantee_sql);
      -- Table-level REVOKE does NOT revoke previously granted column privileges.
      EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM %s', column_list, tbl, grantee_sql);
      IF role_name <> 'PUBLIC' AND (
        has_table_privilege(role_name, format('public.%I',tbl), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(role_name, format('public.%I',tbl), 'SELECT,INSERT,UPDATE,REFERENCES')
      ) THEN
        RAISE EXCEPTION 'Unexpected inherited browser privilege on % for %; review role memberships', tbl, role_name;
      END IF;
    END LOOP;
    -- If the operator already provisioned a non-owner backend role, allow its
    -- explicit table-level DML grants to operate through RLS. No grants to clients.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tiniwish_app') THEN
      EXECUTE format('CREATE POLICY tiniwish_server_access ON public.%I TO tiniwish_app USING (true) WITH CHECK (true)', tbl);
      EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.%I TO tiniwish_app', tbl);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated') AND pg_has_role(rolname, 'tiniwish_app', 'MEMBER')) THEN
        RAISE EXCEPTION 'Browser role must not be a member of tiniwish_app';
      END IF;
    END IF;
  END LOOP;

  -- Older RLS SQL included privileged helper RPCs. Remove browser EXECUTE
  -- without dropping functions that may be referenced by other objects.
  FOREACH fn IN ARRAY ARRAY['public.get_current_user_id()', 'public.is_admin_or_staff()'] LOOP
    IF to_regprocedure(fn) IS NOT NULL THEN
      -- Apply each revocation independently (including legacy direct grants).
      FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated'] LOOP
        IF role_name <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN CONTINUE; END IF;
        grantee_sql := CASE WHEN role_name = 'PUBLIC' THEN 'PUBLIC' ELSE format('%I',role_name) END;
        EXECUTE format('REVOKE ALL PRIVILEGES ON FUNCTION %s FROM %s', fn, grantee_sql);
        IF role_name <> 'PUBLIC' AND has_function_privilege(role_name,fn,'EXECUTE') THEN
          RAISE EXCEPTION 'Unexpected inherited browser RPC privilege on %', fn;
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- Establish constraints for all new/changed rows. Existing data is validated
-- separately after reconciliation; never silently rewrite payment/stock data.
ALTER TABLE public."Inventory" ADD CONSTRAINT inventory_nonnegative_reservation
  CHECK ("quantityAvailable" >= 0 AND "quantityReserved" >= 0 AND "quantityReserved" <= "quantityAvailable") NOT VALID;
ALTER TABLE public."CartItem" ADD CONSTRAINT cart_item_positive_quantity CHECK ("quantity" > 0) NOT VALID;
ALTER TABLE public."OrderItem" ADD CONSTRAINT order_item_positive_quantity CHECK ("quantity" > 0) NOT VALID;
ALTER TABLE public."Payment" ADD CONSTRAINT payment_positive_amount CHECK ("amount" >= 0 AND ("amountInPaise" IS NULL OR "amountInPaise" >= 0)) NOT VALID;
COMMIT;
