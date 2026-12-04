-- ============================================================================
-- BOOK MY SPACE — Phase 05E.5.1 Permission Letter Storage & Attachments RPC
-- ============================================================================
-- Purpose:
--   1. Provisions the private `permission-letters` Supabase Storage bucket
--      (5 MB limit; PDF, JPEG, and PNG only; public access disabled).
--   2. Enables `SELECT`-only RLS on `public.booking_attachments` scoped strictly
--      to booking owners and matching database-verified approval authorities
--      (`Faculty Coordinator`, `HOD`, `Librarian`, `Principal / Registrar`).
--   3. Replaces the 8-argument `public.create_booking` signature (after
--      dropping the old overload cleanly) with a hardened 12-argument
--      forward-only RPC that verifies `storage.objects.owner_id`, derives
--      MIME type and size directly from `storage.objects.metadata`
--      (`mimetype`, `size`), rejects missing/invalid/mismatched metadata, and
--      stores attachment metadata atomically in `public.booking_attachments`.
--
-- Storage Policy Deployment Note (Confirmed Live Role Constraints):
--   - In the live Supabase project, the SQL Editor role can INSERT into
--     `storage.buckets` and SELECT/UPDATE `storage.objects`, but does NOT own
--     `storage.objects`, is not a superuser, and lacks CREATE on `storage`.
--   - In PostgreSQL, `CREATE POLICY` / `DROP POLICY` on a table requires table
--     ownership or superuser privileges (`42501: must be owner of table
--     objects`). Including `storage.objects` policy DDL inside this SQL Editor
--     transaction would cause the entire migration to roll back.
--   - Because `storage.objects` already enforces RLS (deny-by-default),
--     creating `permission-letters` with `public = false` keeps it locked down
--     until you add the 3 `storage.objects` policies via **Supabase Dashboard
--     → Storage → Policies** (backed by `supabase_storage_admin`), documented
--     in `backend/supabase/STORAGE_POLICIES_SETUP.md`.
--
-- Scope Notes:
--   - Forward-only migration; does NOT edit previously deployed migrations.
--   - Grants SELECT only on `public.booking_attachments` to `authenticated`.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Private Storage Bucket: permission-letters (Idempotent)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'permission-letters',
  'permission-letters',
  false,
  5242880,
  ARRAY['application/pdf', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 2. Storage Object RLS Policies (`permission-letters`)
--    Managed via Supabase Dashboard -> Storage -> Policies (or
--    `supabase_storage_admin`) because the SQL Editor role does not own
--    `storage.objects`. Until those 3 policies are configured in the Dashboard,
--    `permission-letters` remains private and deny-by-default for clients.
--    Exact policy definitions are documented in:
--      backend/supabase/STORAGE_POLICIES_SETUP.md
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 3. Least-Privilege SQL Grants & RLS: public.booking_attachments
--    Read-only SELECT access for booking owners and assigned authority roles.
--    Direct INSERT, UPDATE, and DELETE remain revoked from client roles.
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON public.booking_attachments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.booking_attachments TO authenticated;
GRANT ALL ON public.booking_attachments TO service_role;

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
                AND p.role IN (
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
  );

-- ----------------------------------------------------------------------------
-- 4. Drop Legacy 8-Argument create_booking Overload Before Creating 12-Argument
--    Required so PostgREST RPC resolution is unambiguous and the old 8-arg
--    function cannot remain as a bypass or stale signature.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_booking(
  uuid,
  date,
  time,
  time,
  integer,
  text,
  text,
  text
);

-- ----------------------------------------------------------------------------
-- 5. Upgraded Hardened Booking Creation RPC: public.create_booking(...)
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

COMMIT;
