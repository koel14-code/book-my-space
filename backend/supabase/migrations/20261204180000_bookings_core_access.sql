-- ============================================================================
-- BOOK MY SPACE — Phase 05E.1 Bookings Core Read Access & Hardened RPC Baseline
-- ============================================================================
-- Purpose:
--   1. Enables least-privilege SELECT access on `public.bookings` and
--      `public.approval_history` scoped strictly to booking owners and matching
--      database-verified approval authorities (`public.profiles.role`).
--   2. Preserves all client write revocations (`INSERT`, `UPDATE`, `DELETE`) on
--      `public.bookings`, `public.approval_history`, and `public.booking_attachments`.
--   3. Adds minimal historical space visibility on `public.spaces` only for
--      spaces referenced by bookings a caller is authorized to view.
--   4. Exposes `public.get_space_availability(uuid, date)` for privacy-safe,
--      authenticated slot availability checks without exposing other users' PII.
--   5. Exposes `public.create_booking(...)` to derive `user_id`, `reference_code`,
--      `status`, and `approval_authority` server-side while relying on the GiST
--      exclusion constraint for concurrent overlap prevention.
--
-- Temporary Limitation (Phase 05E.1):
--   - Permission-letter file storage and `public.booking_attachments` upload
--     workflows will be added in Phase 05E.5. Until then, `create_booking`
--     explicitly blocks spaces with `requires_permission_letter = true` so
--     mandatory permission letters cannot be bypassed.
--
-- Scope & Deployment Notes:
--   - Forward-only migration; does NOT alter earlier deployed migrations.
--   - Campus local schedule comparisons use `'Asia/Kolkata'` timezone.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Least-Privilege SQL Grants for Bookings & Approval History
--    Direct client writes remain completely revoked; mutations go through RPCs.
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON
  public.bookings,
  public.approval_history
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
  public.bookings,
  public.approval_history
TO authenticated;

GRANT ALL ON
  public.bookings,
  public.approval_history
TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Row Level Security Policies: public.bookings (SELECT only)
--    - Owners can read only their own bookings.
--    - Authority reviewers can read only bookings assigned to their trusted
--      `public.profiles.role` (`Faculty Coordinator`, `HOD`,
--      `Principal / Registrar`, or `Librarian`).
--    - Ordinary `Student` and `Faculty` roles receive zero reviewer access.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS bookings_select_own ON public.bookings;
CREATE POLICY bookings_select_own
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND user_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS bookings_select_assigned_authority ON public.bookings;
CREATE POLICY bookings_select_assigned_authority
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND approval_authority IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN (
          'Faculty Coordinator',
          'HOD',
          'Principal / Registrar',
          'Librarian'
        )
        AND p.role = bookings.approval_authority
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Row Level Security Policies: public.approval_history (SELECT only)
--    Visible only to the parent booking's owner or assigned authority role.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS approval_history_select_authorized ON public.approval_history;
CREATE POLICY approval_history_select_authorized
  ON public.approval_history
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.bookings AS b
      WHERE b.id = approval_history.booking_id
        AND (
          b.user_id = (SELECT auth.uid())
          OR (
            b.approval_authority IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.profiles AS p
              WHERE p.id = (SELECT auth.uid())
                AND p.role IN (
                  'Faculty Coordinator',
                  'HOD',
                  'Principal / Registrar',
                  'Librarian'
                )
                AND p.role = b.approval_authority
            )
          )
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 4. Minimal Historical Space Visibility on public.spaces
--    Preserves `spaces_select_active` from Phase 05D while allowing users and
--    authorities to resolve space metadata on historical bookings even if a
--    space is later marked `is_active = false`.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS spaces_select_for_authorized_bookings ON public.spaces;
CREATE POLICY spaces_select_for_authorized_bookings
  ON public.spaces
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.bookings AS b
      WHERE b.space_id = spaces.id
        AND (
          b.user_id = (SELECT auth.uid())
          OR (
            b.approval_authority IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.profiles AS p
              WHERE p.id = (SELECT auth.uid())
                AND p.role IN (
                  'Faculty Coordinator',
                  'HOD',
                  'Principal / Registrar',
                  'Librarian'
                )
                AND p.role = b.approval_authority
            )
          )
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Privacy-Safe Availability RPC: public.get_space_availability(...)
--    Returns active blocking slots (`Confirmed`, `Pending Approval`) for an
--    active space without leaking other users' identity, purpose, notes,
--    rejection reasons, reference codes, or attachment metadata.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_space_availability(
  p_space_id uuid,
  p_booking_date date DEFAULT NULL
)
RETURNS TABLE (
  space_id uuid,
  booking_date date,
  start_time time,
  end_time time,
  status text,
  is_own_booking boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_space_active boolean;
  v_campus_today date;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to inspect space availability.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_space_id IS NULL THEN
    RAISE EXCEPTION 'A valid space ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT s.is_active
    INTO v_space_active
    FROM public.spaces AS s
   WHERE s.id = p_space_id;

  IF NOT FOUND OR NOT v_space_active THEN
    RAISE EXCEPTION 'Requested space does not exist or is currently inactive.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_campus_today := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;

  IF p_booking_date IS NOT NULL THEN
    RETURN QUERY
    SELECT
      b.space_id,
      b.booking_date,
      b.start_time,
      b.end_time,
      b.status,
      (b.user_id = v_caller_id) AS is_own_booking
    FROM public.bookings AS b
    WHERE b.space_id = p_space_id
      AND b.status IN ('Confirmed', 'Pending Approval')
      AND b.slot_range && pg_catalog.tsrange(
        p_booking_date::timestamp,
        (p_booking_date + 1)::timestamp,
        '[)'
      )
    ORDER BY b.booking_date ASC, b.start_time ASC;
  ELSE
    RETURN QUERY
    SELECT
      b.space_id,
      b.booking_date,
      b.start_time,
      b.end_time,
      b.status,
      (b.user_id = v_caller_id) AS is_own_booking
    FROM public.bookings AS b
    WHERE b.space_id = p_space_id
      AND b.status IN ('Confirmed', 'Pending Approval')
      AND b.booking_date >= (v_campus_today - 1)
    ORDER BY b.booking_date ASC, b.start_time ASC;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_space_availability(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_space_availability(uuid, date) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Hardened Booking Creation RPC: public.create_booking(...)
--    - Derives `user_id` exclusively from `auth.uid()`.
--    - Derives `status` and `approval_authority` from `public.spaces`.
--    - Generates unique `BMS-YYYYMMDD-XXXXXX` `reference_code` on the server.
--    - Enforces campus date/time bounds, capacity, space activity, maintenance
--      status, and mandatory permission-letter protection.
--    - Preserves `bookings_no_overlapping_active_slots` exclusion constraint for
--      concurrent conflict prevention with a clear 23P01 error message.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_booking(
  p_space_id uuid,
  p_booking_date date,
  p_start_time time,
  p_end_time time,
  p_participant_count integer,
  p_purpose text,
  p_custom_purpose text DEFAULT NULL,
  p_additional_notes text DEFAULT NULL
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
  created_at timestamptz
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
  v_purpose text;
  v_custom_purpose text;
  v_notes text;
  v_status text;
  v_authority text;
  v_reference_code text;
  v_booking public.bookings%ROWTYPE;
  v_constraint_name text;
  v_attempt integer := 0;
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

  IF v_space.requires_permission_letter THEN
    RAISE EXCEPTION 'PERMISSION_LETTER_REQUIRED: This space requires an uploaded permission letter, which is gated until secure file storage is enabled in Phase 05E.5.'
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
    v_booking.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking(uuid, date, time, time, integer, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking(uuid, date, time, time, integer, text, text, text) TO authenticated;
