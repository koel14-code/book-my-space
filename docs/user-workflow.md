# User Workflow — BOOK MY SPACE

> **Document Status:** Updated for Implemented Workflows (Phase 06E Stage 2 Live; Stage 3 Admin Maintenance UI Paused)

---

## 1. End-to-End Reservation Lifecycle

```mermaid
flowchart TD
    A["1. Sign In / Register (Supabase Auth)"] --> B["2. Discover Spaces (/spaces or /map) with Optional IST Slot Filter"]
    B --> C["3. Inspect Weekly Monday–Sunday IST Calendar (/spaces/:id)"]
    C --> D{"Desired Slot Open?"}
    D -- Yes --> E["4a. Click Open Slot or Request Booking"]
    D -- No --> F["4b. Inspect Live Verified Alternative Spaces"]
    F --> E
    E --> G["5. Submit Booking (+ Permission Letter if Required)"]
    G --> H{"Space Booking Policy?"}
    H -- Direct --> I["6a. Auto-Confirmed (create_booking RPC)"]
    H -- Approval Required --> J["6b. Pending Approval -> Authority / Admin Queue (/approvals)"]
    J --> K{"review_booking RPC"}
    K -- Approved --> I
    K -- Rejected --> L["Notify Requester with Rejection Reason"]
    I --> M["7. Track in My Bookings, Cancel if Needed, or Book Again"]
```

---

## 2. Booking State Machine

```mermaid
stateDiagram-v2
    [*] --> Confirmed : Direct booking policy
    [*] --> PendingApproval : Approval Required policy
    PendingApproval --> Confirmed : Authority / Admin approves (when slot & maintenance clear)
    PendingApproval --> Rejected : Authority / Admin rejects with mandatory reason
    PendingApproval --> Cancelled : Requester cancels before start time
    Confirmed --> Cancelled : Requester cancels before start time
```

---

## 3. Role-Specific Journeys

### 3.1 Student & Faculty Journey
1. **Sign In (`/login`, `/signup`):** Authenticate with Supabase Auth (self-registration creates a `'Student'` profile).
2. **Search & Live Filter (`/`, `/spaces`, `/map`):** Search by room/building, filter by category/capacity/facilities, or specify an IST date + start/end window (`get_spaces_availability_for_window`) to hide occupied and maintenance-blocked rooms.
3. **Inspect Schedule (`/spaces/:id`):** Navigate Monday–Sunday weeks (`get_space_schedule_range`), see Confirmed, Pending Approval, and Scheduled Maintenance reasons, or check alternative rooms for a custom slot.
4. **Submit Reservation (`/spaces/:id/book`):** Enter date, start/end times (supports overnight slots crossing midnight), participant count, purpose, optional notes, and upload a validated PDF/JPG/PNG permission letter when required.
5. **Track & Manage (`/bookings`, `/bookings/:id`, Notification Bell):** Monitor status updates, open signed permission letters, cancel eligible upcoming reservations (`cancel_booking`), or reuse closed/past bookings via **Book Again**.

### 3.2 Authority & Administrator Review (`/approvals`)
1. **Scoped Queue:** Authorities (`HOD`, `Principal / Registrar`, `Librarian`, `Faculty Coordinator`) review pending bookings routed to their authority; Central `Admin` can filter and review across all signatory categories.
2. **Permission Letter Inspection:** Opens attached permission letters using short-lived signed URLs (`createSignedUrl`).
3. **Decision (`review_booking`):** Approves (rechecking slot & maintenance conflicts atomically) or rejects with mandatory rejection reason, generating requester notifications.

### 3.3 Central Administrator Console (`/admin`, `/admin/spaces`)
1. **Analytics (`/admin`):** Reviews aggregate inventory counts, SVG status/outcome charts, and per-space confirmed hours via `admin_get_dashboard_summary` without exposing student PII.
2. **Space Management (`/admin/spaces`):** Creates/edits spaces, adds reusable facilities, manages `availability_status` and approval rules, and safely soft-deactivates spaces (`is_active = false`).
3. **Maintenance UI Status:** Dedicated Admin Maintenance Management UI (Phase 06E Stage 3) is paused for a subsequent phase; existing maintenance blocks from the database are already respected by availability RPCs and displayed on student calendars.
