-- Extra fixture-only tests, never run on shared staging data.
BEGIN;
DO $$ BEGIN
  IF has_function_privilege('authenticated','public.get_current_user_id()','EXECUTE')
      OR has_function_privilege('anon','public.is_admin_or_staff()','EXECUTE') THEN
    RAISE EXCEPTION 'Legacy privileged RPC still accessible';
  END IF;
  IF has_function_privilege('anon','public.rls_auto_enable()','EXECUTE')
    OR has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE')
    OR has_function_privilege('service_role','public.rls_auto_enable()','EXECUTE') THEN
    RAISE EXCEPTION 'Platform helper still accessible';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_event_trigger WHERE evtname='fixture_rls_auto_enable' AND evtenabled <> 'D') THEN
    RAISE EXCEPTION 'Event trigger was disabled';
  END IF;
END $$;
SET LOCAL ROLE tiniwish_app;
INSERT INTO public."User" ("id","supabaseUid","email","updatedAt") VALUES ('fixture-a','auth-a','a@example.invalid',now());
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."User" WHERE id='fixture-a') THEN RAISE EXCEPTION 'Backend RLS policy not working'; END IF;
END $$;
INSERT INTO public."RateLimitBucket" ("key","count","expiresAt") VALUES ('fixture-bucket',1,CURRENT_TIMESTAMP+interval '5 minutes');
INSERT INTO public."RateLimitBucket" AS b ("key","count","expiresAt") VALUES ('fixture-bucket',1,CURRENT_TIMESTAMP+interval '5 minutes')
ON CONFLICT ("key") DO UPDATE SET "count"=LEAST(b."count"+1,11);
DO $$ BEGIN
 IF (SELECT "count" FROM public."RateLimitBucket" WHERE "key"='fixture-bucket') IS DISTINCT FROM 2 THEN
  RAISE EXCEPTION 'Rate limit atomic update failed';
 END IF;
END $$;
RESET ROLE;
ROLLBACK;
