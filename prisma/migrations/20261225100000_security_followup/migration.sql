-- Reconcile staff roles that were present in schema.prisma but never migrated.
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'STORE_MANAGER' AFTER 'ADMIN';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'INVENTORY_MANAGER' AFTER 'STORE_MANAGER';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'ORDER_MANAGER' AFTER 'INVENTORY_MANAGER';

BEGIN;
CREATE TABLE public."RateLimitBucket" (
  "key" TEXT PRIMARY KEY,
  "count" INTEGER NOT NULL CHECK ("count" > 0),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "RateLimitBucket_expiresAt_idx" ON public."RateLimitBucket" ("expiresAt");
ALTER TABLE public."RateLimitBucket" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."RateLimitBucket" FROM PUBLIC;
DO $$
DECLARE r text; tbl text; cols text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON public."RateLimitBucket" FROM %I',r);
    END IF;
  END LOOP;
  -- Supabase's service key is only needed for Auth admin APIs. Remove its
  -- Data API access to application-owned commerce tables as defense in depth.
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'User','Address','Category','Product','ProductImage','ProductVariant',
      'Inventory','InventoryMovement','Cart','CartItem','Wishlist','WishlistItem',
      'Order','OrderItem','Payment','WebhookEvent','Shipment','Coupon','Review',
      'GiftMessage','ReturnRequest','Notification','Banner','AuditLog','SiteSetting','SearchLog'
    ] LOOP
      SELECT string_agg(format('%I', attname), ', ' ORDER BY attnum) INTO cols
      FROM pg_attribute WHERE attrelid = format('public.%I', tbl)::regclass AND attnum > 0 AND NOT attisdropped;
      EXECUTE format('REVOKE ALL ON public.%I FROM service_role', tbl);
      EXECUTE format('REVOKE ALL (%s) ON public.%I FROM service_role', cols,tbl);
      IF has_table_privilege('service_role',format('public.%I',tbl),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR has_any_column_privilege('service_role',format('public.%I',tbl),'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Unexpected service role access on %', tbl;
      END IF;
    END LOOP;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='tiniwish_app') THEN
    CREATE POLICY tiniwish_server_access ON public."RateLimitBucket" TO tiniwish_app USING (true) WITH CHECK (true);
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."RateLimitBucket" TO tiniwish_app;
  END IF;
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) AND has_table_privilege(r,'public."RateLimitBucket"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN
      RAISE EXCEPTION 'Unexpected browser access to rate-limit data';
    END IF;
  END LOOP;
END $$;
COMMIT;
