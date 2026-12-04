# Database Design — BOOK MY SPACE

> **Document Status:** Deployed through Phase 06E Stage 1 (`20261205120000_availability_calendar_maintenance.sql`). Note: Phase 06E Stage 3 Admin Maintenance UI is paused, no-show detection is future work, and QR check-in is excluded from project scope.

---

## 1. Design Principles & Deployed Scope

- **Database Engine:** PostgreSQL (hosted on Supabase).
- **Primary Keys:** `uuid` (`gen_random_uuid()`, with `profiles.id` linked 1:1 to `auth.users.id`).
- **Timestamps & Campus Time:** `timestamptz` in UTC (`created_at`, `updated_at`) across audit columns, with campus booking/maintenance schedules anchored to `Asia/Kolkata` (`IST`) wall-clock intervals (`slot_range`, `window_range`).
- **Deployed Migrations (11 sequential files in `backend/supabase/migrations/`):**
  - `20261204151500`–`20261204200000`: Core tables, auth trigger, spaces/facilities RLS, `create_booking`, `cancel_booking`, `review_booking`, `get_space_availability`.
  - `20261204210000`–`20261204240000`: Private `booking_attachments`, central Admin approval workflow, persistent `notifications` & read-marking RPCs, and Admin dashboard/space management RPCs.
  - `20261205120000_availability_calendar_maintenance.sql`: Adds `public.space_maintenance_windows`, privacy-safe multi-day/batch schedule RPCs (`get_space_schedule_range`, `get_spaces_availability_for_window`), transactional maintenance RPCs, and maintenance-aware row locking inside `create_booking` and `review_booking`.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o{ BOOKINGS : creates
    SPACES ||--o{ BOOKINGS : hosts
    SPACES ||--o{ SPACE_FACILITIES : has
    FACILITIES ||--o{ SPACE_FACILITIES : mapped_to
    BOOKINGS ||--o{ APPROVAL_HISTORY : logs
    PROFILES ||--o{ APPROVAL_HISTORY : reviews
    BOOKINGS ||--o{ BOOKING_ATTACHMENTS : attaches
    PROFILES ||--o{ BOOKING_ATTACHMENTS : uploads

    PROFILES {
        uuid id PK
        text full_name
        text email
        text department
        text institutional_id
        text role
        timestamptz created_at
        timestamptz updated_at
    }

    SPACES {
        uuid id PK
        text slug
        text name
        text code
        text category
        text broad_category
        text building
        text floor
        integer capacity
        text description
        text availability_status
        text[] permitted_activities
        text booking_type
        boolean requires_permission_letter
        text responsible_authority
        text image_url
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    FACILITIES {
        uuid id PK
        text name
        text icon_key
        timestamptz created_at
    }

    SPACE_FACILITIES {
        uuid space_id PK, FK
        uuid facility_id PK, FK
        timestamptz created_at
    }

    BOOKINGS {
        uuid id PK
        text reference_code
        uuid space_id FK
        uuid user_id FK
        date booking_date
        time start_time
        time end_time
        tsrange slot_range
        integer participant_count
        text purpose
        text custom_purpose
        text additional_notes
        text status
        text approval_authority
        uuid reviewed_by FK
        text reviewed_by_authority
        timestamptz reviewed_at
        text rejection_reason
        timestamptz cancelled_at
        uuid cancelled_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    APPROVAL_HISTORY {
        uuid id PK
        uuid booking_id FK
        uuid reviewer_id FK
        text authority
        text decision
        text remarks
        text rejection_reason
        timestamptz decided_at
        timestamptz created_at
    }

    BOOKING_ATTACHMENTS {
        uuid id PK
        uuid booking_id FK
        uuid uploaded_by FK
        text attachment_kind
        text original_filename
        text storage_path
        text file_type
        bigint file_size
        timestamptz uploaded_at
    }
```

---

## 3. Core Tables

### 3.1 `public.profiles`
Extends Supabase `auth.users` (`id` references `auth.users(id) ON DELETE CASCADE`) with institutional identity and authorization role.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `uuid` | PK, FK → `auth.users(id)` | Supabase Auth user ID |
| `full_name` | `text` | NOT NULL, non-empty | User display name |
| `email` | `text` | NOT NULL, UNIQUE, non-empty | Institutional email |
| `department` | `text` | Nullable | Academic/administrative department |
| `institutional_id` | `text` | UNIQUE, nullable | Roll number or employee ID |
| `role` | `text` | NOT NULL, DEFAULT `'Student'`, CHECK | `Student`, `Faculty`, `HOD`, `Principal / Registrar`, `Librarian`, `Faculty Coordinator`, `Admin` |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Record creation time |
| `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Auto-updated on modification |

### 3.2 `public.spaces`
Catalog of reservable campus spaces along with policy metadata matching `CampusSpace` and `BookingPolicy`.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` | Internal space identifier |
| `slug` | `text` | UNIQUE, nullable | Optional stable slug (e.g., `space-lh-201`) |
| `name` | `text` | NOT NULL, non-empty | Space name |
| `code` | `text` | NOT NULL, UNIQUE, non-empty | Room/hall code (e.g., `AB1-201`) |
| `category` | `text` | NOT NULL, CHECK | `Classrooms`, `Laboratories`, `Library & Reading Rooms`, `Seminar Rooms`, `Auditorium`, `Activity Rooms`, `Project & Innovation Spaces` |
| `broad_category` | `text` | NOT NULL, CHECK | `Academic`, `Study`, `Events`, `Activities`, `Technical`, `Projects` |
| `building` | `text` | NOT NULL, non-empty | Building name |
| `floor` | `text` | NOT NULL, non-empty | Floor label |
| `capacity` | `integer` | NOT NULL, `> 0` | Maximum seating capacity |
| `description` | `text` | NOT NULL, DEFAULT `''` | Detailed overview |
| `availability_status` | `text` | NOT NULL, CHECK | `Available`, `Occupied`, `Under Maintenance` |
| `permitted_activities` | `text[]` | NOT NULL, DEFAULT `'{}'` | Allowed activity labels |
| `booking_type` | `text` | NOT NULL, CHECK | `Direct` or `Approval Required` |
| `requires_permission_letter` | `boolean` | NOT NULL, DEFAULT `false` | Whether attachment is mandatory |
| `responsible_authority` | `text` | Nullable, CHECK | `Faculty Coordinator`, `HOD`, `Principal / Registrar`, `Librarian` |
| `image_url` | `text` | Nullable | Optional space image URL |
| `is_active` | `boolean` | NOT NULL, DEFAULT `true` | Soft-enable flag |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Audit timestamps |

### 3.3 `public.facilities` & `public.space_facilities`
Normalized facility catalog mapped many-to-many to spaces.
- `facilities`: `id` (`uuid` PK), `name` (`text` UNIQUE NOT NULL — e.g., `Air Conditioning`, `Projector`, `Wi-Fi`, `Whiteboard`, `Computers`, `Audio System`), `icon_key` (`text`), `created_at` (`timestamptz`).
- `space_facilities`: composite PK `(space_id, facility_id)` with `ON DELETE CASCADE` to both `spaces` and `facilities`.

### 3.4 `public.bookings`
Reservation records preserving direct vs approval-required lifecycles, overnight range support, and review/cancellation metadata.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` | Internal booking UUID |
| `reference_code` | `text` | NOT NULL, UNIQUE, non-empty | Human-readable code (e.g., `BMS-20261204-A7K2`) |
| `space_id` | `uuid` | NOT NULL, FK → `spaces(id)` ON DELETE RESTRICT | Reserved space |
| `user_id` | `uuid` | NOT NULL, FK → `profiles(id)` ON DELETE RESTRICT | Requesting user |
| `booking_date` | `date` | NOT NULL | Scheduled start date |
| `start_time` | `time` | NOT NULL | Start time |
| `end_time` | `time` | NOT NULL | End time |
| `slot_range` | `tsrange` | GENERATED ALWAYS STORED | Normalized `[start, end)` range with overnight rollover |
| `participant_count` | `integer` | NOT NULL, `>= 1` | Expected attendees |
| `purpose` | `text` | NOT NULL, non-empty | Selected booking purpose |
| `custom_purpose` | `text` | Nullable | Required when `purpose = 'Other'` |
| `additional_notes` | `text` | Nullable | Optional booking notes |
| `status` | `text` | NOT NULL, CHECK | `Confirmed`, `Pending Approval`, `Rejected`, `Cancelled` |
| `approval_authority` | `text` | Nullable, CHECK | Assigned authority role |
| `reviewed_by` | `uuid` | FK → `profiles(id)` ON DELETE SET NULL | Reviewer profile ID |
| `reviewed_by_authority` | `text` | Nullable, CHECK | Authority role that acted |
| `reviewed_at` | `timestamptz` | Nullable | Decision timestamp |
| `rejection_reason` | `text` | Nullable | Mandatory when `status = 'Rejected'` |
| `cancelled_at` | `timestamptz` | Nullable | Cancellation timestamp |
| `cancelled_by` | `uuid` | FK → `profiles(id)` ON DELETE SET NULL | Cancelling user |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Audit timestamps |

### 3.5 `public.approval_history`
Append-only audit trail recording every authority decision (`Approved` / `Rejected`), authority role, reviewer ID, remarks/rejection reason, and `decided_at` timestamp while leaving `bookings.created_at` intact.

### 3.6 `public.booking_attachments`
Metadata for permission letters and supporting files stored in Supabase Storage (`original_filename`, `storage_path` UNIQUE, `file_type` restricted to `application/pdf`, `image/jpeg`, `image/png`, `file_size` `1..5242880` bytes, `uploaded_by`, `uploaded_at`). Actual Storage bucket uploads will be implemented in a later phase.

---

## 4. Relationships & Integrity Constraints

- **1:1 Auth Link:** `profiles.id` → `auth.users.id` (`ON DELETE CASCADE`).
- **1:N Bookings:** `profiles` → `bookings` (`user_id`), `spaces` → `bookings` (`space_id`).
- **M:N Facilities:** `spaces` ↔ `facilities` via `space_facilities`.
- **1:N Approval Audit:** `bookings` → `approval_history` (`ON DELETE CASCADE`), `profiles` → `approval_history` (`reviewer_id`).
- **1:N Attachments:** `bookings` → `booking_attachments` (`ON DELETE CASCADE`), `profiles` → `booking_attachments` (`uploaded_by`).
- **Cross-Table Capacity Check (`trg_bookings_validate_capacity`):** PostgreSQL `CHECK` constraints cannot query `spaces.capacity`. Therefore, `public.validate_booking_capacity()` runs as a `BEFORE INSERT OR UPDATE OF space_id, participant_count` trigger on `public.bookings`. It locks the referenced `spaces` row with `FOR SHARE` (preventing concurrent capacity updates from racing), rejects missing (`foreign_key_violation`) or inactive (`is_active = false`, `check_violation`) spaces, and enforces `1 <= participant_count <= spaces.capacity`. Because `validate_booking_capacity()` uses `SECURITY DEFINER` with `SET search_path = ''` and fully qualified `public.spaces`, it works reliably under strict RLS while `REVOKE ALL ... FROM PUBLIC, anon, authenticated` prevents direct API execution.
- **Same-Day vs Overnight Time Rules:** The migration requires `start_time <> end_time` (preventing zero-duration bookings) and rolls `end_time < start_time` forward by 1 day inside `slot_range`. Frontend form validation (`validateBookingForm`) continues enforcing `endTime > startTime` for same-day bookings unless overnight booking UI is explicitly enabled later.

---

## 5. Booking Conflict Prevention Strategy

To eliminate multi-user race conditions that client-side `localStorage` checks cannot prevent alone, `bookings` defines a stored generated half-open range `slot_range`:

```sql
slot_range tsrange GENERATED ALWAYS AS (
  tsrange(
    booking_date + start_time,
    (booking_date + CASE WHEN end_time < start_time THEN 1 ELSE 0 END) + end_time,
    '[)'
  )
) STORED
```

Paired with `btree_gist` and a partial GiST exclusion constraint:

```sql
CONSTRAINT bookings_no_overlapping_active_slots EXCLUDE USING gist (
  space_id WITH =,
  slot_range WITH &&
) WHERE (status IN ('Confirmed', 'Pending Approval'))
```

How this guarantees Phase 04D rules at the database level:
1. **Active Blocking:** Both `Confirmed` and `Pending Approval` rows participate in the GiST index and block overlapping inserts/updates.
2. **Immediate Release:** `Cancelled` and `Rejected` rows do not match the `WHERE` predicate, so their slots are immediately free for new bookings.
3. **Adjacent Slots Allowed:** Half-open bounds `'[)'` ensure `10:00–11:00` and `11:00–12:00` do not overlap (`&&` evaluates to `false`).
4. **Space Isolation:** `space_id WITH =` ensures reservations in different spaces never conflict.
5. **Overnight Support:** Because `slot_range` uses immutable `date + time` arithmetic into `tsrange`, cross-midnight bookings overlap accurately across date boundaries.

---

## 6. Index Strategy

| Table | Index | Purpose |
|---|---|---|
| `profiles` | `idx_profiles_role`, `idx_profiles_department` | Authority role & department lookups |
| `spaces` | `idx_spaces_category_capacity_status` (partial `is_active = true`) | Discovery search & alternative-space matching |
| `spaces` | `idx_spaces_broad_category`, `idx_spaces_building`, `idx_spaces_responsible_authority` | Category, building, and authority policy filtering |
| `space_facilities` | `idx_space_facilities_facility_id` | Reverse lookup of spaces by facility |
| `bookings` | `bookings_no_overlapping_active_slots` (GiST) | Atomic overlap exclusion + date-range schedule lookups |
| `bookings` | `idx_bookings_space_date_status` | Daily availability timeline queries |
| `bookings` | `idx_bookings_user_status_created` | *My Bookings* dashboard & status filtering |
| `bookings` | `idx_bookings_authority_status` | *Booking Approvals* authority queue |
| `approval_history` | `idx_approval_history_booking_decided`, `idx_approval_history_reviewer` | Booking audit timeline & reviewer history |
| `booking_attachments` | `idx_booking_attachments_booking_id`, `idx_booking_attachments_uploaded_by` | Attachment retrieval per booking |

---

## 7. Security Model, Notifications & Maintenance Tables

### 7.1 Hardened `SECURITY DEFINER` RPC Architecture
Row Level Security (`ENABLE ROW LEVEL SECURITY`) is enforced across all application tables (`profiles`, `spaces`, `facilities`, `space_facilities`, `bookings`, `approval_history`, `booking_attachments`, `notifications`, `space_maintenance_windows`).
- **Bookings & Approvals:** Direct client writes are revoked; mutations execute strictly via `create_booking`, `cancel_booking`, and `review_booking` (`SET search_path = ''`) locking `public.spaces` `FOR SHARE`.
- **Notifications (`20261204230000`):** Owner-scoped `SELECT` RLS paired with `mark_notification_read` and `mark_all_notifications_read` RPCs.
- **Maintenance Windows (`20261205120000`):** `public.space_maintenance_windows` enforces `end_at > start_at` and GiST overlap exclusion (`space_maintenance_windows_no_overlapping_active`), with Admin-only `SELECT` RLS and zero direct client writes. Non-Admin users inspect active maintenance intervals strictly through `get_space_schedule_range` (with `window_id` masked to `NULL`) and `get_spaces_availability_for_window`.

---

## 8. Deployment Order

Apply all SQL files in `backend/supabase/migrations/` in ascending timestamp order, followed by `backend/supabase/seed/001_spaces_and_facilities.sql` and Storage RLS policies from [STORAGE_POLICIES_SETUP.md](../backend/supabase/STORAGE_POLICIES_SETUP.md). Verification scripts in `backend/supabase/tests/` and [DEPLOYMENT_GUIDE.md](../backend/supabase/DEPLOYMENT_GUIDE.md) confirm schema, privileges, and function integrity.
