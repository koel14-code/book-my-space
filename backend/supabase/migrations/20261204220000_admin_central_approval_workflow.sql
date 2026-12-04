-- ============================================================================
-- BOOK MY SPACE — Central Administrator Approval Workflow (Forward-Only)
-- ============================================================================
-- Purpose:
--   1. Enables ONE central `Admin` account to review, approve, or reject all
--      `Pending Approval` bookings across every approval-required space
--      category and view their attached permission letters.
--   2. Excludes Direct bookings (`approval_authority IS NULL`, auto-confirmed)
--      from administrative approval access and queues.
--   3. Preserves `spaces.responsible_authority` and `bookings.approval_authority`
--      (`HOD`, `Principal / Registrar`, `Librarian`, `Faculty Coordinator`) so
--      future section-wise multi-authority routing works without schema rework.
--   4. Preserves strict RLS, self-review blocking, IST expiry checks,
--      rejection-reason requirements, and revoked client table writes.
--
-- Scope Notes:
--   - Forward-only migration; does NOT edit any previously deployed migration.
--   - Storage object RLS (`storage.objects`) is configured via Supabase
--     Dashboard -> Storage -> Policies per `backend/supabase/STORAGE_POLICIES_SETUP.md`.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Expand Authority Audit CHECK Constraints to Support `'Admin'`
--    Keeps `bookings.approval_authority` and `spaces.responsible_authority`
--    scoped to institutional signatory roles for future routing.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT c.conname
    FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = c.conrelid
     AND a.attnum = ANY (c.conkey)
    WHERE c.conrelid = 'public.bookings'::regclass
      AND c.contype = 'c'
      AND a.attname = 'reviewed_by_authority'
      AND pg_catalog.array_length(c.conkey, 1) = 1
      AND NOT a.attisdropped
  LOOP
    EXECUTE pg_catalog.format(
      'ALTER TABLE public.bookings DROP CONSTRAINT %I',
      v_constraint_name
    );
  END LOOP;

  FOR v_constraint_name IN
    SELECT c.conname
    FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = c.conrelid
     AND a.attnum = ANY (c.conkey)
    WHERE c.conrelid = 'public.approval_history'::regclass
      AND c.contype = 'c'
      AND a.attname = 'authority'
      AND pg_catalog.array_length(c.conkey, 1) = 1
      AND NOT a.attisdropped
  LOOP
    EXECUTE pg_catalog.format(
      'ALTER TABLE public.approval_history DROP CONSTRAINT %I',
      v_constraint_name
    );
  END LOOP;
END
$$;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_reviewed_by_authority_check CHECK (
    reviewed_by_authority IS NULL
    OR reviewed_by_authority IN (
      'Admin',
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    )
  );

ALTER TABLE public.approval_history
  ADD CONSTRAINT approval_history_authority_check CHECK (
    authority IN (
      'Admin',
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Update SELECT RLS Policies to Support Central `Admin` Oversight
--    - `Student` and `Faculty` receive zero administrative approval access.
--    - Direct bookings (`approval_authority IS NULL`) remain invisible to Admin
--      authority policies (even if an optional attachment was uploaded).
--    - `Admin` can inspect all `Pending Approval` bookings (and bookings they
--      previously reviewed), along with their space metadata, history, and
--      permission-letter attachment metadata.
-- ----------------------------------------------------------------------------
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
        AND (
          (
            p.role = 'Admin'
            AND (
              bookings.status = 'Pending Approval'
              OR bookings.reviewed_by = (SELECT auth.uid())
            )
          )
          OR (
            p.role IN (
              'Faculty Coordinator',
              'HOD',
              'Principal / Registrar',
              'Librarian'
            )
            AND p.role = bookings.approval_authority
          )
        )
    )
  );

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
                AND (
                  (
                    p.role = 'Admin'
                    AND (
                      b.status = 'Pending Approval'
                      OR b.reviewed_by = (SELECT auth.uid())
                    )
                  )
                  OR (
                    p.role IN (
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
        )
    )
  );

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
                AND (
                  (
                    p.role = 'Admin'
                    AND (
                      b.status = 'Pending Approval'
                      OR b.reviewed_by = (SELECT auth.uid())
                    )
                  )
                  OR (
                    p.role IN (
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
        )
    )
  );

DROP POLICY IF EXISTS booking_attachments_select_authorized ON public.booking_attachments;
CREATE POLICY booking_attachments_select_authorized
  ON public.booking_attachments
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.bookings AS b
      WHERE b.id = booking_attachments.booking_id
        AND (
          b.user_id = (SELECT auth.uid())
          OR (
            b.approval_authority IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.profiles AS p
              WHERE p.id = (SELECT auth.uid())
                AND (
                  (
                    p.role = 'Admin'
                    AND (
                      b.status = 'Pending Approval'
                      OR b.reviewed_by = (SELECT auth.uid())
                    )
                  )
                  OR (
                    p.role IN (
                      'Faculty Coordinator',
                      'HOD',
                      'Librarian',
                      'Principal / Registrar'
                    )
                    AND p.role = b.approval_authority
                  )
                )
            )
          )
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Upgrade public.review_booking(uuid, text, text) for Central `Admin`
--    Preserves exact return columns, self-review blocking, IST expiry rules,
--    Direct-booking exclusion, and 4 future section-wise authority roles.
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

COMMIT;
