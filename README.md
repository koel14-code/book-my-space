# BOOK MY SPACE

### Find It. Book It. Use It.

**Smart Campus Space Discovery & Reservation System**

> [!NOTE]
> **Project Status:** Live full-stack campus platform connected to **Supabase** (`Asia/Kolkata` / IST scheduling). **Phase 06E Stage 1** (database maintenance & multi-day schedule RPCs) is deployed, **Phase 06E Stage 2** (weekly availability calendar, live slot discovery, live alternatives & overnight support) is implemented and browser-verified, **Phase 06E Stage 3** (Admin Maintenance Management UI) is paused/not implemented yet, no-show detection is planned for a future phase, and QR check-in is explicitly excluded from project scope.

---

## 📖 Introduction

**BOOK MY SPACE** is a centralized campus space discovery and reservation platform built to simplify how students, faculty members, institutional authorities, and campus administrators find, reserve, approve, and oversee shared campus infrastructure.

From lecture halls and computer laboratories to auditoriums, library study zones, and club activity rooms, BOOK MY SPACE replaces manual registers and scattered emails with live `Asia/Kolkata` (`IST`) availability schedules, PostgreSQL-enforced double-booking protection, private permission-letter storage, and an interactive satellite campus map.

---

## ✨ Feature Overview

### 🔍 Smart Space Discovery & Live Slot Filtering
- Search spaces by name, space code, or building, and filter by category, availability status, minimum capacity, and required facilities.
- Filter live availability across all active campus spaces for a chosen date, start time, duration preset (or custom end time), and overnight window via `get_spaces_availability_for_window`, automatically excluding spaces blocked by existing bookings or scheduled maintenance.
- Past-slot detection prevents selecting windows that have already elapsed in `Asia/Kolkata` time.

### 📅 Weekly Availability Calendar & Multi-Day View
- Interactive **Monday–Sunday (`Asia/Kolkata`)** hourly matrix and day breakdown on every Space Details page via the bounded `get_space_schedule_range` RPC (max 32 days per request).
- Distinct status indicators for **Available**, **Confirmed**, **Pending Approval**, **Scheduled Maintenance** (preserving maintenance reasons while masking internal window IDs for non-Admin users), and **Past** hours, with Today highlighted.
- Click any open future slot to prefill the reservation form.

### 📝 Conflict-Free Booking & Overnight Support
- Supports **Direct** (auto-confirmed) spaces and **Approval Required** spaces with single-day and overnight (crossing midnight) time windows.
- Enforces atomic overlap prevention in PostgreSQL (`tsrange` half-open intervals + GiST exclusion constraint + row locks on `public.spaces`), preventing overlapping `Confirmed`, `Pending Approval`, or maintenance intervals.
- **Book Again** prefill from closed/past reservations sanitizes sensitive metadata and resets dates safely.

### 🎯 Live Alternative Space Recommendations
- Evaluates candidate alternatives against essential capacity and facility requirements, verifies open availability against live bookings/maintenance for the exact window, and explains partial matches transparently.

### 🔐 Role-Based Approvals & Permission Letters
- Supports `Student`, `Faculty`, `HOD`, `Principal / Registrar`, `Librarian`, `Faculty Coordinator`, and Central `Admin` roles.
- Mandatory PDF/JPG/PNG permission-letter validation (extension, magic-byte inspection, 5 MB limit) uploaded to a private `permission-letters` Supabase Storage bucket and viewed strictly via short-lived signed URLs.
- Central Administrator review queue (`/approvals`) with signatory category filtering, approval remarks, and mandatory rejection reasons.

### 🔔 In-App Notifications & Profile Management
- Real-time-compatible owner notification bell backed by persistent database notifications (`mark_notification_read` / `mark_all_notifications_read` RPCs).
- Self-service `/profile` page allowing updates to display name, department, and institutional ID while keeping email and role protected by column-level/RLS controls.

### 🗺️ Interactive Campus Map
- Lazy-loaded **Leaflet + React Leaflet** satellite map (`Esri World Imagery` with attribution) centered on RCCIIT verified campus coordinates.
- Groups spaces by building and floor with availability status indicators and Admin inactive-space toggle visibility.

### 📊 Admin Dashboard & Space Inventory Management
- Central Administrator console (`/admin`) backed by `admin_get_dashboard_summary` (aggregate metrics only; zero student PII), featuring KPI cards, SVG inventory & booking outcome charts, and per-space utilization bars.
- Space Inventory directory (`/admin/spaces`) supporting space creation, editing, reusable facility catalog creation, soft activation/deactivation (never physical deletion), and `CAPACITY_REDUCTION_CONFLICT` protection.

---

## 👥 User Workflows

### Student & Faculty Workflow
1. **Sign In / Register (`/login`, `/signup`)** — Self-signup provisions a `'Student'` profile cleanly via database trigger (`handle_new_user`).
2. **Discover (`/`, `/spaces`, `/map`)** — Browse broad categories, filter by capacity/facilities/live IST slot window, or explore buildings on the campus map.
3. **Inspect Schedule (`/spaces/:id`)** — Check the Monday–Sunday availability calendar, inspect maintenance reasons or occupied slots, or verify live alternatives.
4. **Reserve (`/spaces/:id/book`)** — Pick date and start/end times (including overnight slots), enter participants and purpose, upload a signed permission letter if required, and submit via `create_booking`.
5. **Track & Manage (`/bookings`, `/bookings/:id`)** — View status (`Confirmed`, `Pending Approval`, `Rejected`, `Cancelled`), inspect approval history, open signed permission letters, cancel eligible upcoming bookings, or trigger **Book Again**.

### Administrator & Authority Workflow
1. **Review Approvals (`/approvals`)** — Inspect pending requests, verify uploaded permission letters via short-lived signed URLs, and approve or reject with mandatory reason via `review_booking`.
2. **Monitor Analytics (`/admin`)** — Review aggregate inventory status, booking throughput, outcome distributions, and per-space confirmed hours.
3. **Manage Spaces (`/admin/spaces`)** — Add/edit spaces, assign facility tags, update capacity (safeguarded against active bookings requiring higher capacity), and toggle `is_active` without disturbing booking history.

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite |
| **Styling & Icons** | Tailwind CSS v4, Motion (`motion/react`), Lucide React, lightweight inline SVG charts/illustrations |
| **Routing** | React Router v7 |
| **Campus Map** | Leaflet, React Leaflet (Esri World Imagery tiles) |
| **Backend & Database** | Supabase PostgreSQL, PostgREST, hardened `SECURITY DEFINER` RPCs |
| **Authentication** | Supabase Auth (Email/Password JWT sessions + `profiles` sync) |
| **File Storage** | Supabase Storage (private `permission-letters` bucket + signed URLs) |
| **Testing** | Node built-in test runner (`node --test`), Supabase migration verification scripts |

---

## 🏗️ Architecture & Project Structure

```text
book-my-space/
├── backend/
│   ├── README.md
│   └── supabase/
│       ├── DEPLOYMENT_GUIDE.md
│       ├── STORAGE_POLICIES_SETUP.md
│       ├── migrations/            # 11 sequential forward-only PostgreSQL migrations
│       ├── seed/                  # Initial spaces & facilities seed data
│       └── tests/                 # Backend SQL/RPC live verification scripts
├── docs/                          # Architecture, database design, workflow & overview docs
├── frontend/
│   ├── .env.example               # Placeholder VITE_SUPABASE_* environment template
│   ├── src/
│   │   ├── components/            # UI primitives (ui/), domain widgets (common/), auth guards, map
│   │   ├── context/               # AuthContext, NotificationContext
│   │   ├── data/                  # RCCIIT map config, booking policies, category constants
│   │   ├── hooks/                 # useSpaceAvailability, useSpacesWindowAvailability, usePermissionLetterViewer
│   │   ├── layouts/               # MainLayout (navigation, notifications, IST footer)
│   │   ├── pages/                 # Route views (Home, Spaces, SpaceDetails, BookingForm, Bookings, Map, Approvals, Admin)
│   │   ├── services/              # Typed Supabase RPC & Storage client modules
│   │   ├── styles/                # Tailwind CSS v4 theme tokens & utilities
│   │   ├── types/                 # TypeScript domain contracts
│   │   └── utils/                 # IST calendar math, availability conflict logic, validators, filters
│   └── tests/                     # 62 automated frontend/SQL-invariant tests
└── README.md
```

---

## 🗄️ Database Overview

The PostgreSQL schema in `backend/supabase/migrations/` is deployed via 11 sequential forward-only migrations:

| Core Tables | Purpose |
|---|---|
| `public.profiles` | Institutional identity, department, ID, and protected `role` |
| `public.spaces` | Rooms/venues, categories, capacity, floor/building, approval rules, `is_active` |
| `public.facilities` & `public.space_facilities` | Reusable amenity catalog and many-to-many mapping |
| `public.bookings` | Reservations in `Asia/Kolkata` wall-clock time with generated `slot_range tsrange` & GiST overlap exclusion |
| `public.approval_history` | Append-only audit log of review decisions |
| `public.booking_attachments` | Metadata linking private permission-letter storage objects to bookings |
| `public.notifications` | Owner-scoped persistent booking and review status alerts |
| `public.space_maintenance_windows` | Admin-scheduled maintenance intervals (`tsrange`) with GiST overlap exclusion (Phase 06E Stage 1) |

See [docs/database-design.md](docs/database-design.md) and [backend/README.md](backend/README.md) for full table and RPC details.

---

## 🔐 Security & Permission Model

- **Row-Level Security (RLS) & Column Grants:** Every table enables RLS; client writes to `bookings`, `approval_history`, `notifications`, and `space_maintenance_windows` are revoked or restricted so state transitions run strictly through hardened `SECURITY DEFINER` RPCs (`SET search_path = ''`).
- **Role Isolation:** Only `'Admin'` profiles can access `/admin` and `/admin/spaces` or execute `admin_*` RPCs. Approval authorities (`HOD`, `Principal / Registrar`, `Librarian`, `Faculty Coordinator`, `Admin`) access `/approvals`.
- **Privacy-Safe Availability:** `get_space_schedule_range` and `get_spaces_availability_for_window` expose slot occupancy and maintenance reasons without leaking other students' names, emails, notes, or attachment paths. Non-Admin callers receive `NULL` for maintenance `window_id`.
- **Private Storage Signed URLs:** Permission letters live in a private `permission-letters` bucket with magic-byte verification and strict `<user-uuid>/<random-uuid>.<ext>` paths, served only via short-lived signed URLs after ownership/authority authorization.

---

## ⚙️ Availability & Conflict Prevention

1. **Campus Timezone (`Asia/Kolkata` / IST):** All calendar date rollovers (`18:30:00Z` UTC = `00:00:00 IST`), past-slot checks, weekly Monday–Sunday grids, and booking intervals align consistently with campus wall-clock time.
2. **Overnight Slots:** End times earlier than start times automatically span midnight onto the next calendar day in both UI availability checks (`getTimeIntervalMs`) and PostgreSQL `slot_range`.
3. **Database Serialization:** `create_booking` and `review_booking` lock `public.spaces` `FOR SHARE` and validate against both active bookings (`Confirmed`, `Pending Approval`) and active `space_maintenance_windows` before writing.

---

## 🚀 Setup & Local Development

### 1. Prerequisites
- Node.js 20+ and npm
- A Supabase project (run migrations in order from `backend/supabase/migrations/` and seed via `backend/supabase/seed/001_spaces_and_facilities.sql`; see [backend/supabase/DEPLOYMENT_GUIDE.md](backend/supabase/DEPLOYMENT_GUIDE.md) and [backend/supabase/STORAGE_POLICIES_SETUP.md](backend/supabase/STORAGE_POLICIES_SETUP.md))

### 2. Environment Configuration
Copy `frontend/.env.example` to `frontend/.env.local` and supply your project's public values (never commit `.env.local` or secret keys):

```powershell
cd frontend
Copy-Item .env.example .env.local
```

Required variables in `frontend/.env.local`:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

### 3. Run Locally & Verify
```powershell
cd frontend
npm install
npm run dev
```

Run automated tests, TypeScript checks, and production build:
```powershell
cd frontend
node --test tests/*.test.mjs
npm run typecheck
npm run build
```

---

## 📸 Screenshots

> [!TIP]
> Add rendered application screenshots inside `docs/screenshots/` and link them below once captured.

| View | Preview |
|---|---|
| **Discovery Home & Quick Search (`/`)** | _Screenshot placeholder — `docs/screenshots/home-dashboard.png`_ |
| **Spaces Directory & Live Slot Filter (`/spaces`)** | _Screenshot placeholder — `docs/screenshots/spaces-discovery.png`_ |
| **Weekly Availability Calendar (`/spaces/:id`)** | _Screenshot placeholder — `docs/screenshots/weekly-calendar.png`_ |
| **Interactive Campus Map (`/map`)** | _Screenshot placeholder — `docs/screenshots/campus-map.png`_ |
| **Admin Analytics Dashboard (`/admin`)** | _Screenshot placeholder — `docs/screenshots/admin-dashboard.png`_ |

---

## 🗺️ Current Development Status & Roadmap

- [x] Core frontend architecture, design system & full UI/UX polish (`frontend/`)
- [x] Supabase Auth, profile provisioning & role-based route protection (`/login`, `/signup`, `/profile`)
- [x] Live space directory, details, booking submission & cancellation (`create_booking`, `cancel_booking`)
- [x] Authority & Central Admin approval queue + private permission-letter signed viewing (`review_booking`, Storage RLS)
- [x] Persistent in-app notifications (`NotificationBell`, read-marking RPCs)
- [x] Admin analytics dashboard (`/admin`) & space inventory management (`/admin/spaces`)
- [x] Interactive Leaflet campus map (`/map`)
- [x] **Phase 06E Stage 1 (Deployed):** Maintenance schema, privacy-safe multi-day/batch schedule RPCs, and booking/review maintenance locks (`20261205120000_availability_calendar_maintenance.sql`)
- [x] **Phase 06E Stage 2 (Implemented & Browser-Verified):** Weekly Monday–Sunday IST calendar, live window discovery filtering, live alternative recommendations, overnight consistency, and manual date-input hardening
- [ ] **Phase 06E Stage 3 (Paused / Not Implemented Yet):** Admin Maintenance Management UI (`/admin/maintenance` two-step conflict preview, confirmation, and cancellation interface)
- [ ] **Future Phase:** Automated no-show detection & unused-slot release
- [ ] **Out of Scope:** QR check-in is explicitly excluded from the project scope
