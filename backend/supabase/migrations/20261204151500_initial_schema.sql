-- ============================================================================
-- BOOK MY SPACE — Phase 05B.1 Secure PostgreSQL Schema & Deployment Baseline
-- ============================================================================
-- Purpose:
--   Establishes the 7 core tables, constraints, indexes, database-level
--   booking conflict exclusion, participant-capacity validation trigger,
--   and a deny-by-default RLS + privilege baseline for Supabase.
--
-- Scope Notes:
--   - Prepared locally; do NOT execute automatically against remote DB.
--   - RLS is ENABLED on all 7 tables with ZERO permissive policies
--     (deny-by-default until Phase 05G defines explicit role policies).
--   - Client roles (`anon`, `authenticated`) have all table and function
--     privileges explicitly revoked at this baseline stage.
--   - Does NOT seed fake production users or mock data rows.
-- ============================================================================

-- Required for UUID generation and GiST exclusion constraints combining uuid + tsrange.
-- Installing into `extensions` matches Supabase conventions; search_path includes both
-- `public` and `extensions` for operator class resolution during migration execution.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

SET search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- Shared Trigger Function: auto-maintain updated_at timestamps
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. profiles
--    Extends Supabase auth.users with institutional identity and RBAC role.
--    Security: Role updates must remain restricted to Admin / service_role
--    via column-level grants and Phase 05G RLS policies.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
  email text NOT NULL UNIQUE CHECK (char_length(trim(email)) > 0),
  department text,
  institutional_id text UNIQUE,
  role text NOT NULL DEFAULT 'Student' CHECK (
    role IN (
      'Student',
      'Faculty',
      'HOD',
      'Principal / Registrar',
      'Librarian',
      'Faculty Coordinator',
      'Admin'
    )
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.profiles IS
  'Institutional user profiles linked 1:1 with auth.users. Deny-by-default RLS enabled; role changes restricted to Admin/service_role in Phase 05G.';

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_department ON public.profiles (department);

DROP TRIGGER IF EXISTS trg_profiles_set_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. spaces
--    Campus space catalog and data-driven booking/approval policy metadata.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.spaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) > 0),
  category text NOT NULL CHECK (
    category IN (
      'Classrooms',
      'Laboratories',
      'Library & Reading Rooms',
      'Seminar Rooms',
      'Auditorium',
      'Activity Rooms',
      'Project & Innovation Spaces'
    )
  ),
  broad_category text NOT NULL CHECK (
    broad_category IN (
      'Academic',
      'Study',
      'Events',
      'Activities',
      'Technical',
      'Projects'
    )
  ),
  building text NOT NULL CHECK (char_length(trim(building)) > 0),
  floor text NOT NULL CHECK (char_length(trim(floor)) > 0),
  capacity integer NOT NULL CHECK (capacity > 0),
  description text NOT NULL DEFAULT '',
  availability_status text NOT NULL DEFAULT 'Available' CHECK (
    availability_status IN ('Available', 'Occupied', 'Under Maintenance')
  ),
  permitted_activities text[] NOT NULL DEFAULT '{}',
  booking_type text NOT NULL DEFAULT 'Direct' CHECK (
    booking_type IN ('Direct', 'Approval Required')
  ),
  requires_permission_letter boolean NOT NULL DEFAULT false,
  responsible_authority text CHECK (
    responsible_authority IS NULL OR responsible_authority IN (
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    )
  ),
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spaces_policy_authority_consistency CHECK (
    (booking_type = 'Direct' AND responsible_authority IS NULL)
    OR (booking_type = 'Approval Required' AND responsible_authority IS NOT NULL)
  )
);

COMMENT ON TABLE public.spaces IS
  'Reservable campus spaces aligned with frontend DiscoveryCategoryName, BroadCategoryName, and BookingPolicy models.';

CREATE INDEX IF NOT EXISTS idx_spaces_category_capacity_status
  ON public.spaces (category, capacity, availability_status)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_spaces_broad_category
  ON public.spaces (broad_category);

CREATE INDEX IF NOT EXISTS idx_spaces_building
  ON public.spaces (building);

CREATE INDEX IF NOT EXISTS idx_spaces_responsible_authority
  ON public.spaces (responsible_authority)
  WHERE responsible_authority IS NOT NULL;

DROP TRIGGER IF EXISTS trg_spaces_set_updated_at ON public.spaces;
CREATE TRIGGER trg_spaces_set_updated_at
  BEFORE UPDATE ON public.spaces
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. facilities
--    Reusable facility catalog (e.g., Air Conditioning, Projector, Wi-Fi).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) > 0),
  icon_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.facilities IS
  'Normalized campus facility definitions mapped to spaces via space_facilities.';

-- ----------------------------------------------------------------------------
-- 4. space_facilities
--    Many-to-many join table linking spaces and facilities.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.space_facilities (
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  facility_id uuid NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (space_id, facility_id)
);

CREATE INDEX IF NOT EXISTS idx_space_facilities_facility_id
  ON public.space_facilities (facility_id);

-- ----------------------------------------------------------------------------
-- 5. bookings
--    Space reservation requests with generated half-open slot_range and GiST
--    exclusion constraint preventing overlapping Confirmed / Pending Approval slots.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE CHECK (char_length(trim(reference_code)) > 0),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  booking_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  -- Half-open interval [start, end). When end_time < start_time, end rolls over to next day
  -- so overnight intervals are represented accurately in immutable tsrange math.
  slot_range tsrange GENERATED ALWAYS AS (
    tsrange(
      booking_date + start_time,
      (booking_date + CASE WHEN end_time < start_time THEN 1 ELSE 0 END) + end_time,
      '[)'
    )
  ) STORED,
  participant_count integer NOT NULL CHECK (participant_count >= 1),
  purpose text NOT NULL CHECK (char_length(trim(purpose)) > 0),
  custom_purpose text,
  additional_notes text,
  status text NOT NULL DEFAULT 'Pending Approval' CHECK (
    status IN ('Confirmed', 'Pending Approval', 'Rejected', 'Cancelled')
  ),
  approval_authority text CHECK (
    approval_authority IS NULL OR approval_authority IN (
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    )
  ),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by_authority text CHECK (
    reviewed_by_authority IS NULL OR reviewed_by_authority IN (
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    )
  ),
  reviewed_at timestamptz,
  rejection_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT bookings_non_zero_duration CHECK (start_time <> end_time),
  CONSTRAINT bookings_custom_purpose_when_other CHECK (
    purpose <> 'Other'
    OR (custom_purpose IS NOT NULL AND char_length(trim(custom_purpose)) > 0)
  ),
  CONSTRAINT bookings_rejection_reason_required CHECK (
    status <> 'Rejected'
    OR (rejection_reason IS NOT NULL AND char_length(trim(rejection_reason)) > 0)
  ),
  -- Prevent overlapping Confirmed or Pending Approval reservations on the same space.
  -- Cancelled and Rejected bookings are excluded so those slots immediately reopen.
  CONSTRAINT bookings_no_overlapping_active_slots EXCLUDE USING gist (
    space_id WITH =,
    slot_range WITH &&
  ) WHERE (status IN ('Confirmed', 'Pending Approval'))
);

COMMENT ON TABLE public.bookings IS
  'Campus space reservations. Active overlaps blocked by bookings_no_overlapping_active_slots; capacity validated via trg_bookings_validate_capacity.';

CREATE INDEX IF NOT EXISTS idx_bookings_space_date_status
  ON public.bookings (space_id, booking_date, status);

CREATE INDEX IF NOT EXISTS idx_bookings_user_status_created
  ON public.bookings (user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookings_authority_status
  ON public.bookings (approval_authority, status)
  WHERE approval_authority IS NOT NULL;

DROP TRIGGER IF EXISTS trg_bookings_set_updated_at ON public.bookings;
CREATE TRIGGER trg_bookings_set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Trigger Function: validate booking participant_count <= spaces.capacity
-- Uses SECURITY DEFINER with empty search_path so capacity validation works
-- deterministically even under strict RLS on public.spaces, while FOR SHARE
-- prevents concurrent space capacity updates from racing mid-transaction.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_booking_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_capacity integer;
  v_is_active boolean;
BEGIN
  SELECT s.capacity, s.is_active
    INTO v_capacity, v_is_active
    FROM public.spaces AS s
   WHERE s.id = NEW.space_id
   FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot create or update booking: referenced space (%) does not exist.', NEW.space_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NOT v_is_active THEN
    RAISE EXCEPTION 'Cannot book space (%): this space is currently inactive.', NEW.space_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.participant_count IS NULL OR NEW.participant_count < 1 THEN
    RAISE EXCEPTION 'Participant count must be at least 1.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.participant_count > v_capacity THEN
    RAISE EXCEPTION 'Participant count (%) exceeds space maximum capacity (%).', NEW.participant_count, v_capacity
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_booking_capacity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_bookings_validate_capacity ON public.bookings;
CREATE TRIGGER trg_bookings_validate_capacity
  BEFORE INSERT OR UPDATE OF space_id, participant_count ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_booking_capacity();

-- ----------------------------------------------------------------------------
-- 6. approval_history
--    Append-only audit trail of authority approval and rejection decisions.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.approval_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  authority text NOT NULL CHECK (
    authority IN (
      'Faculty Coordinator',
      'HOD',
      'Principal / Registrar',
      'Librarian'
    )
  ),
  decision text NOT NULL CHECK (decision IN ('Approved', 'Rejected')),
  remarks text,
  rejection_reason text,
  decided_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT approval_history_reject_reason_required CHECK (
    decision <> 'Rejected'
    OR (rejection_reason IS NOT NULL AND char_length(trim(rejection_reason)) > 0)
    OR (remarks IS NOT NULL AND char_length(trim(remarks)) > 0)
  )
);

COMMENT ON TABLE public.approval_history IS
  'Audit trail recording every authority decision for a booking while preserving original booking created_at.';

CREATE INDEX IF NOT EXISTS idx_approval_history_booking_decided
  ON public.approval_history (booking_id, decided_at ASC);

CREATE INDEX IF NOT EXISTS idx_approval_history_reviewer
  ON public.approval_history (reviewer_id)
  WHERE reviewer_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 7. booking_attachments
--    Metadata for permission letters and supporting documents stored in Supabase Storage.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  attachment_kind text NOT NULL DEFAULT 'permission_letter' CHECK (
    attachment_kind IN ('permission_letter', 'supporting_document')
  ),
  original_filename text NOT NULL CHECK (char_length(trim(original_filename)) > 0),
  storage_path text NOT NULL UNIQUE CHECK (char_length(trim(storage_path)) > 0),
  file_type text NOT NULL CHECK (
    file_type IN ('application/pdf', 'image/jpeg', 'image/png')
  ),
  file_size bigint NOT NULL CHECK (file_size > 0 AND file_size <= 5242880),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.booking_attachments IS
  'File metadata referencing objects stored in Supabase Storage (actual uploads implemented in a later phase).';

CREATE INDEX IF NOT EXISTS idx_booking_attachments_booking_id
  ON public.booking_attachments (booking_id);

CREATE INDEX IF NOT EXISTS idx_booking_attachments_uploaded_by
  ON public.booking_attachments (uploaded_by);

-- ============================================================================
-- Security Baseline: Deny-by-Default RLS & Client Privilege Restrictions
-- ============================================================================
-- Enable Row Level Security across all 7 application tables.
-- No permissive policies are added here; Phase 05G will define granular
-- role-based policies once authentication and role management are implemented.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.space_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_attachments ENABLE ROW LEVEL SECURITY;

-- Enforce least-privilege SQL grants: revoke client-facing privileges until
-- Phase 05C/05G grants scoped access, while preserving service_role workflows.
REVOKE ALL ON
  public.profiles,
  public.spaces,
  public.facilities,
  public.space_facilities,
  public.bookings,
  public.approval_history,
  public.booking_attachments
FROM PUBLIC, anon, authenticated;

GRANT ALL ON
  public.profiles,
  public.spaces,
  public.facilities,
  public.space_facilities,
  public.bookings,
  public.approval_history,
  public.booking_attachments
TO service_role;

RESET search_path;
