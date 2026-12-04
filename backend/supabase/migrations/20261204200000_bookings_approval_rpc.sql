-- ============================================================================
-- BOOK MY SPACE — Phase 05E.4 Secure RBAC Authority Approval RPC
-- ============================================================================
-- Purpose:
--   Exposes `public.review_booking(uuid, text, text)` so verified institutional
--   approval authorities (`Faculty Coordinator`, `HOD`, `Librarian`,
--   `Principal / Registrar`) can atomically approve or reject Pending Approval
--   bookings assigned to their authority scope and append `approval_history`,
--   without granting direct client INSERT, UPDATE, or DELETE access.
--
-- Security & Validation Rules:
--   1. Derives caller identity exclusively from `auth.uid()` and trusted role
--      from `public.profiles.role`. Excludes `Student`, `Faculty`, and `Admin`.
--   2. Scopes locked lookup (`FOR UPDATE`) to `b.id = p_booking_id` AND
--      `b.approval_authority = v_reviewer_role`, returning a uniform
--      `no_data_found` error so callers cannot probe other authorities' UUIDs.
--   3. Blocks self-review (`v_booking.user_id = v_reviewer_id`).
--   4. Allows review only when `status = 'Pending Approval'`.
--   5. Rejects `Approved` decisions when `upper(slot_range)` has passed in
--      campus IST (`Asia/Kolkata`, including overnight rollovers); allows
--      `Rejected` decisions on expired Pending Approval bookings when a
--      non-empty rejection reason is supplied.
--   6. Updates `public.bookings` and inserts into `public.approval_history`
--      atomically within the same transaction.
--
-- Scope Notes:
--   - Forward-only migration; preserves all existing deployed migrations, RLS
--     policies, and revoked client write privileges.
-- ============================================================================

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
  v_booking public.bookings%ROWTYPE;
  v_updated public.bookings%ROWTYPE;
  v_space record;
  v_campus_now timestamp;
  v_slot_end timestamp;
  v_decided_at timestamptz;
  v_next_status text;
  v_rejection_reason text;
  v_history_remarks text;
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

  SELECT b.*
    INTO v_booking
    FROM public.bookings AS b
   WHERE b.id = p_booking_id
     AND b.approval_authority = v_reviewer_role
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

  IF v_decision = 'Approved' AND (v_slot_end IS NULL OR v_slot_end <= v_campus_now) THEN
    RAISE EXCEPTION 'Cannot approve a booking whose scheduled end time has already passed.'
      USING ERRCODE = 'check_violation';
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
