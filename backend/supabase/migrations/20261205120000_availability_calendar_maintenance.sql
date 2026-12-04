-- ============================================================================
-- BOOK MY SPACE — Phase 06E Stage 1: Advanced Availability, Calendar &
--                 Scheduled Maintenance Windows (Forward-Only)
-- ============================================================================
-- Purpose:
--   1. Adds `public.space_maintenance_windows` with generated `window_range`
--      `tsrange`, GiST overlap exclusion for active maintenance windows, and
--      deny-by-default client write protections.
--   2. Exposes hardened Admin-only maintenance RPCs implementing a two-step
--      conflict detection & explicit confirmation workflow:
--        - `public.admin_preview_maintenance_conflicts(...)`
--        - `public.admin_create_maintenance_window(...)`
--        - `public.admin_cancel_maintenance_window(...)`
--        - `public.admin_get_space_maintenance_windows(...)`
--      Overlapping Confirmed / Pending Approval bookings are NEVER modified,
--      cancelled, or rejected automatically; conflicts are rechecked
--      transactionally under `FOR UPDATE` on `public.spaces`.
--   3. Adds privacy-safe multi-day and batch availability RPCs:
--        - `public.get_space_schedule_range(uuid, date, date)`
--        - `public.get_spaces_availability_for_window(date, time, time)`
--   4. Updates `public.create_booking(...)` (12-arg) and `public.review_booking(...)`
--      (3-arg) to lock `public.spaces` `FOR SHARE` and reject submissions or
--      approvals that overlap scheduled maintenance windows, while preserving
--      exact signatures, notifications, approval history, and attachments.
--
-- Scope Notes:
--   - Forward-only migration; does NOT edit any previously deployed migration.
--   - Preserves `public.get_space_availability(uuid, date)` untouched.
--   - All schedule range / wall-clock checks use campus `'Asia/Kolkata'` time.
-- ============================================================================

BEGIN;

SET LOCAL search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Scheduled Maintenance Windows Table: public.space_maintenance_windows
--    Stores campus local (`Asia/Kolkata`) wall-clock timestamps and half-open
--    `tsrange` matching `public.bookings.slot_range`.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.space_maintenance_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  start_at timestamp NOT NULL,
  end_at timestamp NOT NULL,
  window_range tsrange GENERATED ALWAYS AS (
    tsrange(start_at, end_at, '[)')
  ) STORED,
  reason text NOT NULL CHECK (char_length(btrim(reason)) > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,

  CONSTRAINT space_maintenance_windows_valid_range CHECK (end_at > start_at),
  CONSTRAINT space_maintenance_windows_reason_length CHECK (
    char_length(btrim(reason)) <= 500
  ),
  CONSTRAINT space_maintenance_windows_no_overlapping_active EXCLUDE USING gist (
    space_id WITH =,
    window_range WITH &&
  ) WHERE (is_active = true)
);

COMMENT ON TABLE public.space_maintenance_windows IS
  'Admin-scheduled space maintenance/unavailability windows in Asia/Kolkata wall-clock time.';

CREATE INDEX IF NOT EXISTS idx_space_maintenance_windows_space_active
  ON public.space_maintenance_windows (space_id, start_at)
  WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_space_maintenance_windows_set_updated_at
  ON public.space_maintenance_windows;
CREATE TRIGGER trg_space_maintenance_windows_set_updated_at
  BEFORE UPDATE ON public.space_maintenance_windows
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Least-Privilege Grants & RLS on public.space_maintenance_windows
--    - Direct table writes remain completely revoked.
--    - Direct SELECT is restricted to `Admin` (to protect `created_by` /
--      `cancelled_by` audit metadata); students/faculty inspect sanitized
--      maintenance schedules exclusively through `get_space_schedule_range`
--      and `get_spaces_availability_for_window`.
-- ----------------------------------------------------------------------------
ALTER TABLE public.space_maintenance_windows ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.space_maintenance_windows FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.space_maintenance_windows TO authenticated;
GRANT ALL ON public.space_maintenance_windows TO service_role;

DROP POLICY IF EXISTS space_maintenance_windows_select_admin
  ON public.space_maintenance_windows;
CREATE POLICY space_maintenance_windows_select_admin
  ON public.space_maintenance_windows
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
-- 3. Internal Helper: Collect Overlapping Active Booking Conflicts Safely
--    Private helper (revoked from PUBLIC, anon, authenticated) returning
--    exact conflict count, deterministic SHA/MD5 snapshot token, and
--    authorization-scoped booking summaries:
--      - Always returns slot schedule/status/type (`Confirmed`/`Pending Approval`,
--        `Direct`/`Approval Required`) so Admin sees conflict scope.
--      - Includes `booking_id`, `reference_code`, `purpose`, `participant_count`,
--        and `approval_authority` ONLY when the Admin is authorized by existing
--        `bookings` RLS (`bookings_select_own` or `bookings_select_assigned_authority`).
--      - Never leaks `user_id`, applicant name/email, notes, or attachments.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.internal_collect_maintenance_conflicts(
  p_caller_id uuid,
  p_space_id uuid,
  p_window_range tsrange
)
RETURNS TABLE (
  conflict_count integer,
  conflict_token text,
  conflicts jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_caller_id IS NULL OR p_space_id IS NULL OR p_window_range IS NULL
     OR pg_catalog.isempty(p_window_range)
     OR pg_catalog.lower_inf(p_window_range)
     OR pg_catalog.upper_inf(p_window_range) THEN
    RAISE EXCEPTION 'Invalid arguments supplied to conflict collector.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  RETURN QUERY
  WITH matching_bookings AS (
    SELECT
      b.id,
      b.reference_code,
      b.user_id,
      b.booking_date,
      b.start_time,
      b.end_time,
      b.slot_range,
      b.participant_count,
      b.purpose,
      b.status,
      b.approval_authority,
      b.reviewed_by,
      (
        b.user_id = p_caller_id
        OR (
          b.approval_authority IS NOT NULL
          AND (
            b.status = 'Pending Approval'
            OR b.reviewed_by = p_caller_id
          )
        )
      ) AS is_detail_authorized
    FROM public.bookings AS b
    WHERE b.space_id = p_space_id
      AND b.status IN ('Confirmed', 'Pending Approval')
      AND b.slot_range && p_window_range
    ORDER BY pg_catalog.lower(b.slot_range) ASC, b.id ASC
  )
  SELECT
    pg_catalog.count(*)::integer AS conflict_count,
    pg_catalog.md5(
      p_caller_id::text
      || '::' || p_space_id::text
      || '::' || pg_catalog.to_char(pg_catalog.lower(p_window_range), 'YYYY-MM-DD"T"HH24:MI:SS.US')
      || '::' || pg_catalog.to_char(pg_catalog.upper(p_window_range), 'YYYY-MM-DD"T"HH24:MI:SS.US')
      || '::' || COALESCE(
        pg_catalog.string_agg(
          mb.id::text
          || ':' || mb.status
          || ':' || mb.booking_date::text
          || ':' || mb.start_time::text
          || ':' || mb.end_time::text
          || ':' || mb.participant_count::text
          || ':' || COALESCE(mb.approval_authority, 'Direct')
          || ':' || COALESCE(mb.reviewed_by::text, 'none')
          || ':' || mb.is_detail_authorized::text
          || ':' || pg_catalog.md5(mb.purpose),
          '|'
          ORDER BY pg_catalog.lower(mb.slot_range) ASC, mb.id ASC
        ),
        'none'
      )
    ) AS conflict_token,
    COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'booking_date', mb.booking_date,
          'start_time', pg_catalog.to_char(mb.start_time, 'HH24:MI'),
          'end_time', pg_catalog.to_char(mb.end_time, 'HH24:MI'),
          'status', mb.status,
          'booking_type', CASE
            WHEN mb.approval_authority IS NULL THEN 'Direct'
            ELSE 'Approval Required'
          END,
          'is_detail_authorized', mb.is_detail_authorized,
          'booking_id', CASE WHEN mb.is_detail_authorized THEN mb.id ELSE NULL END,
          'reference_code', CASE WHEN mb.is_detail_authorized THEN mb.reference_code ELSE NULL END,
          'purpose', CASE WHEN mb.is_detail_authorized THEN mb.purpose ELSE NULL END,
          'participant_count', CASE WHEN mb.is_detail_authorized THEN mb.participant_count ELSE NULL END,
          'approval_authority', CASE WHEN mb.is_detail_authorized THEN mb.approval_authority ELSE NULL END
        )
        ORDER BY pg_catalog.lower(mb.slot_range) ASC, mb.id ASC
      ),
      '[]'::jsonb
    ) AS conflicts
  FROM matching_bookings AS mb;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_collect_maintenance_conflicts(uuid, uuid, tsrange)
  FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Admin Preview Maintenance Conflicts RPC
--    Read-only preflight check showing overlapping active bookings and
--    overlapping maintenance windows before confirmation.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_preview_maintenance_conflicts(
  p_space_id uuid,
  p_start_at timestamp,
  p_end_at timestamp
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_space record;
  v_window_range tsrange;
  v_conflict_count integer := 0;
  v_conflict_token text;
  v_conflicts jsonb := '[]'::jsonb;
  v_maintenance_overlap_count integer := 0;
  v_overlapping_maintenance jsonb := '[]'::jsonb;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to inspect maintenance conflicts.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may manage maintenance windows.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_space_id IS NULL THEN
    RAISE EXCEPTION 'A valid space ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_start_at IS NULL OR p_end_at IS NULL THEN
    RAISE EXCEPTION 'Maintenance start and end timestamps are required.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_end_at <= p_start_at THEN
    RAISE EXCEPTION 'Maintenance end time must be after start time.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT s.id, s.name, s.code
    INTO v_space
    FROM public.spaces AS s
   WHERE s.id = p_space_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campus space record not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  v_window_range := pg_catalog.tsrange(p_start_at, p_end_at, '[)');

  SELECT c.conflict_count, c.conflict_token, c.conflicts
    INTO v_conflict_count, v_conflict_token, v_conflicts
    FROM public.internal_collect_maintenance_conflicts(
      v_caller_id,
      v_space.id,
      v_window_range
    ) AS c;

  SELECT
    pg_catalog.count(*)::integer,
    COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', m.id,
          'start_at', m.start_at,
          'end_at', m.end_at,
          'reason', m.reason
        )
        ORDER BY m.start_at ASC
      ),
      '[]'::jsonb
    )
  INTO v_maintenance_overlap_count, v_overlapping_maintenance
  FROM public.space_maintenance_windows AS m
  WHERE m.space_id = v_space.id
    AND m.is_active = true
    AND m.window_range && v_window_range;

  RETURN pg_catalog.jsonb_build_object(
    'space_id', v_space.id,
    'space_name', v_space.name,
    'space_code', v_space.code,
    'start_at', p_start_at,
    'end_at', p_end_at,
    'conflict_count', v_conflict_count,
    'conflict_token', v_conflict_token,
    'conflicts', v_conflicts,
    'maintenance_overlap_count', v_maintenance_overlap_count,
    'overlapping_maintenance_windows', v_overlapping_maintenance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_preview_maintenance_conflicts(uuid, timestamp, timestamp)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_preview_maintenance_conflicts(uuid, timestamp, timestamp)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Admin Create Maintenance Window RPC
--    Transactional two-step confirmation workflow:
--      - Acquires `FOR UPDATE` on `public.spaces` row to serialize against
--        concurrent `create_booking` and `review_booking` (`Approved`).
--      - Rejects overlapping active maintenance windows.
--      - Rechecks overlapping Confirmed / Pending Approval bookings under lock.
--      - If conflicts exist and confirmation is missing or stale (token
--        mismatch after concurrent booking change), does NOT insert and
--        returns `{ created: false, requires_confirmation: true, ... }`.
--      - NEVER cancels, rejects, or modifies existing bookings.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_maintenance_window(
  p_space_id uuid,
  p_start_at timestamp,
  p_end_at timestamp,
  p_reason text,
  p_confirm_conflicts boolean DEFAULT false,
  p_conflict_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_space public.spaces%ROWTYPE;
  v_campus_now timestamp;
  v_campus_today_start timestamp;
  v_reason text;
  v_window_range tsrange;
  v_conflict_count integer := 0;
  v_conflict_token text;
  v_conflicts jsonb := '[]'::jsonb;
  v_confirm boolean;
  v_provided_token text;
  v_created public.space_maintenance_windows%ROWTYPE;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to schedule space maintenance.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may schedule maintenance windows.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_space_id IS NULL THEN
    RAISE EXCEPTION 'A valid space ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_start_at IS NULL OR p_end_at IS NULL THEN
    RAISE EXCEPTION 'Maintenance start and end timestamps are required.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_end_at <= p_start_at THEN
    RAISE EXCEPTION 'Maintenance end time must be after start time.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF (p_end_at - p_start_at) > interval '365 days' THEN
    RAISE EXCEPTION 'Maintenance window duration cannot exceed 365 days.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';
  v_campus_today_start := (v_campus_now::date)::timestamp;

  IF p_end_at <= v_campus_now THEN
    RAISE EXCEPTION 'Maintenance window end time must be in the future (Asia/Kolkata).'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_start_at < v_campus_today_start THEN
    RAISE EXCEPTION 'Maintenance window cannot start before today''s campus date (Asia/Kolkata).'
      USING ERRCODE = 'check_violation';
  END IF;

  v_reason := pg_catalog.btrim(COALESCE(p_reason, ''));
  IF v_reason = '' THEN
    RAISE EXCEPTION 'A maintenance reason is required.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF pg_catalog.char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Maintenance reason must not exceed 500 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Serialize with concurrent `create_booking` and `review_booking` (`FOR SHARE`).
  SELECT s.*
    INTO v_space
    FROM public.spaces AS s
   WHERE s.id = p_space_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campus space record not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  v_window_range := pg_catalog.tsrange(p_start_at, p_end_at, '[)');

  IF EXISTS (
    SELECT 1
    FROM public.space_maintenance_windows AS m
    WHERE m.space_id = v_space.id
      AND m.is_active = true
      AND m.window_range && v_window_range
  ) THEN
    RAISE EXCEPTION 'MAINTENANCE_WINDOW_OVERLAP: This space already has an active maintenance window overlapping the requested time range.'
      USING ERRCODE = 'exclusion_violation';
  END IF;

  SELECT c.conflict_count, c.conflict_token, c.conflicts
    INTO v_conflict_count, v_conflict_token, v_conflicts
    FROM public.internal_collect_maintenance_conflicts(
      v_caller_id,
      v_space.id,
      v_window_range
    ) AS c;

  v_confirm := COALESCE(p_confirm_conflicts, false);
  v_provided_token := NULLIF(pg_catalog.btrim(COALESCE(p_conflict_token, '')), '');

  IF v_conflict_count > 0 THEN
    IF NOT v_confirm THEN
      RETURN pg_catalog.jsonb_build_object(
        'created', false,
        'requires_confirmation', true,
        'conflicts_changed', false,
        'conflict_count', v_conflict_count,
        'conflict_token', v_conflict_token,
        'conflicts', v_conflicts,
        'window', NULL
      );
    END IF;

    IF v_provided_token IS NULL OR v_provided_token IS DISTINCT FROM v_conflict_token THEN
      RETURN pg_catalog.jsonb_build_object(
        'created', false,
        'requires_confirmation', true,
        'conflicts_changed', (v_provided_token IS NOT NULL),
        'conflict_count', v_conflict_count,
        'conflict_token', v_conflict_token,
        'conflicts', v_conflicts,
        'window', NULL
      );
    END IF;
  END IF;

  BEGIN
    INSERT INTO public.space_maintenance_windows (
      space_id,
      start_at,
      end_at,
      reason,
      created_by
    )
    VALUES (
      v_space.id,
      p_start_at,
      p_end_at,
      v_reason,
      v_caller_id
    )
    RETURNING * INTO v_created;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'MAINTENANCE_WINDOW_OVERLAP: This space already has an active maintenance window overlapping the requested time range.'
        USING ERRCODE = 'exclusion_violation';
  END;

  RETURN pg_catalog.jsonb_build_object(
    'created', true,
    'requires_confirmation', false,
    'conflicts_changed', false,
    'conflict_count', v_conflict_count,
    'conflict_token', v_conflict_token,
    'conflicts', v_conflicts,
    'window', pg_catalog.jsonb_build_object(
      'id', v_created.id,
      'space_id', v_created.space_id,
      'space_name', v_space.name,
      'space_code', v_space.code,
      'start_at', v_created.start_at,
      'end_at', v_created.end_at,
      'reason', v_created.reason,
      'is_active', v_created.is_active,
      'created_by', v_created.created_by,
      'created_at', v_created.created_at,
      'cancelled_at', v_created.cancelled_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_maintenance_window(
  uuid,
  timestamp,
  timestamp,
  text,
  boolean,
  text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_create_maintenance_window(
  uuid,
  timestamp,
  timestamp,
  text,
  boolean,
  text
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Admin Cancel Maintenance Window RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_cancel_maintenance_window(
  p_window_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_existing public.space_maintenance_windows%ROWTYPE;
  v_updated public.space_maintenance_windows%ROWTYPE;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to cancel a maintenance window.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may cancel maintenance windows.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_window_id IS NULL THEN
    RAISE EXCEPTION 'A valid maintenance window ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT m.*
    INTO v_existing
    FROM public.space_maintenance_windows AS m
   WHERE m.id = p_window_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Maintenance window record not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT v_existing.is_active THEN
    RAISE EXCEPTION 'This maintenance window has already been cancelled.'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.space_maintenance_windows AS m
     SET is_active = false,
         cancelled_at = pg_catalog.now(),
         cancelled_by = v_caller_id
   WHERE m.id = v_existing.id
  RETURNING * INTO v_updated;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_updated.id,
    'space_id', v_updated.space_id,
    'start_at', v_updated.start_at,
    'end_at', v_updated.end_at,
    'reason', v_updated.reason,
    'is_active', v_updated.is_active,
    'created_by', v_updated.created_by,
    'created_at', v_updated.created_at,
    'cancelled_at', v_updated.cancelled_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cancel_maintenance_window(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cancel_maintenance_window(uuid)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Admin List Maintenance Windows RPC
--    Returns active (and optionally past/cancelled) maintenance windows along
--    with live authorized conflict counts/details.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_space_maintenance_windows(
  p_space_id uuid DEFAULT NULL,
  p_include_past boolean DEFAULT false
)
RETURNS TABLE (
  id uuid,
  space_id uuid,
  space_name text,
  space_code text,
  start_at timestamp,
  end_at timestamp,
  reason text,
  is_active boolean,
  created_by uuid,
  created_at timestamptz,
  cancelled_at timestamptz,
  overlapping_booking_count integer,
  overlapping_bookings jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_campus_now timestamp;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to view maintenance schedules.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  IF NOT FOUND OR v_caller_role <> 'Admin' THEN
    RAISE EXCEPTION 'Only the Central Administrator may inspect maintenance schedules.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';

  RETURN QUERY
  SELECT
    m.id,
    m.space_id,
    s.name AS space_name,
    s.code AS space_code,
    m.start_at,
    m.end_at,
    m.reason,
    m.is_active,
    m.created_by,
    m.created_at,
    m.cancelled_at,
    COALESCE(c.conflict_count, 0) AS overlapping_booking_count,
    COALESCE(c.conflicts, '[]'::jsonb) AS overlapping_bookings
  FROM public.space_maintenance_windows AS m
  JOIN public.spaces AS s
    ON s.id = m.space_id
  LEFT JOIN LATERAL public.internal_collect_maintenance_conflicts(
    v_caller_id,
    m.space_id,
    m.window_range
  ) AS c
    ON true
  WHERE (p_space_id IS NULL OR m.space_id = p_space_id)
    AND (
      COALESCE(p_include_past, false)
      OR (m.is_active = true AND m.end_at > v_campus_now)
    )
  ORDER BY m.start_at ASC, m.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_space_maintenance_windows(uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_space_maintenance_windows(uuid, boolean)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Multi-Day / Weekly Privacy-Safe Space Schedule Range RPC
--    Returns unified blocking intervals (bookings + active maintenance windows)
--    for a bounded campus date window [p_start_date, p_end_date] (max 32 days).
--    Zero PII leaked; inactive spaces restricted to Admin callers only.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_space_schedule_range(
  p_space_id uuid,
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  space_id uuid,
  block_type text,
  window_id uuid,
  booking_date date,
  start_time time,
  end_time time,
  start_at timestamp,
  end_at timestamp,
  status text,
  is_own_booking boolean,
  maintenance_reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_space_active boolean;
  v_range tsrange;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to inspect space schedules.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_space_id IS NULL OR p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Space ID, start date, and end date are required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_end_date < p_start_date THEN
    RAISE EXCEPTION 'End date cannot be earlier than start date.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF (p_end_date - p_start_date) > 31 THEN
    RAISE EXCEPTION 'Schedule range cannot exceed 32 days per request.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT p.role
    INTO v_caller_role
    FROM public.profiles AS p
   WHERE p.id = v_caller_id;

  SELECT s.is_active
    INTO v_space_active
    FROM public.spaces AS s
   WHERE s.id = p_space_id;

  IF NOT FOUND OR (NOT v_space_active AND COALESCE(v_caller_role, '') <> 'Admin') THEN
    RAISE EXCEPTION 'Requested space does not exist or is currently inactive.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_range := pg_catalog.tsrange(
    p_start_date::timestamp,
    (p_end_date + 1)::timestamp,
    '[)'
  );

  RETURN QUERY
  SELECT
    combined.space_id,
    combined.block_type,
    combined.window_id,
    combined.booking_date,
    combined.start_time,
    combined.end_time,
    combined.start_at,
    combined.end_at,
    combined.status,
    combined.is_own_booking,
    combined.maintenance_reason
  FROM (
    SELECT
      b.space_id,
      'Booking'::text AS block_type,
      NULL::uuid AS window_id,
      b.booking_date,
      b.start_time,
      b.end_time,
      pg_catalog.lower(b.slot_range) AS start_at,
      pg_catalog.upper(b.slot_range) AS end_at,
      b.status,
      (b.user_id = v_caller_id) AS is_own_booking,
      NULL::text AS maintenance_reason
    FROM public.bookings AS b
    WHERE b.space_id = p_space_id
      AND b.status IN ('Confirmed', 'Pending Approval')
      AND b.slot_range && v_range

    UNION ALL

    SELECT
      m.space_id,
      'Maintenance'::text AS block_type,
      CASE
        WHEN COALESCE(v_caller_role, '') = 'Admin' THEN m.id
        ELSE NULL::uuid
      END AS window_id,
      m.start_at::date AS booking_date,
      m.start_at::time AS start_time,
      m.end_at::time AS end_time,
      m.start_at,
      m.end_at,
      'Scheduled Maintenance'::text AS status,
      false AS is_own_booking,
      m.reason AS maintenance_reason
    FROM public.space_maintenance_windows AS m
    WHERE m.space_id = p_space_id
      AND m.is_active = true
      AND m.window_range && v_range
  ) AS combined
  ORDER BY combined.start_at ASC, combined.end_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_space_schedule_range(uuid, date, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_space_schedule_range(uuid, date, date)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Batch Window Availability RPC for Live Discovery Filtering
--    Evaluates all active campus spaces for a requested Asia/Kolkata window
--    in one round-trip with zero booking PII leakage.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_spaces_availability_for_window(
  p_booking_date date,
  p_start_time time,
  p_end_time time
)
RETURNS TABLE (
  space_id uuid,
  is_available boolean,
  conflict_type text,
  conflict_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_campus_now timestamp;
  v_slot_start timestamp;
  v_slot_end timestamp;
  v_slot_range tsrange;
  v_is_past boolean;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to filter spaces by availability.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_booking_date IS NULL OR p_start_time IS NULL OR p_end_time IS NULL THEN
    RAISE EXCEPTION 'Booking date, start time, and end time are required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_start_time >= time '24:00:00' OR p_end_time >= time '24:00:00' THEN
    RAISE EXCEPTION 'Start time and end time must be valid wall-clock times before 24:00.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_start_time = p_end_time THEN
    RAISE EXCEPTION 'Start time and end time must define a non-zero duration.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';
  v_slot_start := p_booking_date + p_start_time;
  v_slot_end := (p_booking_date + CASE WHEN p_end_time < p_start_time THEN 1 ELSE 0 END) + p_end_time;
  v_slot_range := pg_catalog.tsrange(v_slot_start, v_slot_end, '[)');
  v_is_past := (v_slot_start <= v_campus_now OR v_slot_end <= v_campus_now);

  RETURN QUERY
  SELECT
    s.id AS space_id,
    (
      NOT v_is_past
      AND s.availability_status <> 'Under Maintenance'
      AND COALESCE(mc.maint_count, 0) = 0
      AND COALESCE(bc.book_count, 0) = 0
    ) AS is_available,
    CASE
      WHEN v_is_past THEN 'past_slot'
      WHEN s.availability_status = 'Under Maintenance' THEN 'space_maintenance'
      WHEN COALESCE(mc.maint_count, 0) > 0 THEN 'scheduled_maintenance'
      WHEN COALESCE(bc.book_count, 0) > 0 THEN 'booking'
      ELSE 'none'
    END AS conflict_type,
    (COALESCE(mc.maint_count, 0) + COALESCE(bc.book_count, 0))::integer AS conflict_count
  FROM public.spaces AS s
  LEFT JOIN LATERAL (
    SELECT pg_catalog.count(*)::integer AS maint_count
    FROM public.space_maintenance_windows AS m
    WHERE m.space_id = s.id
      AND m.is_active = true
      AND m.window_range && v_slot_range
  ) AS mc
    ON true
  LEFT JOIN LATERAL (
    SELECT pg_catalog.count(*)::integer AS book_count
    FROM public.bookings AS b
    WHERE b.space_id = s.id
      AND b.status IN ('Confirmed', 'Pending Approval')
      AND b.slot_range && v_slot_range
  ) AS bc
    ON true
  WHERE s.is_active = true
  ORDER BY s.name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_spaces_availability_for_window(date, time, time)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_spaces_availability_for_window(date, time, time)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. Upgrade public.create_booking(...) to Enforce Scheduled Maintenance
--     Preserves exact 12-arg signature, storage validation, notification
--     creation, capacity check, and `bookings_no_overlapping_active_slots`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_booking(
  p_space_id uuid,
  p_booking_date date,
  p_start_time time,
  p_end_time time,
  p_participant_count integer,
  p_purpose text,
  p_custom_purpose text DEFAULT NULL,
  p_additional_notes text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_attachment_filename text DEFAULT NULL,
  p_attachment_type text DEFAULT NULL,
  p_attachment_size bigint DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  reference_code text,
  space_id uuid,
  space_slug text,
  space_name text,
  space_code text,
  space_category text,
  building text,
  floor text,
  user_id uuid,
  booking_date date,
  start_time time,
  end_time time,
  participant_count integer,
  purpose text,
  custom_purpose text,
  additional_notes text,
  status text,
  approval_authority text,
  created_at timestamptz,
  attachment_id uuid,
  attachment_filename text,
  attachment_storage_path text,
  attachment_file_type text,
  attachment_file_size bigint,
  attachment_uploaded_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_space record;
  v_campus_now timestamp;
  v_campus_today date;
  v_slot_start timestamp;
  v_slot_end timestamp;
  v_maintenance_conflict record;
  v_purpose text;
  v_custom_purpose text;
  v_notes text;
  v_attachment_path text;
  v_attachment_filename text;
  v_attachment_type text;
  v_attachment_size bigint;
  v_has_any_attachment boolean;
  v_has_all_attachment boolean;
  v_path_extension text;
  v_stored_owner_id text;
  v_stored_mime text;
  v_stored_size bigint;
  v_status text;
  v_authority text;
  v_reference_code text;
  v_booking public.bookings%ROWTYPE;
  v_attachment public.booking_attachments%ROWTYPE;
  v_constraint_name text;
  v_attempt integer := 0;
  v_schedule_text text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a booking.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = v_user_id
  ) THEN
    RAISE EXCEPTION 'Authenticated user profile could not be found.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF p_space_id IS NULL THEN
    RAISE EXCEPTION 'A valid space ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT
    s.id,
    s.slug,
    s.name,
    s.code,
    s.category,
    s.building,
    s.floor,
    s.capacity,
    s.availability_status,
    s.booking_type,
    s.requires_permission_letter,
    s.responsible_authority,
    s.is_active
  INTO v_space
  FROM public.spaces AS s
  WHERE s.id = p_space_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Requested space does not exist.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NOT v_space.is_active THEN
    RAISE EXCEPTION 'Cannot create booking: this campus space is currently inactive.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_space.availability_status = 'Under Maintenance' THEN
    RAISE EXCEPTION 'Cannot create booking: this campus space is currently under maintenance.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';
  v_campus_today := v_campus_now::date;

  IF p_booking_date IS NULL OR p_booking_date < v_campus_today THEN
    RAISE EXCEPTION 'Booking date cannot be in the past.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_start_time IS NULL OR p_end_time IS NULL THEN
    RAISE EXCEPTION 'Start time and end time are required.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_start_time >= time '24:00:00' OR p_end_time >= time '24:00:00' THEN
    RAISE EXCEPTION 'Start time and end time must be valid wall-clock times before 24:00.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_start_time = p_end_time THEN
    RAISE EXCEPTION 'Start time and end time must define a non-zero booking duration.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_slot_start := p_booking_date + p_start_time;
  IF v_slot_start <= v_campus_now THEN
    RAISE EXCEPTION 'Cannot create booking for a start time that has already passed.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_slot_end := (p_booking_date + CASE WHEN p_end_time < p_start_time THEN 1 ELSE 0 END) + p_end_time;
  IF v_slot_end <= v_campus_now THEN
    RAISE EXCEPTION 'Cannot create booking for a time slot that has already ended.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Check scheduled maintenance windows under `public.spaces FOR SHARE` lock.
  SELECT m.start_at, m.end_at, m.reason
    INTO v_maintenance_conflict
    FROM public.space_maintenance_windows AS m
   WHERE m.space_id = v_space.id
     AND m.is_active = true
     AND m.window_range && pg_catalog.tsrange(v_slot_start, v_slot_end, '[)')
   ORDER BY m.start_at ASC
   LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'MAINTENANCE_WINDOW_CONFLICT: Selected time slot overlaps scheduled maintenance (% – % IST): %.',
      pg_catalog.to_char(v_maintenance_conflict.start_at, 'DD Mon YYYY HH24:MI'),
      pg_catalog.to_char(v_maintenance_conflict.end_at, 'DD Mon YYYY HH24:MI'),
      v_maintenance_conflict.reason
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_participant_count IS NULL OR p_participant_count < 1 THEN
    RAISE EXCEPTION 'Participant count must be at least 1.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_participant_count > v_space.capacity THEN
    RAISE EXCEPTION 'Participant count (%) exceeds maximum space capacity (%).',
      p_participant_count, v_space.capacity
      USING ERRCODE = 'check_violation';
  END IF;

  v_purpose := pg_catalog.btrim(COALESCE(p_purpose, ''));
  IF v_purpose = '' THEN
    RAISE EXCEPTION 'A booking purpose is required.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF pg_catalog.char_length(v_purpose) > 120 THEN
    RAISE EXCEPTION 'Booking purpose must not exceed 120 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_custom_purpose := NULLIF(pg_catalog.btrim(COALESCE(p_custom_purpose, '')), '');
  IF v_purpose = 'Other' AND v_custom_purpose IS NULL THEN
    RAISE EXCEPTION 'Custom purpose is required when purpose is Other.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_purpose <> 'Other' THEN
    v_custom_purpose := NULL;
  END IF;

  IF v_custom_purpose IS NOT NULL AND pg_catalog.char_length(v_custom_purpose) > 200 THEN
    RAISE EXCEPTION 'Custom purpose must not exceed 200 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_notes := NULLIF(pg_catalog.btrim(COALESCE(p_additional_notes, '')), '');
  IF v_notes IS NOT NULL AND pg_catalog.char_length(v_notes) > 1000 THEN
    RAISE EXCEPTION 'Additional notes must not exceed 1000 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Permission-letter attachment validation (mandatory or optional)
  v_attachment_path := NULLIF(pg_catalog.btrim(COALESCE(p_attachment_path, '')), '');
  v_attachment_filename := NULLIF(pg_catalog.btrim(COALESCE(p_attachment_filename, '')), '');
  v_attachment_type := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_attachment_type, ''))), '');
  v_attachment_size := p_attachment_size;

  v_has_any_attachment := (
    v_attachment_path IS NOT NULL
    OR v_attachment_filename IS NOT NULL
    OR v_attachment_type IS NOT NULL
    OR v_attachment_size IS NOT NULL
  );

  v_has_all_attachment := (
    v_attachment_path IS NOT NULL
    AND v_attachment_filename IS NOT NULL
    AND v_attachment_type IS NOT NULL
    AND v_attachment_size IS NOT NULL
  );

  IF v_has_any_attachment AND NOT v_has_all_attachment THEN
    RAISE EXCEPTION 'Incomplete permission-letter attachment metadata.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_space.requires_permission_letter AND NOT v_has_all_attachment THEN
    RAISE EXCEPTION 'PERMISSION_LETTER_REQUIRED: A signed permission letter upload is required for this space.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_has_all_attachment THEN
    IF pg_catalog.char_length(v_attachment_filename) > 255
       OR v_attachment_filename ~ '[/\\]' THEN
      RAISE EXCEPTION 'Attachment filename is invalid or exceeds 255 characters.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_attachment_type NOT IN ('application/pdf', 'image/jpeg', 'image/png') THEN
      RAISE EXCEPTION 'Unsupported attachment format. Allowed formats are PDF, JPG, JPEG, and PNG.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_attachment_size < 1 OR v_attachment_size > 5242880 THEN
      RAISE EXCEPTION 'Attachment size must be between 1 byte and 5 MB.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_attachment_path !~ (
      '^'
      || (v_user_id::text)
      || '/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(pdf|jpg|jpeg|png)$'
    ) THEN
      RAISE EXCEPTION 'Attachment storage path is invalid or does not belong to the authenticated user.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    v_path_extension := pg_catalog.lower(pg_catalog.substring(v_attachment_path, '\.([^.]+)$'));
    IF (v_path_extension = 'pdf' AND v_attachment_type <> 'application/pdf')
       OR (v_path_extension IN ('jpg', 'jpeg') AND v_attachment_type <> 'image/jpeg')
       OR (v_path_extension = 'png' AND v_attachment_type <> 'image/png') THEN
      RAISE EXCEPTION 'Attachment file extension does not match the declared MIME type.'
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT
      so.owner_id,
      NULLIF(pg_catalog.lower(pg_catalog.btrim(so.metadata ->> 'mimetype')), ''),
      CASE
        WHEN pg_catalog.btrim(COALESCE(so.metadata ->> 'size', '')) ~ '^[0-9]+$'
          THEN pg_catalog.btrim(so.metadata ->> 'size')::bigint
        ELSE NULL
      END
    INTO v_stored_owner_id, v_stored_mime, v_stored_size
    FROM storage.objects AS so
    WHERE so.bucket_id = 'permission-letters'
      AND so.name = v_attachment_path;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Uploaded permission letter could not be found in private storage.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_stored_owner_id IS DISTINCT FROM (v_user_id::text) THEN
      RAISE EXCEPTION 'Uploaded permission letter does not belong to the authenticated user.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_stored_mime IS NULL OR v_stored_size IS NULL THEN
      RAISE EXCEPTION 'Uploaded permission letter metadata is missing or invalid.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_stored_mime NOT IN ('application/pdf', 'image/jpeg', 'image/png') THEN
      RAISE EXCEPTION 'Stored attachment format is not allowed.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_stored_size < 1 OR v_stored_size > 5242880 THEN
      RAISE EXCEPTION 'Stored attachment size must be between 1 byte and 5 MB.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF (v_path_extension = 'pdf' AND v_stored_mime <> 'application/pdf')
       OR (v_path_extension IN ('jpg', 'jpeg') AND v_stored_mime <> 'image/jpeg')
       OR (v_path_extension = 'png' AND v_stored_mime <> 'image/png') THEN
      RAISE EXCEPTION 'Stored attachment MIME type does not match the file extension.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_stored_mime <> v_attachment_type OR v_stored_size <> v_attachment_size THEN
      RAISE EXCEPTION 'Declared attachment metadata does not match the stored file metadata.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.booking_attachments AS ba
      WHERE ba.storage_path = v_attachment_path
    ) THEN
      RAISE EXCEPTION 'This uploaded permission letter is already linked to another booking.'
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;

  IF v_space.booking_type = 'Direct' THEN
    v_status := 'Confirmed';
    v_authority := NULL;
  ELSE
    v_status := 'Pending Approval';
    v_authority := v_space.responsible_authority;
    IF v_authority IS NULL THEN
      RAISE EXCEPTION 'Approval-required space is missing responsible authority configuration.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_reference_code :=
      'BMS-'
      || pg_catalog.to_char(v_campus_now, 'YYYYMMDD')
      || '-'
      || pg_catalog.upper(
           pg_catalog.encode(extensions.gen_random_bytes(3), 'hex')
         );

    BEGIN
      INSERT INTO public.bookings (
        reference_code,
        space_id,
        user_id,
        booking_date,
        start_time,
        end_time,
        participant_count,
        purpose,
        custom_purpose,
        additional_notes,
        status,
        approval_authority
      )
      VALUES (
        v_reference_code,
        v_space.id,
        v_user_id,
        p_booking_date,
        p_start_time,
        p_end_time,
        p_participant_count,
        v_purpose,
        v_custom_purpose,
        v_notes,
        v_status,
        v_authority
      )
      RETURNING * INTO v_booking;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;
        IF v_constraint_name = 'bookings_reference_code_key' AND v_attempt < 5 THEN
          CONTINUE;
        END IF;
        RAISE;
      WHEN exclusion_violation THEN
        RAISE EXCEPTION 'BOOKING_SLOT_CONFLICT: The selected time slot conflicts with an existing confirmed or pending booking.'
          USING ERRCODE = 'exclusion_violation';
    END;
  END LOOP;

  IF v_has_all_attachment THEN
    INSERT INTO public.booking_attachments (
      booking_id,
      uploaded_by,
      attachment_kind,
      original_filename,
      storage_path,
      file_type,
      file_size
    )
    VALUES (
      v_booking.id,
      v_user_id,
      'permission_letter',
      v_attachment_filename,
      v_attachment_path,
      v_stored_mime,
      v_stored_size
    )
    RETURNING * INTO v_attachment;
  END IF;

  v_schedule_text :=
    pg_catalog.to_char(v_booking.booking_date, 'DD Mon YYYY')
    || ' ('
    || pg_catalog.to_char(v_booking.start_time, 'HH24:MI')
    || ' – '
    || pg_catalog.to_char(v_booking.end_time, 'HH24:MI')
    || ' IST)';

  IF v_booking.status = 'Confirmed' THEN
    INSERT INTO public.notifications (
      user_id,
      booking_id,
      booking_reference_code,
      notification_type,
      title,
      message
    )
    VALUES (
      v_booking.user_id,
      v_booking.id,
      v_booking.reference_code,
      'booking_confirmed',
      'Booking Confirmed',
      'Your direct booking ' || v_booking.reference_code || ' for ' || v_space.name
        || ' on ' || v_schedule_text || ' has been confirmed.'
    );
  ELSE
    INSERT INTO public.notifications (
      user_id,
      booking_id,
      booking_reference_code,
      notification_type,
      title,
      message
    )
    VALUES (
      v_booking.user_id,
      v_booking.id,
      v_booking.reference_code,
      'booking_pending_approval',
      'Booking Awaiting Admin Approval',
      'Your booking ' || v_booking.reference_code || ' for ' || v_space.name
        || ' on ' || v_schedule_text || ' has been submitted and is awaiting Admin approval.'
    );
  END IF;

  RETURN QUERY
  SELECT
    v_booking.id,
    v_booking.reference_code,
    v_booking.space_id,
    v_space.slug,
    v_space.name,
    v_space.code,
    v_space.category,
    v_space.building,
    v_space.floor,
    v_booking.user_id,
    v_booking.booking_date,
    v_booking.start_time,
    v_booking.end_time,
    v_booking.participant_count,
    v_booking.purpose,
    v_booking.custom_purpose,
    v_booking.additional_notes,
    v_booking.status,
    v_booking.approval_authority,
    v_booking.created_at,
    v_attachment.id,
    v_attachment.original_filename,
    v_attachment.storage_path,
    v_attachment.file_type,
    v_attachment.file_size,
    v_attachment.uploaded_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking(
  uuid,
  date,
  time,
  time,
  integer,
  text,
  text,
  text,
  text,
  text,
  text,
  bigint
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_booking(
  uuid,
  date,
  time,
  time,
  integer,
  text,
  text,
  text,
  text,
  text,
  text,
  bigint
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. Upgrade public.review_booking(...) to Enforce Maintenance Blocks
--     Preserves exact 3-arg signature, role rules, self-review block, IST
--     cutoff, notification creation, and audit logging. Acquires parent
--     `public.spaces FOR SHARE` before child `public.bookings FOR UPDATE` on
--     approvals to maintain canonical lock ordering against maintenance writes.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.review_booking(
  p_booking_id uuid,
  p_decision text,
  p_remarks text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  reference_code text,
  space_id uuid,
  space_slug text,
  space_name text,
  space_code text,
  space_category text,
  building text,
  floor text,
  user_id uuid,
  booking_date date,
  start_time time,
  end_time time,
  participant_count integer,
  purpose text,
  custom_purpose text,
  additional_notes text,
  status text,
  approval_authority text,
  reviewed_by uuid,
  reviewed_by_authority text,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reviewer_id uuid;
  v_reviewer_role text;
  v_decision text;
  v_remarks text;
  v_target_space_id uuid;
  v_space_lock_id uuid;
  v_space_active boolean := false;
  v_space_availability text;
  v_booking public.bookings%ROWTYPE;
  v_updated public.bookings%ROWTYPE;
  v_space record;
  v_campus_now timestamp;
  v_slot_end timestamp;
  v_maintenance_conflict record;
  v_decided_at timestamptz;
  v_next_status text;
  v_rejection_reason text;
  v_history_remarks text;
  v_schedule_text text;
BEGIN
  v_reviewer_id := auth.uid();
  IF v_reviewer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to review a booking.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.role
    INTO v_reviewer_role
    FROM public.profiles AS p
   WHERE p.id = v_reviewer_id;

  IF NOT FOUND OR v_reviewer_role NOT IN (
    'Admin',
    'Faculty Coordinator',
    'HOD',
    'Librarian',
    'Principal / Registrar'
  ) THEN
    RAISE EXCEPTION 'Only an authorized approval authority may review bookings.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_decision := pg_catalog.btrim(COALESCE(p_decision, ''));
  IF v_decision NOT IN ('Approved', 'Rejected') THEN
    RAISE EXCEPTION 'Review decision must be Approved or Rejected.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_remarks := NULLIF(pg_catalog.btrim(COALESCE(p_remarks, '')), '');
  IF v_remarks IS NOT NULL AND pg_catalog.char_length(v_remarks) > 1000 THEN
    RAISE EXCEPTION 'Review remarks must not exceed 1000 characters.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_decision = 'Rejected' AND v_remarks IS NULL THEN
    RAISE EXCEPTION 'A rejection reason is required when rejecting a booking.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION 'A valid booking ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_decision = 'Approved' THEN
    SELECT b.space_id
      INTO v_target_space_id
      FROM public.bookings AS b
     WHERE b.id = p_booking_id;

    IF v_target_space_id IS NOT NULL THEN
      SELECT s.id, s.is_active, s.availability_status
        INTO v_space_lock_id, v_space_active, v_space_availability
        FROM public.spaces AS s
       WHERE s.id = v_target_space_id
       FOR SHARE;
    END IF;
  END IF;

  SELECT b.*
    INTO v_booking
    FROM public.bookings AS b
   WHERE b.id = p_booking_id
     AND (
       (v_reviewer_role = 'Admin' AND b.approval_authority IS NOT NULL)
       OR b.approval_authority = v_reviewer_role
     )
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking record not found or not assigned to your authority scope.'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF v_booking.user_id = v_reviewer_id THEN
    RAISE EXCEPTION 'You cannot approve or reject your own booking request.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_booking.status = 'Cancelled' THEN
    RAISE EXCEPTION 'Cancelled bookings cannot be reviewed.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_booking.status = 'Confirmed' THEN
    RAISE EXCEPTION 'This booking has already been approved.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_booking.status = 'Rejected' THEN
    RAISE EXCEPTION 'This booking has already been rejected.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_booking.status <> 'Pending Approval' THEN
    RAISE EXCEPTION 'This booking is not eligible for review.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';
  v_slot_end := pg_catalog.upper(v_booking.slot_range);

  IF v_decision = 'Approved' THEN
    IF v_slot_end IS NULL OR v_slot_end <= v_campus_now THEN
      RAISE EXCEPTION 'Cannot approve a booking whose scheduled end time has already passed.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_space_lock_id IS NULL OR v_space_lock_id IS DISTINCT FROM v_booking.space_id OR NOT v_space_active THEN
      RAISE EXCEPTION 'Cannot approve booking: this campus space is currently inactive.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_space_availability = 'Under Maintenance' THEN
      RAISE EXCEPTION 'MAINTENANCE_WINDOW_CONFLICT: Cannot approve booking while this campus space is under maintenance.'
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT m.start_at, m.end_at, m.reason
      INTO v_maintenance_conflict
      FROM public.space_maintenance_windows AS m
     WHERE m.space_id = v_booking.space_id
       AND m.is_active = true
       AND m.window_range && v_booking.slot_range
     ORDER BY m.start_at ASC
     LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'MAINTENANCE_WINDOW_CONFLICT: Cannot approve booking because it overlaps scheduled maintenance (% – % IST): %.',
        pg_catalog.to_char(v_maintenance_conflict.start_at, 'DD Mon YYYY HH24:MI'),
        pg_catalog.to_char(v_maintenance_conflict.end_at, 'DD Mon YYYY HH24:MI'),
        v_maintenance_conflict.reason
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  v_decided_at := pg_catalog.now();
  v_next_status := CASE WHEN v_decision = 'Approved' THEN 'Confirmed' ELSE 'Rejected' END;
  v_rejection_reason := CASE WHEN v_decision = 'Rejected' THEN v_remarks ELSE NULL END;
  v_history_remarks := CASE WHEN v_decision = 'Approved' THEN v_remarks ELSE NULL END;

  BEGIN
    UPDATE public.bookings AS b
       SET status = v_next_status,
           reviewed_by = v_reviewer_id,
           reviewed_by_authority = v_reviewer_role,
           reviewed_at = v_decided_at,
           rejection_reason = v_rejection_reason
     WHERE b.id = v_booking.id
    RETURNING * INTO v_updated;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'BOOKING_SLOT_CONFLICT: Cannot approve because this slot overlaps another active booking.'
        USING ERRCODE = 'exclusion_violation';
  END;

  INSERT INTO public.approval_history (
    booking_id,
    reviewer_id,
    authority,
    decision,
    remarks,
    rejection_reason,
    decided_at
  )
  VALUES (
    v_updated.id,
    v_reviewer_id,
    v_reviewer_role,
    v_decision,
    v_history_remarks,
    v_rejection_reason,
    v_decided_at
  );

  SELECT
    s.slug,
    s.name,
    s.code,
    s.category,
    s.building,
    s.floor
  INTO v_space
  FROM public.spaces AS s
  WHERE s.id = v_updated.space_id;

  v_schedule_text :=
    pg_catalog.to_char(v_updated.booking_date, 'DD Mon YYYY')
    || ' ('
    || pg_catalog.to_char(v_updated.start_time, 'HH24:MI')
    || ' – '
    || pg_catalog.to_char(v_updated.end_time, 'HH24:MI')
    || ' IST)';

  IF v_decision = 'Approved' THEN
    INSERT INTO public.notifications (
      user_id,
      booking_id,
      booking_reference_code,
      notification_type,
      title,
      message
    )
    VALUES (
      v_updated.user_id,
      v_updated.id,
      v_updated.reference_code,
      'booking_approved',
      'Booking Approved',
      'Your booking ' || v_updated.reference_code || ' for ' || v_space.name
        || ' on ' || v_schedule_text || ' has been approved by ' || v_reviewer_role || '.'
    );
  ELSE
    INSERT INTO public.notifications (
      user_id,
      booking_id,
      booking_reference_code,
      notification_type,
      title,
      message
    )
    VALUES (
      v_updated.user_id,
      v_updated.id,
      v_updated.reference_code,
      'booking_rejected',
      'Booking Rejected',
      'Your booking ' || v_updated.reference_code || ' for ' || v_space.name
        || ' on ' || v_schedule_text || ' was rejected by ' || v_reviewer_role
        || '. Reason: ' || v_rejection_reason
    );
  END IF;

  RETURN QUERY
  SELECT
    v_updated.id,
    v_updated.reference_code,
    v_updated.space_id,
    v_space.slug,
    v_space.name,
    v_space.code,
    v_space.category,
    v_space.building,
    v_space.floor,
    v_updated.user_id,
    v_updated.booking_date,
    v_updated.start_time,
    v_updated.end_time,
    v_updated.participant_count,
    v_updated.purpose,
    v_updated.custom_purpose,
    v_updated.additional_notes,
    v_updated.status,
    v_updated.approval_authority,
    v_updated.reviewed_by,
    v_updated.reviewed_by_authority,
    v_updated.reviewed_at,
    v_updated.rejection_reason,
    v_updated.created_at,
    v_updated.cancelled_at,
    v_updated.cancelled_by;
END;
$$;

REVOKE ALL ON FUNCTION public.review_booking(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_booking(uuid, text, text) TO authenticated;

COMMIT;
