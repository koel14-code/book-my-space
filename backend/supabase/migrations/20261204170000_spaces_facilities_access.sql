-- ============================================================================
-- BOOK MY SPACE — Phase 05D Spaces & Facilities Read-Only RLS Access
-- ============================================================================
-- Purpose:
--   Grants authenticated campus users read-only SELECT access to active
--   spaces, available facilities, and active space-facility associations.
--
-- Scope Notes:
--   - Forward-only migration; does NOT modify deployed 05B/05C migrations.
--   - `anon` retains ZERO access.
--   - `authenticated` receives SELECT only (no INSERT, UPDATE, or DELETE).
--   - Does NOT modify grants or RLS on profiles, bookings, approval_history,
--     or booking_attachments.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON
  public.spaces,
  public.facilities,
  public.space_facilities
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
  public.spaces,
  public.facilities,
  public.space_facilities
TO authenticated;

GRANT ALL ON
  public.spaces,
  public.facilities,
  public.space_facilities
TO service_role;

-- 1. Authenticated users can read active campus spaces only
DROP POLICY IF EXISTS spaces_select_active ON public.spaces;
CREATE POLICY spaces_select_active
  ON public.spaces
  FOR SELECT
  TO authenticated
  USING (is_active = true AND (SELECT auth.uid()) IS NOT NULL);

-- 2. Authenticated users can read reusable facility definitions
DROP POLICY IF EXISTS facilities_select_authenticated ON public.facilities;
CREATE POLICY facilities_select_authenticated
  ON public.facilities
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

-- 3. Authenticated users can read facility associations belonging to active spaces
DROP POLICY IF EXISTS space_facilities_select_active_spaces ON public.space_facilities;
CREATE POLICY space_facilities_select_active_spaces
  ON public.space_facilities
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.spaces AS s
      WHERE s.id = space_facilities.space_id
        AND s.is_active = true
    )
  );
