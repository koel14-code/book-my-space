# Database Design — BOOK MY SPACE

> **Document Status:** Planned Schema Specification (Pre-Implementation — no SQL migrations have been generated yet)

---

## 1. Design Principles

- **Database Engine:** PostgreSQL (hosted on Supabase).
- **Primary Keys:** `uuid` (`gen_random_uuid()`).
- **Timestamps:** `timestamptz` in UTC (`created_at`, `updated_at`) across all core entities.
- **Integrity:** Foreign keys, `CHECK` constraints, and PostgreSQL exclusion/transactional checks for non-overlapping reservations.
- **Security:** Row-Level Security (RLS) enabled on every application table.

---

## 2. Entity-Relationship Diagram (Planned)

```mermaid
erDiagram
    DEPARTMENTS ||--o{ PROFILES : contains
    DEPARTMENTS ||--o{ SPACES : owns
    BUILDINGS ||--o{ SPACES : houses
    PROFILES ||--o{ BOOKINGS : requests
    SPACES ||--o{ BOOKINGS : reserved_for
    SPACES ||--o{ SPACE_AMENITIES : has
    AMENITIES ||--o{ SPACE_AMENITIES : mapped_to
    SPACES ||--o{ MAINTENANCE_BLOCKS : scheduled_for
    BOOKINGS ||--o{ BOOKING_APPROVALS : reviewed_via
    PROFILES ||--o{ BOOKING_APPROVALS : acts_as_reviewer
    BOOKINGS ||--o{ BOOKING_DOCUMENTS : attaches
    BOOKINGS ||--o| CHECK_INS : verified_by

    PROFILES {
        uuid id PK
        text full_name
        text email
        text role
        uuid department_id FK
        text institutional_id
        timestamptz created_at
    }

    BUILDINGS {
        uuid id PK
        text name
        text code
        double latitude
        double longitude
        integer total_floors
    }

    SPACES {
        uuid id PK
        uuid building_id FK
        uuid department_id FK
        text name
        text room_code
        text category
        integer floor
        integer capacity
        text approval_tier
        boolean requires_permission_letter
        boolean is_active
    }

    BOOKINGS {
        uuid id PK
        uuid space_id FK
        uuid requester_id FK
        text activity_type
        text title
        text purpose
        integer expected_attendees
        timestamptz start_time
        timestamptz end_time
        text status
        text qr_token
        timestamptz created_at
    }

    BOOKING_APPROVALS {
        uuid id PK
        uuid booking_id FK
        uuid reviewer_id FK
        text required_role
        integer step_order
        text decision
        text remarks
        timestamptz decided_at
    }
```

---

## 3. Planned Core Tables

### 3.1 `departments`
Stores academic and administrative departments for scoping spaces, users, and HOD approvals.
- `id` (`uuid`, PK)
- `name` (`text`, unique, not null) — e.g., *Computer Science*, *Electronics*, *Student Affairs*
- `code` (`text`, unique, not null) — e.g., `CSE`, `ECE`
- `created_at` (`timestamptz`)

### 3.2 `profiles`
Extends Supabase `auth.users` (`id` references `auth.users(id)` on delete cascade).
- `id` (`uuid`, PK, FK -> `auth.users.id`)
- `full_name` (`text`, not null)
- `email` (`text`, unique, not null)
- `role` (`text`, not null, check in `('student', 'faculty', 'hod', 'principal', 'admin')`)
- `department_id` (`uuid`, FK -> `departments.id`, nullable for campus-wide roles)
- `institutional_id` (`text`, unique, nullable) — Student roll number or employee ID
- `phone` (`text`, nullable)
- `created_at`, `updated_at` (`timestamptz`)

### 3.3 `buildings`
Represents physical campus buildings plotted on the Leaflet map.
- `id` (`uuid`, PK)
- `name` (`text`, not null)
- `code` (`text`, unique, not null)
- `description` (`text`, nullable)
- `latitude` (`double precision`, not null)
- `longitude` (`double precision`, not null)
- `total_floors` (`integer`, not null, default `1`)
- `created_at` (`timestamptz`)

### 3.4 `spaces`
Catalog of all reservable rooms, labs, halls, and activity spaces.
- `id` (`uuid`, PK)
- `building_id` (`uuid`, FK -> `buildings.id`, not null)
- `department_id` (`uuid`, FK -> `departments.id`, nullable for shared campus spaces)
- `name` (`text`, not null) — e.g., *Seminar Hall B*, *AI Innovation Lab*
- `room_code` (`text`, not null) — e.g., `AB2-304`
- `category` (`text`, not null, check in `('academic', 'study', 'events', 'activities', 'technical', 'projects')`)
- `floor` (`integer`, not null)
- `capacity` (`integer`, not null, check `capacity > 0`)
- `description` (`text`, nullable)
- `image_url` (`text`, nullable)
- `approval_tier` (`text`, not null, check in `('auto', 'faculty', 'hod', 'principal', 'hod_then_principal', 'admin')`)
- `requires_permission_letter` (`boolean`, not null, default `false`)
- `is_active` (`boolean`, not null, default `true`)
- `created_at`, `updated_at` (`timestamptz`)

### 3.5 `amenities` & `space_amenities`
Normalized list of space facilities (e.g., *Projector*, *Sound System*, *Air Conditioning*, *High-Speed Wi-Fi*, *Workstations*, *Whiteboard*).
- `amenities`: `id` (`uuid`, PK), `name` (`text`, unique), `icon_key` (`text`)
- `space_amenities`: `space_id` (`uuid`, FK), `amenity_id` (`uuid`, FK), composite PK `(space_id, amenity_id)`

### 3.6 `bookings`
Core reservation records submitted by campus users.
- `id` (`uuid`, PK)
- `space_id` (`uuid`, FK -> `spaces.id`, not null)
- `requester_id` (`uuid`, FK -> `profiles.id`, not null)
- `activity_type` (`text`, not null) — e.g., *Workshop*, *Group Study*, *Club Rehearsal*, *Guest Lecture*
- `title` (`text`, not null)
- `purpose` (`text`, not null)
- `expected_attendees` (`integer`, not null, check `expected_attendees > 0`)
- `start_time` (`timestamptz`, not null)
- `end_time` (`timestamptz`, not null, check `end_time > start_time`)
- `status` (`text`, not null, check in `('pending', 'under_review', 'approved', 'rejected', 'cancelled', 'completed', 'no_show')`)
- `qr_token` (`text`, unique, nullable — populated when `status = 'approved'`)
- `created_at`, `updated_at` (`timestamptz`)

### 3.7 `booking_approvals`
Tracks multi-step authority approvals and audit history for each booking.
- `id` (`uuid`, PK)
- `booking_id` (`uuid`, FK -> `bookings.id`, on delete cascade)
- `step_order` (`integer`, not null, default `1`)
- `required_role` (`text`, not null)
- `reviewer_id` (`uuid`, FK -> `profiles.id`, nullable until reviewed)
- `decision` (`text`, not null, check in `('pending', 'approved', 'rejected')`, default `'pending'`)
- `remarks` (`text`, nullable)
- `decided_at` (`timestamptz`, nullable)

### 3.8 `booking_documents`
Metadata for permission letters and event briefs uploaded to Supabase Storage.
- `id` (`uuid`, PK)
- `booking_id` (`uuid`, FK -> `bookings.id`, on delete cascade)
- `uploaded_by` (`uuid`, FK -> `profiles.id`)
- `storage_path` (`text`, not null)
- `file_name` (`text`, not null)
- `mime_type` (`text`, not null)
- `created_at` (`timestamptz`)

### 3.9 `maintenance_blocks`
Allows administrators or HODs to block spaces for repairs, exams, or institutional holds.
- `id` (`uuid`, PK)
- `space_id` (`uuid`, FK -> `spaces.id`, on delete cascade)
- `created_by` (`uuid`, FK -> `profiles.id`)
- `reason` (`text`, not null)
- `start_time` (`timestamptz`, not null)
- `end_time` (`timestamptz`, not null, check `end_time > start_time`)

### 3.10 `check_ins`
Records QR verification when a booking is used on-site.
- `id` (`uuid`, PK)
- `booking_id` (`uuid`, FK -> `bookings.id`, unique, on delete cascade)
- `verified_by` (`uuid`, FK -> `profiles.id`, nullable)
- `checked_in_at` (`timestamptz`, not null, default `now()`)
- `method` (`text`, not null, default `'qr_scan'`)

---

## 4. Conflict Prevention & Indexing Strategy

1. **Overlap Exclusion Constraint (Planned via `btree_gist`):**
   - Enforce at the database level that two `approved` rows in `bookings` for the same `space_id` cannot have overlapping `[start_time, end_time)` ranges:
     ```sql
     -- Planned conceptual constraint (to be placed in supabase/migrations/)
     EXCLUDE USING gist (
       space_id WITH =,
       tstzrange(start_time, end_time, '[)') WITH &&
     ) WHERE (status = 'approved');
     ```
2. **Recommended Indexes:**
   - `bookings (space_id, start_time, end_time)` for fast calendar and availability lookups.
   - `bookings (requester_id, status)` for *My Bookings* views.
   - `booking_approvals (required_role, decision)` for reviewer queues.
   - `spaces (category, capacity, is_active)` for discovery filters and smart recommendations.

---

## 5. Planned Row-Level Security (RLS) Summary

| Table | Read Access | Write / Mutate Access |
|---|---|---|
| `buildings`, `spaces`, `amenities` | All authenticated users | `admin` only (plus `hod` for departmental space metadata if enabled) |
| `profiles` | Self + `admin` / approvers (limited fields) | Self (profile fields, excluding `role`), `admin` (role management) |
| `bookings` | Requester, assigned approvers, `admin` | Authenticated users create own; requester may cancel own; state transitions via validated RPC/approver policy |
| `booking_approvals` | Requester + reviewers in chain + `admin` | Assigned role reviewers & `admin` |
| `booking_documents` | Requester + assigned reviewers + `admin` | Requester on pending bookings |
| `check_ins` | Requester + `admin` / check-in staff | Authorized scanner / `admin` via verified QR RPC |
