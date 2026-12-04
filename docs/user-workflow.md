# User Workflow — BOOK MY SPACE

> **Document Status:** Planned End-to-End User Journeys (Pre-Implementation)

---

## 1. End-to-End Reservation Lifecycle

The primary workflow connects space discovery, conflict checking, permission routing, and QR check-in into a single continuous flow.

```mermaid
flowchart TD
    A["1. Sign In (Supabase Auth)"] --> B["2. Enter Activity, Date/Time & Requirements"]
    B --> C["3. Search & Filter Campus Spaces"]
    C --> D{"Space Available?"}
    D -- Yes --> E["4a. Inspect Space Details & Floor Map"]
    D -- No --> F["4b. View Smart Alternative Recommendations"]
    F --> E
    E --> G["5. Submit Booking Request (+ Upload Permission Letter if required)"]
    G --> H{"Approval Required?"}
    H -- Auto-Approved --> I["7. Booking Confirmed & QR Code Generated"]
    H -- Authority Review --> J["6. Routed to Faculty / HOD / Principal / Admin"]
    J --> K{"Approved?"}
    K -- Approved --> I
    K -- Rejected --> L["Notify Requester with Reviewer Remarks"]
    I --> M["8. Navigate via Campus Map & Complete QR Check-In"]
```

---

## 2. Booking State Machine

```mermaid
stateDiagram-v2
    [*] --> pending : Request submitted
    pending --> under_review : Assigned to reviewer(s)
    pending --> approved : Auto-approval policy
    pending --> cancelled : Cancelled by requester
    under_review --> approved : Final approver approves
    under_review --> rejected : Approver rejects with remarks
    under_review --> cancelled : Cancelled by requester
    approved --> completed : QR check-in verified
    approved --> no_show : Check-in window expires without scan
    approved --> cancelled : Cancelled before start time
```

---

## 3. Role-Specific Workflows

### 3.1 Student Workflow (Discovery to Check-In)
1. **Login:** Student signs in with institutional credentials.
2. **Search & Filter:** Selects desired activity (e.g., *Club Workshop*, *Group Study*, *Project Demo*), date, time slot, expected headcount, and required amenities (projector, audio, lab PCs).
3. **Explore Results & Map:** Browses matching spaces, views availability calendars, and checks building/floor location on the Leaflet campus map.
4. **Handle Unavailability:** If the first-choice room is occupied or under maintenance, reviews recommended alternatives with comparable capacity and amenities.
5. **Submit Request:** Fills in activity title/purpose and uploads a signed permission letter (PDF/image) if required by the space's policy.
6. **Track Status:** Monitors approval progress in **My Bookings** (`pending` → `under_review` → `approved` / `rejected`).
7. **On-Site Check-In:** Presents the generated QR code pass at the venue (or scans/verifies at check-in) to mark the session active.

### 3.2 Faculty Workflow
1. **Login:** Authenticated with `faculty` role privileges.
2. **Reserve Academic Spaces:** Books classrooms, lecture halls, or seminar rooms for extra lectures, assessments, or mentoring sessions (eligible for streamlined/auto-approval on designated academic spaces).
3. **Endorse Student Activities:** Reviews student booking requests that require faculty sponsorship before escalating to an HOD or Principal.

### 3.3 HOD (Head of Department) Workflow
1. **Departmental Queue:** Views incoming booking requests targeting spaces owned by their department (e.g., department labs, seminar rooms, project rooms).
2. **Review Context:** Inspects requester details, purpose, expected attendees, time slot, and attached permission letter.
3. **Decision:** Approves (advancing to confirmed or to Principal if multi-tier) or rejects with mandatory remarks.
4. **Department Holds:** Coordinates with administrators or places maintenance/exam blocks on departmental rooms when needed.

### 3.4 Principal / Registrar Workflow
1. **Escalated Venue Queue:** Reviews requests for high-impact or institution-wide venues (e.g., Main Auditorium, Conference Hall, inter-college event spaces) after preliminary departmental/faculty endorsement.
2. **Final Authorization:** Issues final approval (triggering QR generation) or rejection with feedback.

### 3.5 Administrator Workflow
1. **Space & Building Setup:** Adds/updates campus buildings (including Leaflet coordinates), spaces, capacities, amenities, and approval tiers.
2. **Maintenance & Overrides:** Schedules maintenance blocks to prevent bookings during repairs or campus holidays, and resolves exceptional scheduling conflicts.
3. **User & Role Management:** Assigns and audits institutional roles (`student`, `faculty`, `hod`, `principal`, `admin`).
4. **Analytics & Compliance:** Monitors utilization metrics, peak demand hours, department usage distribution, and no-show rates via Recharts dashboards.

---

## 4. Permission & Approval Routing Matrix (Planned)

| Space Type Example | Typical Policy | Permission Letter | Approver Chain |
|---|---|---|---|
| Library Discussion Room | Self-service / Student | Optional | `auto` (with daily quota) |
| Department Classroom | Academic / Club | Optional or Faculty note | `faculty` or `hod` |
| Computer / Electronics Lab | Technical | Required for non-class use | `hod` |
| Innovation / Project Room | Project Teams | Mentor endorsement | `faculty` → `hod` |
| Auditorium / Conference Hall | Major Events | Mandatory signed letter | `hod` → `principal` |
