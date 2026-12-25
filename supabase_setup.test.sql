-- Runs supabase_setup.sql on an empty Postgres and checks who can read what.
--   psql -v ON_ERROR_STOP=1 -f supabase_setup.test.sql
-- The first part stands in for what a Supabase project already has, including
-- its default of giving the public "anon" role access to every new table.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('test.user_id', true), '')::uuid $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;

\ir supabase_setup.sql

INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001');
INSERT INTO public.exit_listings
  (user_id, city, state, rent, lease_end_date, earliest_move_in_date, beds_baths, housing_type, description, contact)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Sample City', 'ST', 900, '2030-01-01', '2029-01-01', '1/1', 'apartment', 'Made-up listing', 'renter@example.com');

SET ROLE anon;
DO $$
BEGIN
  ASSERT (SELECT count(city) FROM public.exit_listings) = 1, 'signed-out readers can browse listings';
  BEGIN
    PERFORM contact FROM public.exit_listings;
    RAISE EXCEPTION 'FAILED: a signed-out reader can read contact';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM user_id FROM public.exit_listings;
    RAISE EXCEPTION 'FAILED: a signed-out reader can read user_id';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

SET ROLE authenticated;
DO $$
BEGIN
  ASSERT (SELECT contact FROM public.exit_listings) = 'renter@example.com', 'signed-in readers can see contact';
END $$;

-- The owner hides their listing. Someone else cannot. The WHERE matters: the app sends
-- one, and only then does Postgres also apply the read rule.
SET test.user_id = '00000000-0000-0000-0000-000000000002';
UPDATE public.exit_listings SET status = 'deleted' WHERE id IS NOT NULL;
SET test.user_id = '00000000-0000-0000-0000-000000000001';
DO $$ BEGIN
  ASSERT (SELECT status FROM public.exit_listings) = 'active', 'another person cannot hide a listing';
END $$;
UPDATE public.exit_listings SET status = 'deleted' WHERE id IS NOT NULL;
SET test.user_id = '00000000-0000-0000-0000-000000000002';
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.exit_listings) = 0, 'a hidden listing is not shown to other people';
END $$;
RESET ROLE;
SELECT 'exit board access checks passed' AS result;
