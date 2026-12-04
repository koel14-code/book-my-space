-- ============================================================================
-- BOOK MY SPACE — Phase 05E.3 Secure Booking Cancellation RPC
-- ============================================================================
-- Purpose:
--   Exposes `public.cancel_booking(uuid)` so authenticated users can cancel
--   strictly their own eligible bookings without granting direct table UPDATE
--   or DELETE privileges on `public.bookings` or `public.approval_history`.
--
-- Security & Eligibility Rules:
--   1. Caller identity is derived exclusively from `auth.uid()`.
--   2. Target row is locked with `FOR UPDATE` for atomic concurrency safety.
--   3. Ownership (`v_booking.user_id = v_user_id`) is verified first so callers
--      cannot cancel or probe another user's booking.
--   4. Only `Pending Approval` or `Confirmed` bookings whose scheduled end
--      timestamp (`upper(slot_range)`) is still in the future (campus IST
--      `Asia/Kolkata`) may be cancelled.
--   5. Sets `status = 'Cancelled'`, `cancelled_at = pg_catalog.now()`, and
--      `cancelled_by = v_user_id`, leaving `approval_history` intact and
--      immediately freeing the slot from `bookings_no_overlapping_active_slots`.
--
-- Scope Notes:
--   - Forward-only migration; does NOT alter earlier deployed migrations.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id uuid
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
  v_user_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_updated public.bookings%ROWTYPE;
  v_space record;
  v_campus_now timestamp;
  v_slot_end timestamp;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to cancel a booking.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION 'A valid booking ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT b.*
    INTO v_booking
    FROM public.bookings AS b
   WHERE b.id = p_booking_id
     AND b.user_id = v_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking record not found or you do not have permission to cancel it.'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF v_booking.status = 'Cancelled' THEN
    RAISE EXCEPTION 'This booking has already been cancelled.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_booking.status = 'Rejected' THEN
    RAISE EXCEPTION 'Rejected bookings cannot be cancelled.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_booking.status NOT IN ('Pending Approval', 'Confirmed') THEN
    RAISE EXCEPTION 'This booking is not eligible for cancellation.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_campus_now := pg_catalog.now() AT TIME ZONE 'Asia/Kolkata';
  v_slot_end := pg_catalog.upper(v_booking.slot_range);

  IF v_slot_end IS NULL OR v_slot_end <= v_campus_now THEN
    RAISE EXCEPTION 'Bookings whose scheduled end time has passed cannot be cancelled.'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.bookings AS b
     SET status = 'Cancelled',
         cancelled_at = pg_catalog.now(),
         cancelled_by = v_user_id
   WHERE b.id = v_booking.id
  RETURNING * INTO v_updated;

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

REVOKE ALL ON FUNCTION public.cancel_booking(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid) TO authenticated;
