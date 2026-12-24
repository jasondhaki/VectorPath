-- Optional accounts (D28). Applied once to the Neon project that hosts sign-in; separate from the Prisma schema.
-- The app holds no database password: it calls the Neon Data API with the signed-in person's own token, and these
-- grants and row policies are what keep one account away from another.

CREATE TABLE public.saved_profile (
  user_id uuid PRIMARY KEY DEFAULT (auth.user_id())::uuid REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  data jsonb NOT NULL CHECK (octet_length(data::text) <= 200000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.saved_profile ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_saved_profile ON public.saved_profile FOR ALL TO authenticated
  USING (user_id = (SELECT auth.user_id())::uuid) WITH CHECK (user_id = (SELECT auth.user_id())::uuid);

-- Deletes the caller only; sessions, credentials and the saved profile cascade.
CREATE FUNCTION public.delete_my_account() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$ DELETE FROM neon_auth."user" WHERE id = (SELECT auth.user_id())::uuid $$;

REVOKE ALL ON public.saved_profile FROM PUBLIC, anonymous;
REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anonymous;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.saved_profile TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
