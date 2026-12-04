-- ============================================================================
-- BOOK MY SPACE — Phase 06B Persistent Notifications & Atomic RPC Triggers
-- ============================================================================
-- Purpose:
--   1. Creates `public.notifications` for persistent booking owner alerts.
--   2. Enforces deny-by-default RLS and SELECT-only client privileges so users
--      can read ONLY their own notifications and cannot insert, delete, or
--      modify notification ownership or content.
--   3. Exposes hardened `mark_notification_read(uuid)` and
--      `mark_all_notifications_read()` RPCs that derive identity exclusively
--      from `auth.uid()`.
--   4. Upgrades `public.create_booking` (preserving exact 12-arg signature) and
--      `public.review_booking` (preserving exact 3-arg signature) to atomically
--      insert owner notifications within the same transaction.
--
-- Scope Notes:
--   - Forward-only migration; does NOT modify previously deployed migrations.
--   - All campus date/time descriptions use IST (`Asia/Kolkata`).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Notifications Table & Constraints
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE CASCADE,
  booking_reference_code text,
  notification_type text NOT NULL CHECK (
    notification_type IN (
      'booking_confirmed',
      'booking_pending_approval',
      'booking_approved',
      'booking_rejected'
    )
  ),
  title text NOT NULL CHECK (
    pg_catalog.char_length(pg_catalog.btrim(title)) > 0
    AND pg_catalog.char_length(title) <= 160
  ),
  message text NOT NULL CHECK (
    pg_catalog.char_length(pg_catalog.btrim(message)) > 0
    AND pg_catalog.char_length(message) <= 1500
  ),
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  CONSTRAINT notifications_read_state_consistency CHECK (
    (is_read = false AND read_at IS NULL)
    OR (is_read = true AND read_at IS NOT NULL)
  )
);

COMMENT ON TABLE public.notifications IS
  'Persistent booking owner notifications populated atomically by create_booking and review_booking RPCs.';

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE is_read = false;

CREATE INDEX IF NOT EXISTS idx_notifications_booking_id
  ON public.notifications (booking_id)
  WHERE booking_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Least-Privilege RLS & Grants for public.notifications
--    - `anon` has ZERO access.
--    - `authenticated` receives SELECT ONLY; direct INSERT/UPDATE/DELETE are
--      revoked so users cannot forge notifications or tamper with ownership/text.
--    - Only own notifications (`user_id = auth.uid()`) are readable.
-- ----------------------------------------------------------------------------
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL
    AND user_id = (SELECT auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 3. Hardened Read-State RPCs (Owner-Scoped, Server-Timestamped)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_notification_read(
  p_notification_id uuid
)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  booking_id uuid,
  booking_reference_code text,
  notification_type text,
  title text,
  message text,
  is_read boolean,
  read_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_updated public.notifications%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update notifications.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_notification_id IS NULL THEN
    RAISE EXCEPTION 'A valid notification ID is required.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  UPDATE public.notifications AS n
     SET is_read = true,
         read_at = COALESCE(n.read_at, pg_catalog.now())
   WHERE n.id = p_notification_id
     AND n.user_id = v_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Notification record not found.'
      USING ERRCODE = 'no_data_found';
  END IF;

  RETURN QUERY
  SELECT
    v_updated.id,
    v_updated.user_id,
    v_updated.booking_id,
    v_updated.booking_reference_code,
    v_updated.notification_type,
    v_updated.title,
    v_updated.message,
    v_updated.is_read,
    v_updated.read_at,
    v_updated.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notification_read(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_updated_count integer;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update notifications.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.notifications AS n
     SET is_read = true,
         read_at = pg_catalog.now()
   WHERE n.user_id = v_user_id
     AND n.is_read = false;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_all_notifications_read() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Upgrade public.create_booking(...) to Atomically Notify Booking Owner
--    Preserves exact 12-arg signature, storage/attachment validation, capacity
--    and overlap enforcement, and return columns from Phase 05E.5.1.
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
-- 5. Upgrade public.review_booking(...) to Atomically Notify Booking Owner
--    Preserves exact 3-arg signature, Central Admin + 4 institutional roles,
--    self-review block, IST cutoff, exclusion conflict handling, and returns.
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
