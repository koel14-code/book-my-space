# System Architecture — BOOK MY SPACE

> **Document Status:** Planned Architecture (Pre-Implementation)

---

## 1. Architectural Overview

**BOOK MY SPACE** is planned as a modern Single-Page Application (SPA) backed by **Supabase** (Backend-as-a-Service on PostgreSQL). The architecture separates presentation, client-side state/service abstractions, and database-enforced security so that access control and booking conflict guarantees remain reliable regardless of client state.

```mermaid
flowchart LR
    U["Campus Users (Student, Faculty, HOD, Principal, Admin)"] --> FE["React + TypeScript SPA (Vite + Tailwind + shadcn/ui)"]
    FE --> MAP["Leaflet Interactive Campus Map"]
    FE --> CHARTS["Recharts Analytics"]
    FE --> SB["Supabase Client SDK"]
    SB --> AUTH["Supabase Auth (JWT + Role Claims)"]
    SB --> DB["PostgreSQL + Row-Level Security (RLS)"]
    SB --> STORAGE["Supabase Storage (Permission Letters & Space Photos)"]
    SB --> EDGE["Supabase Edge Functions / DB Functions (Conflict Checks, QR Verification, Recommendations)"]
    HOST["Vercel Hosting & CDN"] -. serves .-> FE
```

---

## 2. Technology Stack & Responsibilities

| Layer | Planned Technology | Architectural Role |
|---|---|---|
| **UI Framework** | React + TypeScript | Type-safe component architecture and client-side routing. |
| **Build & Bundling** | Vite | Fast local HMR development and optimized production static bundles. |
| **Styling & UI Kit** | Tailwind CSS + shadcn/ui + Lucide React | Accessible, consistent design system and responsive layout primitives. |
| **Mapping** | Leaflet | Campus building footprints, room markers, and wayfinding overlays. |
| **Visualization** | Recharts | Utilization charts, category breakdowns, and booking trend graphs. |
| **Authentication** | Supabase Auth | Email/institutional login, session persistence, and JWT issuance. |
| **Database & API** | Supabase PostgreSQL + PostgREST | Relational data storage, auto-generated REST endpoints, and RLS enforcement. |
| **Business Logic** | PostgreSQL Functions / Triggers & Edge Functions | Atomic overlap prevention, multi-tier approval state transitions, QR token validation, and recommendation queries. |
| **Object Storage** | Supabase Storage | Private bucket for signed permission letters; public/signed bucket for space thumbnails and campus maps. |
| **Deployment** | Vercel | Static SPA deployment, preview branches, and environment configuration. |

---

## 3. Planned Frontend Module Structure

The `src/` directory is organized by responsibility to keep UI components decoupled from Supabase transport details:

| Directory | Responsibility |
|---|---|
| `src/assets/` | Static images, logos, and bundled SVG assets. |
| `src/components/` | Reusable UI primitives (`shadcn/ui` wrappers) and domain components (space cards, booking modal, QR badge, map markers). |
| `src/pages/` | Top-level route views (Explore, Space Detail, My Bookings, Approvals Queue, Campus Map, Admin Dashboard). |
| `src/layouts/` | Shared page shells (public/auth layout, authenticated sidebar/header shell, admin layout). |
| `src/hooks/` | Custom React hooks (`useSpaces`, `useAvailability`, `useBookings`, `useApprovals`, `useRole`). |
| `src/context/` | React context providers (Auth/Session context, Campus filter/UI context). |
| `src/services/` | Typed service wrappers around the Supabase SDK (`spaceService`, `bookingService`, `approvalService`, `storageService`). |
| `src/types/` | TypeScript interfaces, enums, and generated Supabase database types. |
| `src/utils/` | Date/time-slot calculation, QR payload helpers, validation schemas, and formatting utilities. |
| `src/data/` | Static lookup constants (space categories, amenity definitions, role metadata). |
| `src/styles/` | Global CSS entry points and Tailwind theme tokens. |

---

## 4. Security & Access Control Architecture

Security is designed around **defense in depth** rather than frontend-only route guards:

1. **Authentication (Supabase Auth):** Every authenticated request carries a signed JWT identifying the user (`auth.uid()`).
2. **Role-Based Access Control (RBAC):** User roles (`student`, `faculty`, `hod`, `principal`, `admin`) are stored in the `profiles` table and evaluated inside PostgreSQL **Row-Level Security (RLS)** policies.
3. **RLS Policy Boundaries (Planned):**
   - `spaces` & `buildings`: Readable by all authenticated campus users; writable only by `admin` (and optionally `hod` for assigned departmental spaces).
   - `bookings`: Users can read and create their own bookings; approvers (`faculty`, `hod`, `principal`) can read/act on bookings routed to their scope; `admin` has full oversight.
   - `booking_documents` / Storage objects: Permission letters are stored in a private Supabase Storage bucket and accessed via time-limited signed URLs restricted to the requester, assigned approvers, and admins.
4. **Booking Integrity:** Overlapping booking prevention will be enforced in PostgreSQL (e.g., exclusion constraints or transactional RPC checks) rather than relying solely on client-side checks.

---

## 5. Key Subsystems

### 5.1 Conflict-Free Reservation Engine
- Time slots are validated against both existing `approved` reservations and active `maintenance_blocks`.
- When a booking transitions to `approved`, an atomic PostgreSQL check guarantees no overlapping approved booking exists for the same `space_id`.

### 5.2 Multi-Tier Approval Router
- Each space specifies an `approval_workflow` configuration (e.g., `auto`, `faculty`, `hod`, `hod_then_principal`, `admin`).
- Approval actions are recorded in an append-only `approval_logs` table for full auditability.

### 5.3 Smart Recommendation Engine
- When a space query returns conflicts for a requested `[start_time, end_time]`, a recommendation query ranks available alternatives using:
  - Availability in the exact requested time window (hard filter)
  - Capacity fit (at least requested capacity, minimizing excess waste)
  - Matching category and required amenities
  - Building proximity

### 5.4 QR Check-In Subsystem
- On approval, a unique `qr_token` (signed/unguessable UUID or HMAC token) is associated with the booking.
- Authorized staff or kiosk scanners validate the token within the valid check-in window, transitioning `checked_in_at` and updating booking attendance status.

---

## 6. Deployment & Environment Model

- **Environments:** Local Development (`Vite` + local or dev Supabase project) → Preview (`Vercel` PR previews) → Production (`Vercel` + production Supabase project).
- **Environment Variables (Planned):**
  - `VITE_SUPABASE_URL` — Supabase project URL.
  - `VITE_SUPABASE_ANON_KEY` — Public anon key (safe for client use when RLS is enforced).
  - Secret service-role keys must **never** be exposed to the Vite frontend bundle.
