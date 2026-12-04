-- ============================================================================
-- BOOK MY SPACE — Phase 06C Admin Dashboard & Space Management (Forward-Only)
-- ============================================================================
-- Purpose:
--   1. Grants Admin-only SELECT visibility for inactive spaces and their
--      facility links without exposing inactive spaces to Student/Faculty users
--      and without modifying `public.bookings` RLS policies.
--   2. Exposes `public.admin_get_dashboard_summary()` returning aggregate-only
--      space, booking-status, and per-space utilization metrics (zero student
--      PII, purposes, notes, or attachment metadata).
--   3. Exposes hardened Admin-only `SECURITY DEFINER` RPCs for space and
--      facility management:
--        - `public.admin_create_space(...)`
--        - `public.admin_update_space(...)`
--        - `public.admin_set_space_active(...)`
--        - `public.admin_create_facility(...)`
--   4. Protects capacity reductions against active upcoming Confirmed and
--      Pending Approval bookings, keeps slugs stable on edit unless explicitly
--      changed, synchronizes `public.space_facilities` atomically, and soft-
--      deactivates spaces (`is_active = false`) while preserving all bookings,
--      approval history, attachments, and notifications.
--
-- Scope Notes:
--   - Forward-only migration; does NOT alter previously deployed migrations.
--   - Preserves existing `public.bookings` RLS and client write revocations on
--     `public.spaces`, `public.facilities`, and `public.space_facilities`.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Admin-Only Read Policies for Inactive Spaces & Facility Associations
--    Preserves existing `spaces_select_active`, `facilities_select_authenticated`,
--    `space_facilities_select_active_spaces`, and `spaces_select_for_authorized_bookings`.
--    Does NOT alter `public.bookings` RLS policies.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS spaces_select_admin ON public.spaces;
CREATE POLICY spaces_select_admin
  ON public.spaces
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'Admin'
    )
  );

DROP POLICY IF EXISTS space_facilities_select_admin ON public.space_facilities;
CREATE POLICY space_facilities_select_admin
  ON public.space_facilities
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'Admin'
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Admin Aggregate Dashboard Summary RPC: public.admin_get_dashboard_summary()
--    Returns aggregate space counts, booking counts, and per-space utilization
--    summaries without exposing student PII, purposes, notes, or attachments.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_dashboard_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_campus_now timestamp;
  v_total_spaces integer := 0;
  v_active_spaces integer := 0;
  v_inactive_spaces integer := 0;
  v_available_spaces integer := 0;
  v_maintenance_spaces integer := 0;
  v_total_bookings integer := 0;
  v_pending_approvals integer := 0;
  v_confirmed_bookings integer := 0;
  v_rejected_bookings integer := 0;
  v_cancelled_bookings integer := 0;
  v_utilization jsonb := '[]'::jsonb;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to access the Admin dashboard.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may access the Admin dashboard.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';

  SELECT
    pg_catalog.count(*)::integer,
    pg_catalog.count(*) FILTER (WHERE s.is_active)::integer,
    pg_catalog.count(*) FILTER (WHERE NOT s.is_active)::integer,
    pg_catalog.count(*) FILTER (
      WHERE s.is_active AND s.availability_status = 'Available'
    )::integer,
    pg_catalog.count(*) FILTER (
      WHERE s.is_active AND s.availability_status = 'Under Maintenance'
    )::integer
  INTO
    v_total_spaces,
    v_active_spaces,
    v_inactive_spaces,
    v_available_spaces,
    v_maintenance_spaces
  FROM public.spaces AS s;

  SELECT
    pg_catalog.count(*)::integer,
    pg_catalog.count(*) FILTER (WHERE b.status = 'Pending Approval')::integer,
    pg_catalog.count(*) FILTER (WHERE b.status = 'Confirmed')::integer,
    pg_catalog.count(*) FILTER (WHERE b.status = 'Rejected')::integer,
    pg_catalog.count(*) FILTER (WHERE b.status = 'Cancelled')::integer
  INTO
    v_total_bookings,
    v_pending_approvals,
    v_confirmed_bookings,
    v_rejected_bookings,
    v_cancelled_bookings
  FROM public.bookings AS b;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'space_id', u.space_id,
        'slug', u.slug,
        'space_name', u.space_name,
        'space_code', u.space_code,
        'category', u.category,
        'building', u.building,
        'capacity', u.capacity,
        'availability_status', u.availability_status,
        'is_active', u.is_active,
        'total_bookings', u.total_bookings,
        'confirmed_bookings', u.confirmed_bookings,
        'pending_bookings', u.pending_bookings,
        'upcoming_active_bookings', u.upcoming_active_bookings,
        'confirmed_hours', u.confirmed_hours
      )
      ORDER BY u.confirmed_bookings DESC, u.total_bookings DESC, u.space_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_utilization
  FROM (
    SELECT
      s.id AS space_id,
      s.slug,
      s.name AS space_name,
      s.code AS space_code,
      s.category,
      s.building,
      s.capacity,
      s.availability_status,
      s.is_active,
      pg_catalog.count(b.id)::integer AS total_bookings,
      pg_catalog.count(b.id) FILTER (WHERE b.status = 'Confirmed')::integer AS confirmed_bookings,
      pg_catalog.count(b.id) FILTER (WHERE b.status = 'Pending Approval')::integer AS pending_bookings,
      pg_catalog.count(b.id) FILTER (
        WHERE b.status IN ('Confirmed', 'Pending Approval')
          AND pg_catalog.upper(b.slot_range) > v_campus_now
      )::integer AS upcoming_active_bookings,
      pg_catalog.round(
        COALESCE(
          pg_catalog.sum(
            EXTRACT(EPOCH FROM (pg_catalog.upper(b.slot_range) - pg_catalog.lower(b.slot_range))) / 3600.0
          ) FILTER (WHERE b.status = 'Confirmed'),
          0
        )::numeric,
        2
      ) AS confirmed_hours
    FROM public.spaces AS s
    LEFT JOIN public.bookings AS b
      ON b.space_id = s.id
    GROUP BY
      s.id,
      s.slug,
      s.name,
      s.code,
      s.category,
      s.building,
      s.capacity,
      s.availability_status,
      s.is_active
  ) AS u;

  RETURN pg_catalog.jsonb_build_object(
    'total_spaces', v_total_spaces,
    'active_spaces', v_active_spaces,
    'inactive_spaces', v_inactive_spaces,
    'available_spaces', v_available_spaces,
    'maintenance_spaces', v_maintenance_spaces,
    'total_bookings', v_total_bookings,
    'pending_approvals', v_pending_approvals,
    'confirmed_bookings', v_confirmed_bookings,
    'rejected_bookings', v_rejected_bookings,
    'cancelled_bookings', v_cancelled_bookings,
    'space_utilization', v_utilization
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_dashboard_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_summary() TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Admin Facility Creation RPC: public.admin_create_facility(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_facility(
  p_name text,
  p_icon_key text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  name text,
  icon_key text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_name text;
  v_icon_key text;
  v_created public.facilities%ROWTYPE;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to manage facilities.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may create facilities.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_name := pg_catalog.btrim(COALESCE(p_name, ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'Facility name is required.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF pg_catalog.char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'Facility name must not exceed 80 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_icon_key := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_icon_key, ''))), '');
  IF v_icon_key IS NOT NULL AND (
    pg_catalog.char_length(v_icon_key) > 40
    OR v_icon_key !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ) THEN
    RAISE EXCEPTION 'Facility icon key must be lowercase alphanumeric/hyphenated and up to 40 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.facilities AS f
    WHERE pg_catalog.lower(f.name) = pg_catalog.lower(v_name)
  ) THEN
    RAISE EXCEPTION 'A facility with this name already exists.'
      USING ERRCODE = 'unique_violation';
  END IF;

  INSERT INTO public.facilities (name, icon_key)
  VALUES (v_name, v_icon_key)
  RETURNING * INTO v_created;

  RETURN QUERY
  SELECT
    v_created.id,
    v_created.name,
    v_created.icon_key,
    v_created.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_facility(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_facility(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Admin Create Space RPC: public.admin_create_space(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_space(
  p_name text,
  p_code text,
  p_category text,
  p_building text,
  p_floor text,
  p_capacity integer,
  p_description text DEFAULT '',
  p_availability_status text DEFAULT 'Available',
  p_permitted_activities text[] DEFAULT '{}',
  p_booking_type text DEFAULT 'Direct',
  p_requires_permission_letter boolean DEFAULT false,
  p_responsible_authority text DEFAULT NULL,
  p_facility_ids uuid[] DEFAULT '{}',
  p_slug text DEFAULT NULL,
  p_image_url text DEFAULT NULL,
  p_is_active boolean DEFAULT true
)
RETURNS TABLE (
  id uuid,
  slug text,
  name text,
  code text,
  category text,
  broad_category text,
  building text,
  floor text,
  capacity integer,
  description text,
  availability_status text,
  permitted_activities text[],
  booking_type text,
  requires_permission_letter boolean,
  responsible_authority text,
  image_url text,
  is_active boolean,
  created_at timestamptz,
  updated_at timestamptz,
  facility_ids uuid[],
  facility_names text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_name text;
  v_code text;
  v_category text;
  v_broad_category text;
  v_building text;
  v_floor text;
  v_description text;
  v_availability_status text;
  v_permitted_activities text[];
  v_booking_type text;
  v_requires_permission_letter boolean;
  v_responsible_authority text;
  v_facility_ids uuid[];
  v_valid_facility_count integer;
  v_slug text;
  v_base_slug text;
  v_image_url text;
  v_is_active boolean;
  v_created public.spaces%ROWTYPE;
  v_return_facility_ids uuid[];
  v_return_facility_names text[];
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a campus space.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may create campus spaces.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_name := pg_catalog.btrim(COALESCE(p_name, ''));
  IF v_name = '' OR pg_catalog.char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'Space name is required and must not exceed 160 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_code := pg_catalog.btrim(COALESCE(p_code, ''));
  IF v_code = '' OR pg_catalog.char_length(v_code) > 40 THEN
    RAISE EXCEPTION 'Space code is required and must not exceed 40 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.spaces AS s
    WHERE pg_catalog.lower(s.code) = pg_catalog.lower(v_code)
  ) THEN
    RAISE EXCEPTION 'A space with this code (%) already exists.', v_code
      USING ERRCODE = 'unique_violation';
  END IF;

  v_category := pg_catalog.btrim(COALESCE(p_category, ''));
  v_broad_category := CASE v_category
    WHEN 'Classrooms' THEN 'Academic'
    WHEN 'Seminar Rooms' THEN 'Academic'
    WHEN 'Library & Reading Rooms' THEN 'Study'
    WHEN 'Auditorium' THEN 'Events'
    WHEN 'Activity Rooms' THEN 'Activities'
    WHEN 'Laboratories' THEN 'Technical'
    WHEN 'Project & Innovation Spaces' THEN 'Projects'
    ELSE NULL
  END;

  IF v_broad_category IS NULL THEN
    RAISE EXCEPTION 'Invalid space category.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_building := pg_catalog.btrim(COALESCE(p_building, ''));
  IF v_building = '' OR pg_catalog.char_length(v_building) > 120 THEN
    RAISE EXCEPTION 'Building name is required and must not exceed 120 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_floor := pg_catalog.btrim(COALESCE(p_floor, ''));
  IF v_floor = '' OR pg_catalog.char_length(v_floor) > 80 THEN
    RAISE EXCEPTION 'Floor label is required and must not exceed 80 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_capacity IS NULL OR p_capacity < 1 OR p_capacity > 10000 THEN
    RAISE EXCEPTION 'Space capacity must be an integer between 1 and 10000.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_description := pg_catalog.btrim(COALESCE(p_description, ''));
  IF pg_catalog.char_length(v_description) > 2000 THEN
    RAISE EXCEPTION 'Space description must not exceed 2000 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_availability_status := pg_catalog.btrim(COALESCE(p_availability_status, 'Available'));
  IF v_availability_status NOT IN ('Available', 'Occupied', 'Under Maintenance') THEN
    RAISE EXCEPTION 'Availability status must be Available, Occupied, or Under Maintenance.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT COALESCE(
    pg_catalog.array_agg(a.activity ORDER BY a.first_ord),
    ARRAY[]::text[]
  )
  INTO v_permitted_activities
  FROM (
    SELECT
      pg_catalog.btrim(raw_item) AS activity,
      pg_catalog.min(ord) AS first_ord
    FROM pg_catalog.unnest(COALESCE(p_permitted_activities, ARRAY[]::text[])) WITH ORDINALITY AS t(raw_item, ord)
    WHERE NULLIF(pg_catalog.btrim(raw_item), '') IS NOT NULL
    GROUP BY pg_catalog.btrim(raw_item)
  ) AS a;

  IF pg_catalog.cardinality(v_permitted_activities) > 25 THEN
    RAISE EXCEPTION 'Permitted activities must not exceed 25 entries.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_permitted_activities) AS act
    WHERE pg_catalog.char_length(act) > 120
  ) THEN
    RAISE EXCEPTION 'Each permitted activity must not exceed 120 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_booking_type := pg_catalog.btrim(COALESCE(p_booking_type, 'Direct'));
  IF v_booking_type NOT IN ('Direct', 'Approval Required') THEN
    RAISE EXCEPTION 'Booking type must be Direct or Approval Required.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_requires_permission_letter := COALESCE(p_requires_permission_letter, false);
  v_responsible_authority := NULLIF(pg_catalog.btrim(COALESCE(p_responsible_authority, '')), '');

  IF v_booking_type = 'Direct' THEN
    IF v_responsible_authority IS NOT NULL THEN
      RAISE EXCEPTION 'Direct spaces cannot assign a responsible approval authority.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_requires_permission_letter THEN
      RAISE EXCEPTION 'Direct spaces cannot require a permission letter upload.'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF v_responsible_authority IS NULL OR v_responsible_authority NOT IN (
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    ) THEN
      RAISE EXCEPTION 'Approval Required spaces must assign a valid institutional authority.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  v_image_url := NULLIF(pg_catalog.btrim(COALESCE(p_image_url, '')), '');
  IF v_image_url IS NOT NULL AND (
    pg_catalog.char_length(v_image_url) > 500
    OR (v_image_url !~ '^https?://' AND v_image_url !~ '^/')
  ) THEN
    RAISE EXCEPTION 'Image URL must be an HTTP(S) or root-relative path up to 500 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_is_active := COALESCE(p_is_active, true);

  SELECT COALESCE(pg_catalog.array_agg(DISTINCT f_id), ARRAY[]::uuid[])
    INTO v_facility_ids
    FROM pg_catalog.unnest(COALESCE(p_facility_ids, ARRAY[]::uuid[])) AS f_id
   WHERE f_id IS NOT NULL;

  IF pg_catalog.cardinality(v_facility_ids) > 0 THEN
    SELECT pg_catalog.count(*)::integer
      INTO v_valid_facility_count
      FROM public.facilities AS f
     WHERE f.id = ANY (v_facility_ids);

    IF v_valid_facility_count <> pg_catalog.cardinality(v_facility_ids) THEN
      RAISE EXCEPTION 'One or more selected facilities do not exist.'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  END IF;

  v_slug := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug, ''))), '');
  IF v_slug IS NOT NULL THEN
    IF pg_catalog.char_length(v_slug) > 100 OR v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' THEN
      RAISE EXCEPTION 'Space slug must be lowercase alphanumeric/hyphenated and up to 100 characters.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.spaces AS s WHERE s.slug = v_slug) THEN
      RAISE EXCEPTION 'A space with this slug (%) already exists.', v_slug
        USING ERRCODE = 'unique_violation';
    END IF;
  ELSE
    v_base_slug := pg_catalog.btrim(
      pg_catalog.regexp_replace(pg_catalog.lower(v_code), '[^a-z0-9]+', '-', 'g'),
      '-'
    );
    IF v_base_slug = '' THEN
      v_base_slug := 'campus-room';
    END IF;
    v_slug := pg_catalog.btrim(pg_catalog.left('space-' || v_base_slug, 90), '-');
    IF v_slug = '' THEN
      v_slug := 'space-campus-room';
    END IF;
    IF EXISTS (SELECT 1 FROM public.spaces AS s WHERE s.slug = v_slug) THEN
      v_slug := v_slug || '-' || pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 6);
    END IF;
  END IF;

  INSERT INTO public.spaces (
    slug,
    name,
    code,
    category,
    broad_category,
    building,
    floor,
    capacity,
    description,
    availability_status,
    permitted_activities,
    booking_type,
    requires_permission_letter,
    responsible_authority,
    image_url,
    is_active
  )
  VALUES (
    v_slug,
    v_name,
    v_code,
    v_category,
    v_broad_category,
    v_building,
    v_floor,
    p_capacity,
    v_description,
    v_availability_status,
    v_permitted_activities,
    v_booking_type,
    v_requires_permission_letter,
    v_responsible_authority,
    v_image_url,
    v_is_active
  )
  RETURNING * INTO v_created;

  IF pg_catalog.cardinality(v_facility_ids) > 0 THEN
    INSERT INTO public.space_facilities (space_id, facility_id)
    SELECT v_created.id, f_id
    FROM pg_catalog.unnest(v_facility_ids) AS f_id
    ON CONFLICT (space_id, facility_id) DO NOTHING;
  END IF;

  SELECT
    COALESCE(pg_catalog.array_agg(f.id ORDER BY f.name), ARRAY[]::uuid[]),
    COALESCE(pg_catalog.array_agg(f.name ORDER BY f.name), ARRAY[]::text[])
  INTO v_return_facility_ids, v_return_facility_names
  FROM public.space_facilities AS sf
  JOIN public.facilities AS f
    ON f.id = sf.facility_id
  WHERE sf.space_id = v_created.id;

  RETURN QUERY
  SELECT
    v_created.id,
    v_created.slug,
    v_created.name,
    v_created.code,
    v_created.category,
    v_created.broad_category,
    v_created.building,
    v_created.floor,
    v_created.capacity,
    v_created.description,
    v_created.availability_status,
    v_created.permitted_activities,
    v_created.booking_type,
    v_created.requires_permission_letter,
    v_created.responsible_authority,
    v_created.image_url,
    v_created.is_active,
    v_created.created_at,
    v_created.updated_at,
    v_return_facility_ids,
    v_return_facility_names;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_space(
  text,
  text,
  text,
  text,
  text,
  integer,
  text,
  text,
  text[],
  text,
  boolean,
  text,
  uuid[],
  text,
  text,
  boolean
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_create_space(
  text,
  text,
  text,
  text,
  text,
  integer,
  text,
  text,
  text[],
  text,
  boolean,
  text,
  uuid[],
  text,
  text,
  boolean
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Admin Update Space RPC: public.admin_update_space(...)
--    Enforces capacity reduction safety against active upcoming Confirmed and
--    Pending Approval bookings, keeps existing slug stable unless explicitly
--    provided, and synchronizes facility links atomically.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_space(
  p_space_id uuid,
  p_name text,
  p_code text,
  p_category text,
  p_building text,
  p_floor text,
  p_capacity integer,
  p_description text DEFAULT '',
  p_availability_status text DEFAULT 'Available',
  p_permitted_activities text[] DEFAULT '{}',
  p_booking_type text DEFAULT 'Direct',
  p_requires_permission_letter boolean DEFAULT false,
  p_responsible_authority text DEFAULT NULL,
  p_facility_ids uuid[] DEFAULT '{}',
  p_slug text DEFAULT NULL,
  p_image_url text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  slug text,
  name text,
  code text,
  category text,
  broad_category text,
  building text,
  floor text,
  capacity integer,
  description text,
  availability_status text,
  permitted_activities text[],
  booking_type text,
  requires_permission_letter boolean,
  responsible_authority text,
  image_url text,
  is_active boolean,
  created_at timestamptz,
  updated_at timestamptz,
  facility_ids uuid[],
  facility_names text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_existing public.spaces%ROWTYPE;
  v_updated public.spaces%ROWTYPE;
  v_campus_now timestamp;
  v_blocking_count integer := 0;
  v_max_booked_participants integer := 0;
  v_name text;
  v_code text;
  v_category text;
  v_broad_category text;
  v_building text;
  v_floor text;
  v_description text;
  v_availability_status text;
  v_permitted_activities text[];
  v_booking_type text;
  v_requires_permission_letter boolean;
  v_responsible_authority text;
  v_facility_ids uuid[];
  v_valid_facility_count integer;
  v_requested_slug text;
  v_final_slug text;
  v_image_url text;
  v_return_facility_ids uuid[];
  v_return_facility_names text[];
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update a campus space.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may update campus spaces.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_space_id IS NULL THEN
    RAISE EXCEPTION 'A valid space ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT s.*
    INTO v_existing
    FROM public.spaces AS s
   WHERE s.id = p_space_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campus space record not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  v_name := pg_catalog.btrim(COALESCE(p_name, ''));
  IF v_name = '' OR pg_catalog.char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'Space name is required and must not exceed 160 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_code := pg_catalog.btrim(COALESCE(p_code, ''));
  IF v_code = '' OR pg_catalog.char_length(v_code) > 40 THEN
    RAISE EXCEPTION 'Space code is required and must not exceed 40 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.spaces AS s
    WHERE pg_catalog.lower(s.code) = pg_catalog.lower(v_code)
      AND s.id <> v_existing.id
  ) THEN
    RAISE EXCEPTION 'Another space with code (%) already exists.', v_code
      USING ERRCODE = 'unique_violation';
  END IF;

  v_category := pg_catalog.btrim(COALESCE(p_category, ''));
  v_broad_category := CASE v_category
    WHEN 'Classrooms' THEN 'Academic'
    WHEN 'Seminar Rooms' THEN 'Academic'
    WHEN 'Library & Reading Rooms' THEN 'Study'
    WHEN 'Auditorium' THEN 'Events'
    WHEN 'Activity Rooms' THEN 'Activities'
    WHEN 'Laboratories' THEN 'Technical'
    WHEN 'Project & Innovation Spaces' THEN 'Projects'
    ELSE NULL
  END;

  IF v_broad_category IS NULL THEN
    RAISE EXCEPTION 'Invalid space category.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_building := pg_catalog.btrim(COALESCE(p_building, ''));
  IF v_building = '' OR pg_catalog.char_length(v_building) > 120 THEN
    RAISE EXCEPTION 'Building name is required and must not exceed 120 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_floor := pg_catalog.btrim(COALESCE(p_floor, ''));
  IF v_floor = '' OR pg_catalog.char_length(v_floor) > 80 THEN
    RAISE EXCEPTION 'Floor label is required and must not exceed 80 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_capacity IS NULL OR p_capacity < 1 OR p_capacity > 10000 THEN
    RAISE EXCEPTION 'Space capacity must be an integer between 1 and 10000.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';

  IF p_capacity < v_existing.capacity THEN
    SELECT
      pg_catalog.count(*)::integer,
      COALESCE(pg_catalog.max(b.participant_count), 0)::integer
    INTO v_blocking_count, v_max_booked_participants
    FROM public.bookings AS b
    WHERE b.space_id = v_existing.id
      AND b.status IN ('Confirmed', 'Pending Approval')
      AND pg_catalog.upper(b.slot_range) > v_campus_now
      AND b.participant_count > p_capacity;

    IF v_blocking_count > 0 THEN
      RAISE EXCEPTION 'CAPACITY_REDUCTION_CONFLICT: Cannot reduce capacity to % because % active upcoming booking(s) require up to % participants.',
        p_capacity, v_blocking_count, v_max_booked_participants
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  v_description := pg_catalog.btrim(COALESCE(p_description, ''));
  IF pg_catalog.char_length(v_description) > 2000 THEN
    RAISE EXCEPTION 'Space description must not exceed 2000 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_availability_status := pg_catalog.btrim(COALESCE(p_availability_status, 'Available'));
  IF v_availability_status NOT IN ('Available', 'Occupied', 'Under Maintenance') THEN
    RAISE EXCEPTION 'Availability status must be Available, Occupied, or Under Maintenance.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT COALESCE(
    pg_catalog.array_agg(a.activity ORDER BY a.first_ord),
    ARRAY[]::text[]
  )
  INTO v_permitted_activities
  FROM (
    SELECT
      pg_catalog.btrim(raw_item) AS activity,
      pg_catalog.min(ord) AS first_ord
    FROM pg_catalog.unnest(COALESCE(p_permitted_activities, ARRAY[]::text[])) WITH ORDINALITY AS t(raw_item, ord)
    WHERE NULLIF(pg_catalog.btrim(raw_item), '') IS NOT NULL
    GROUP BY pg_catalog.btrim(raw_item)
  ) AS a;

  IF pg_catalog.cardinality(v_permitted_activities) > 25 THEN
    RAISE EXCEPTION 'Permitted activities must not exceed 25 entries.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_permitted_activities) AS act
    WHERE pg_catalog.char_length(act) > 120
  ) THEN
    RAISE EXCEPTION 'Each permitted activity must not exceed 120 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_booking_type := pg_catalog.btrim(COALESCE(p_booking_type, 'Direct'));
  IF v_booking_type NOT IN ('Direct', 'Approval Required') THEN
    RAISE EXCEPTION 'Booking type must be Direct or Approval Required.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_requires_permission_letter := COALESCE(p_requires_permission_letter, false);
  v_responsible_authority := NULLIF(pg_catalog.btrim(COALESCE(p_responsible_authority, '')), '');

  IF v_booking_type = 'Direct' THEN
    IF v_responsible_authority IS NOT NULL THEN
      RAISE EXCEPTION 'Direct spaces cannot assign a responsible approval authority.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_requires_permission_letter THEN
      RAISE EXCEPTION 'Direct spaces cannot require a permission letter upload.'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF v_responsible_authority IS NULL OR v_responsible_authority NOT IN (
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    ) THEN
      RAISE EXCEPTION 'Approval Required spaces must assign a valid institutional authority.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  v_image_url := NULLIF(pg_catalog.btrim(COALESCE(p_image_url, '')), '');
  IF v_image_url IS NOT NULL AND (
    pg_catalog.char_length(v_image_url) > 500
    OR (v_image_url !~ '^https?://' AND v_image_url !~ '^/')
  ) THEN
    RAISE EXCEPTION 'Image URL must be an HTTP(S) or root-relative path up to 500 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Preserve existing slug unless an explicit new slug is supplied and validated.
  v_requested_slug := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_slug, ''))), '');
  IF v_requested_slug IS NULL OR v_requested_slug = v_existing.slug THEN
    v_final_slug := v_existing.slug;
  ELSE
    IF pg_catalog.char_length(v_requested_slug) > 100
       OR v_requested_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' THEN
      RAISE EXCEPTION 'Space slug must be lowercase alphanumeric/hyphenated and up to 100 characters.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.spaces AS s
      WHERE s.slug = v_requested_slug
        AND s.id <> v_existing.id
    ) THEN
      RAISE EXCEPTION 'Another space already uses slug (%).', v_requested_slug
        USING ERRCODE = 'unique_violation';
    END IF;
    v_final_slug := v_requested_slug;
  END IF;

  SELECT COALESCE(pg_catalog.array_agg(DISTINCT f_id), ARRAY[]::uuid[])
    INTO v_facility_ids
    FROM pg_catalog.unnest(COALESCE(p_facility_ids, ARRAY[]::uuid[])) AS f_id
   WHERE f_id IS NOT NULL;

  IF pg_catalog.cardinality(v_facility_ids) > 0 THEN
    SELECT pg_catalog.count(*)::integer
      INTO v_valid_facility_count
      FROM public.facilities AS f
     WHERE f.id = ANY (v_facility_ids);

    IF v_valid_facility_count <> pg_catalog.cardinality(v_facility_ids) THEN
      RAISE EXCEPTION 'One or more selected facilities do not exist.'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  END IF;

  UPDATE public.spaces AS s
     SET slug = v_final_slug,
         name = v_name,
         code = v_code,
         category = v_category,
         broad_category = v_broad_category,
         building = v_building,
         floor = v_floor,
         capacity = p_capacity,
         description = v_description,
         availability_status = v_availability_status,
         permitted_activities = v_permitted_activities,
         booking_type = v_booking_type,
         requires_permission_letter = v_requires_permission_letter,
         responsible_authority = v_responsible_authority,
         image_url = v_image_url
   WHERE s.id = v_existing.id
  RETURNING * INTO v_updated;

  DELETE FROM public.space_facilities AS sf
   WHERE sf.space_id = v_updated.id
     AND NOT (sf.facility_id = ANY (v_facility_ids));

  IF pg_catalog.cardinality(v_facility_ids) > 0 THEN
    INSERT INTO public.space_facilities (space_id, facility_id)
    SELECT v_updated.id, f_id
    FROM pg_catalog.unnest(v_facility_ids) AS f_id
    ON CONFLICT (space_id, facility_id) DO NOTHING;
  END IF;

  SELECT
    COALESCE(pg_catalog.array_agg(f.id ORDER BY f.name), ARRAY[]::uuid[]),
    COALESCE(pg_catalog.array_agg(f.name ORDER BY f.name), ARRAY[]::text[])
  INTO v_return_facility_ids, v_return_facility_names
  FROM public.space_facilities AS sf
  JOIN public.facilities AS f
    ON f.id = sf.facility_id
  WHERE sf.space_id = v_updated.id;

  RETURN QUERY
  SELECT
    v_updated.id,
    v_updated.slug,
    v_updated.name,
    v_updated.code,
    v_updated.category,
    v_updated.broad_category,
    v_updated.building,
    v_updated.floor,
    v_updated.capacity,
    v_updated.description,
    v_updated.availability_status,
    v_updated.permitted_activities,
    v_updated.booking_type,
    v_updated.requires_permission_letter,
    v_updated.responsible_authority,
    v_updated.image_url,
    v_updated.is_active,
    v_updated.created_at,
    v_updated.updated_at,
    v_return_facility_ids,
    v_return_facility_names;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_space(
  uuid,
  text,
  text,
  text,
  text,
  text,
  integer,
  text,
  text,
  text[],
  text,
  boolean,
  text,
  uuid[],
  text,
  text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_update_space(
  uuid,
  text,
  text,
  text,
  text,
  text,
  integer,
  text,
  text,
  text[],
  text,
  boolean,
  text,
  uuid[],
  text,
  text
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Admin Activate / Deactivate Space RPC: public.admin_set_space_active(...)
--    Soft-toggles `is_active` without deleting rows or altering bookings.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_space_active(
  p_space_id uuid,
  p_is_active boolean
)
RETURNS TABLE (
  id uuid,
  slug text,
  name text,
  code text,
  category text,
  broad_category text,
  building text,
  floor text,
  capacity integer,
  description text,
  availability_status text,
  permitted_activities text[],
  booking_type text,
  requires_permission_letter boolean,
  responsible_authority text,
  image_url text,
  is_active boolean,
  created_at timestamptz,
  updated_at timestamptz,
  facility_ids uuid[],
  facility_names text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_existing public.spaces%ROWTYPE;
  v_updated public.spaces%ROWTYPE;
  v_return_facility_ids uuid[];
  v_return_facility_names text[];
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to change space activation status.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may activate or deactivate campus spaces.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_space_id IS NULL THEN
    RAISE EXCEPTION 'A valid space ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Target activation status (true or false) is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT s.*
    INTO v_existing
    FROM public.spaces AS s
   WHERE s.id = p_space_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campus space record not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  UPDATE public.spaces AS s
     SET is_active = p_is_active
   WHERE s.id = v_existing.id
  RETURNING * INTO v_updated;

  SELECT
    COALESCE(pg_catalog.array_agg(f.id ORDER BY f.name), ARRAY[]::uuid[]),
    COALESCE(pg_catalog.array_agg(f.name ORDER BY f.name), ARRAY[]::text[])
  INTO v_return_facility_ids, v_return_facility_names
  FROM public.space_facilities AS sf
  JOIN public.facilities AS f
    ON f.id = sf.facility_id
  WHERE sf.space_id = v_updated.id;

  RETURN QUERY
  SELECT
    v_updated.id,
    v_updated.slug,
    v_updated.name,
    v_updated.code,
    v_updated.category,
    v_updated.broad_category,
    v_updated.building,
    v_updated.floor,
    v_updated.capacity,
    v_updated.description,
    v_updated.availability_status,
    v_updated.permitted_activities,
    v_updated.booking_type,
    v_updated.requires_permission_letter,
    v_updated.responsible_authority,
    v_updated.image_url,
    v_updated.is_active,
    v_updated.created_at,
    v_updated.updated_at,
    v_return_facility_ids,
    v_return_facility_names;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_space_active(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_space_active(uuid, boolean) TO authenticated;

COMMIT;
