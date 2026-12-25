-- Extra fixture-only tests, never run on shared staging data.
BEGIN;
DO $$ BEGIN
  IF has_function_privilege('authenticated','public.get_current_user_id()','EXECUTE')
      OR has_function_privilege('anon','public.is_admin_or_staff()','EXECUTE') THEN
    RAISE EXCEPTION 'Legacy privileged RPC still accessible';
  END IF;
END $$;
SET LOCAL ROLE tiniwish_app;
INSERT INTO public."User" ("id","supabaseUid","email","updatedAt") VALUES ('fixture-a','auth-a','a@example.invalid',now());
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."User" WHERE id='fixture-a') THEN RAISE EXCEPTION 'Backend RLS policy not working'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
