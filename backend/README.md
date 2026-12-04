# BOOK MY SPACE — Backend (Supabase)

## 1. Supabase Project Overview

This directory holds the PostgreSQL schema, hardened RPC functions, RLS policies, storage setup docs, and verification scripts for **BOOK MY SPACE**, powered by **Supabase**:

- **PostgreSQL Database** — Relational schema for institutional profiles, spaces, facilities, reservations (`tsrange` in `Asia/Kolkata`), approval audit logs, attachment metadata, notifications, and maintenance windows.
- **Authentication (Supabase Auth)** — Institutional sign-in, session management, and trigger-provisioned `Student` profiles.
- **Storage (Supabase Storage)** — Private `permission-letters` bucket enforced by Storage RLS and served strictly via short-lived signed URLs.
- **Row Level Security (RLS) & `SECURITY DEFINER` RPCs** — Deny-by-default client write controls paired with atomic transactional RPCs (`SET search_path = ''`).

```text
backend/
├── README.md
└── supabase/
    ├── DEPLOYMENT_GUIDE.md
    ├── STORAGE_POLICIES_SETUP.md
    ├── migrations/
    │   ├── 20261204151500_initial_schema.sql                  # Phase 05B.1 core tables & GiST exclusion
    │   ├── 20261204160000_auth_profiles.sql                   # Phase 05C signup trigger & own-profile RLS
    │   ├── 20261204170000_spaces_facilities_access.sql        # Phase 05D spaces & facilities read access
    │   ├── 20261204180000_bookings_core_access.sql            # Phase 05E.1 create_booking & get_space_availability
    │   ├── 20261204190000_bookings_cancellation_rpc.sql       # Phase 05E.2 cancel_booking RPC
    │   ├── 20261204200000_bookings_approval_rpc.sql           # Phase 05E.3 review_booking RPC
    │   ├── 20261204210000_booking_attachments_storage.sql     # Phase 05E.4 private permission-letter metadata
    │   ├── 20261204220000_admin_central_approval_workflow.sql # Phase 06B/C central admin approval updates
    │   ├── 20261204230000_booking_notifications.sql           # Phase 06B persistent notifications & read RPCs
    │   ├── 20261204240000_admin_space_management.sql          # Phase 06C admin dashboard, spaces & facility RPCs
    │   └── 20261205120000_availability_calendar_maintenance.sql # Phase 06E Stage 1 maintenance & schedule RPCs
    ├── seed/
    │   └── 001_spaces_and_facilities.sql
    └── tests/                                                 # Live database verification scripts
```

---

## 2. Current Implementation Status

- **Deployed through Phase 06E Stage 1:** All 11 sequential migrations (`20261204151500` through `20261205120000`) are implemented and deployed on Supabase, adding `public.space_maintenance_windows`, privacy-safe multi-day/batch schedule RPCs (`get_space_schedule_range`, `get_spaces_availability_for_window`), and maintenance-aware locking inside `create_booking` and `review_booking`.
- **Phase 06E Stage 2 Complete:** The frontend integrates `get_space_schedule_range` and `get_spaces_availability_for_window` for weekly calendars, live slot filtering, and verified alternatives.
- **Phase 06E Stage 3 Paused:** The backend Admin maintenance RPCs (`admin_preview_maintenance_conflicts`, `admin_create_maintenance_window`, `admin_cancel_maintenance_window`, `admin_get_space_maintenance_windows`) are deployed, while the dedicated Admin Maintenance Management UI is not implemented yet.
- **Scope Notes:** Automated no-show detection is planned for a future phase; QR check-in is explicitly excluded from project scope.

---

## 3. Environment Variable Setup

Configure client credentials in `frontend/.env.local` using `frontend/.env.example`:

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Your Supabase project API URL. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Your Supabase client publishable key (browser-safe with RLS). |

---

## 4. Local Development & Security Guidelines

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

- **Never commit `.env`, `.env.local`, or secret keys** — `.gitignore` ignores all `.env.*` except `.env.example`.
- **Never use `service_role` or `sb_secret_` keys in `frontend/`** — only `VITE_SUPABASE_PUBLISHABLE_KEY` is permitted client-side.
- **Never expose raw Storage paths or public bucket URLs** — permission letters must only be opened via short-lived signed URLs (`createSignedUrl`).
