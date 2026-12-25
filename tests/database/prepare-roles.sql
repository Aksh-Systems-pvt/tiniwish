-- Disposable CI database ONLY: emulate Supabase's browser roles and a private backend.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE tiniwish_app NOLOGIN;
GRANT USAGE ON SCHEMA public TO anon, authenticated, tiniwish_app;
-- Emulate legacy permissive defaults, including column grants and helper RPCs.
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role, PUBLIC;
GRANT UPDATE ("role"), SELECT ("email") ON public."User" TO authenticated;
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
CREATE POLICY legacy_user_write ON public."User" FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE FUNCTION public.get_current_user_id() RETURNS text LANGUAGE sql SECURITY DEFINER AS $$ SELECT 'fixture'::text $$;
CREATE FUNCTION public.is_admin_or_staff() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
GRANT EXECUTE ON FUNCTION public.get_current_user_id(), public.is_admin_or_staff() TO anon, authenticated;

-- Emulate a Supabase-provisioned privileged event-trigger helper.
CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN NULL; END $$;
CREATE EVENT TRIGGER fixture_rls_auto_enable ON ddl_command_end EXECUTE FUNCTION public.rls_auto_enable();
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC, anon, authenticated, service_role;
