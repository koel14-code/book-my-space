-- ============================================================================
-- BOOK MY SPACE — Phase 05C Authentication & Automatic Profile Provisioning
-- ============================================================================
-- Purpose:
--   1. Automatically provisions a `public.profiles` row whenever a new user
--      registers in Supabase Auth (`auth.users`).
--   2. Always enforces the default `'Student'` role on self-registration,
--      ignoring any role submitted in client metadata.
--   3. Grants minimal least-privilege SQL access and RLS policies so an
--      authenticated user can read their own profile and update only
--      permitted personal fields (`full_name`, `department`, `institutional_id`).
--
-- Scope Notes:
--   - Forward-only migration; does NOT modify the deployed initial schema.
--   - Does NOT grant access to the other 6 tables (`spaces`, `facilities`,
--     `space_facilities`, `bookings`, `approval_history`, `booking_attachments`).
--   - Role assignment & authority authorization belong to Phase 05D / 05G.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Hardened Trigger Function: public.handle_new_user()
--    Inserts a default 'Student' profile when a row is inserted into auth.users.
--    If the supplied institutional_id conflicts with an existing profile's
--    UNIQUE constraint (`profiles_institutional_id_key`), retries safely with
--    institutional_id = NULL without modifying existing profiles or swallowing
--    other database errors.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_full_name text;
  v_department text;
  v_institutional_id text;
  v_constraint_name text;
BEGIN
  v_email := COALESCE(
    NULLIF(pg_catalog.btrim(NEW.email), ''),
    NEW.id::text || '@pending.local'
  );

  v_full_name := COALESCE(
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(pg_catalog.split_part(v_email, '@', 1), ''),
    'Campus Student'
  );

  v_department := NULLIF(
    pg_catalog.btrim(NEW.raw_user_meta_data ->> 'department'),
    ''
  );

  v_institutional_id := NULLIF(
    pg_catalog.btrim(NEW.raw_user_meta_data ->> 'institutional_id'),
    ''
  );

  -- Explicitly assign 'Student' regardless of any user-supplied metadata.
  -- Prevent duplicate profile creation for the same auth.users.id.
  BEGIN
    INSERT INTO public.profiles (
      id,
      full_name,
      email,
      department,
      institutional_id,
      role
    )
    VALUES (
      NEW.id,
      v_full_name,
      v_email,
      v_department,
      v_institutional_id,
      'Student'
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;
      IF v_constraint_name = 'profiles_institutional_id_key'
         AND v_institutional_id IS NOT NULL THEN
        INSERT INTO public.profiles (
          id,
          full_name,
          email,
          department,
          institutional_id,
          role
        )
        VALUES (
          NEW.id,
          v_full_name,
          v_email,
          v_department,
          NULL,
          'Student'
        )
        ON CONFLICT (id) DO NOTHING;
      ELSE
        RAISE;
      END IF;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Minimal Column-Level Grants & Row-Level Security Policies on public.profiles
--    - `anon` retains ZERO access.
--    - `authenticated` may ONLY SELECT own profile and UPDATE personal fields
--      (`full_name`, `department`, `institutional_id`).
--    - `id`, `email`, `role`, `created_at`, `updated_at` remain unmodifiable
--      by `authenticated` at the SQL privilege level.
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, department, institutional_id) ON public.profiles TO authenticated;

GRANT ALL ON public.profiles TO service_role;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);
