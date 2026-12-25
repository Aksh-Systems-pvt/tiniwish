-- Disposable CI database ONLY: emulate Supabase's browser roles and a private backend.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE tiniwish_app NOLOGIN;
GRANT USAGE ON SCHEMA public TO anon, authenticated, tiniwish_app;
-- Emulate legacy permissive defaults, including column grants and helper RPCs.
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO anon, authenticated, PUBLIC;
GRANT UPDATE ("role"), SELECT ("email") ON public."User" TO authenticated;
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
CREATE POLICY legacy_user_write ON public."User" FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE FUNCTION public.get_current_user_id() RETURNS text LANGUAGE sql SECURITY DEFINER AS $$ SELECT 'fixture'::text $$;
CREATE FUNCTION public.is_admin_or_staff() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
GRANT EXECUTE ON FUNCTION public.get_current_user_id(), public.is_admin_or_staff() TO anon, authenticated;
