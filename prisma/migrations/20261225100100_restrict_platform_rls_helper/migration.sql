-- Some Supabase projects provision this SECURITY DEFINER event-trigger helper.
-- Event triggers do not require browser EXECUTE permission; keep the trigger.
BEGIN;
DO $$
DECLARE role_name text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.rls_auto_enable()') AND prorettype='event_trigger'::regtype) THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF EXISTS (SELECT FROM pg_roles WHERE rolname=role_name) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM %I',role_name);
        IF has_function_privilege(role_name,'public.rls_auto_enable()','EXECUTE') THEN
          RAISE EXCEPTION 'Unexpected inherited execute privilege on RLS helper for %', role_name;
        END IF;
      END IF;
    END LOOP;
  END IF;
END $$;
COMMIT;
