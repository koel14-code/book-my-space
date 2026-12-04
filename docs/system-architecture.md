# System Architecture — BOOK MY SPACE

> **Document Status:** Updated for Deployed Architecture (Phase 06E Stage 1 Deployed; Stage 2 Frontend Live)

---

## 1. Architectural Overview

**BOOK MY SPACE** is a Single-Page Application (**React 19 + TypeScript + Vite + Tailwind CSS v4**) backed directly by **Supabase** (PostgreSQL, Auth, PostgREST, Storage, and `SECURITY DEFINER` RPCs). No separate Node/Express server exists; authorization, slot serialization, and conflict prevention live inside PostgreSQL.

```mermaid
flowchart LR
    U["Campus Users (Student, Faculty, Authorities, Admin)"] --> FE["React 19 + TypeScript SPA (Vite + Tailwind CSS v4)"]
    FE --> MAP["Leaflet + Esri World Imagery Campus Map"]
    FE --> CHARTS["Lightweight SVG Analytics & Weekly IST Calendar"]
    FE --> SB["Supabase Client SDK (@supabase/supabase-js)"]
    SB --> AUTH["Supabase Auth (JWT + Profiles Trigger)"]
    SB --> DB["PostgreSQL + RLS + GiST Overlap Exclusion"]
    SB --> RPC["Hardened SECURITY DEFINER RPCs (Bookings, Approvals, Schedules, Admin)"]
    SB --> STORAGE["Supabase Storage (Private permission-letters + Signed URLs)"]
```

---

## 2. Technology Stack & Responsibilities

| Layer | Technology | Role |
|---|---|---|
| **UI & Routing** | React 19, TypeScript, React Router v7 | Typed route views, role guards (`ProtectedRoute`, `AuthorityRoute`, `AdminRoute`). |
| **Build & Styling** | Vite 8, Tailwind CSS v4, Lucide React | Design tokens (`#172554`, `#3B82F6`, `#F8FAFC`), responsive layout, SVG visuals. |
| **Mapping** | Leaflet + React Leaflet | Lazy-loaded satellite map with verified RCCIIT campus coordinates. |
| **Auth & Profiles** | Supabase Auth | Email/password JWT auth, automatic `'Student'` profile provisioning via trigger. |
| **Database & RPCs** | Supabase PostgreSQL | Relational tables, `Asia/Kolkata` `tsrange` overlap exclusion, atomic transactional RPCs. |
| **File Storage** | Supabase Storage | Private `permission-letters` bucket with owner/authority RLS and short-lived signed URLs. |

---

## 3. Frontend Module Structure

| Directory | Responsibility |
|---|---|
| `frontend/src/components/ui/` | Base primitives (`Button`, `PageHeader`, `StatCard`, `StatusBadge`, `LoadingState`, `EmptyState`, `SearchBar`). |
| `frontend/src/components/common/` | Domain cards, modals, `NotificationBell`, `SpaceWeeklyCalendar`, `SpaceAvailabilityPanel`, `PermissionLetterAction`. |
| `frontend/src/components/auth/` | `ProtectedRoute`, `AuthorityRoute`, and `AdminRoute` route guards. |
| `frontend/src/components/map/` | Lazy-loaded `CampusLeafletMap`. |
| `frontend/src/pages/` | Route views (`HomePage`, `SpacesPage`, `SpaceDetailsPage`, `BookingFormPage`, `BookingsPage`, `BookingDetailsPage`, `CampusMapPage`, `ApprovalsPage`, `AdminDashboardPage`, `AdminSpacesPage`, `ProfilePage`, `LoginPage`, `SignupPage`). |
| `frontend/src/services/` | Typed wrappers over Supabase Auth, Storage, and RPCs (`bookingService`, `spaceService`, `adminSpaceService`, `attachmentService`, `notificationService`, `profileService`). |
| `frontend/src/hooks/` | `useSpaceAvailability`, `useSpacesWindowAvailability`, `usePermissionLetterViewer`. |
| `frontend/src/utils/` | `Asia/Kolkata` calendar math, overnight interval resolution, validation, filtering, and map grouping. |

---

## 4. Security & Conflict Prevention Architecture

1. **Deny-by-Default RLS:** Client writes to `bookings`, `approval_history`, `notifications`, and `space_maintenance_windows` are blocked; state changes execute exclusively through `SECURITY DEFINER` RPCs with `SET search_path = ''`.
2. **Slot Serialization:** `create_booking` and `review_booking` lock the target `public.spaces` row `FOR SHARE`, validate `Asia/Kolkata` future bounds, check `space_maintenance_windows`, and rely on PostgreSQL GiST exclusion constraints to guarantee zero double-bookings.
3. **Privacy-Preserving Availability:** `get_space_schedule_range` and `get_spaces_availability_for_window` never return other users' identities, emails, notes, or attachment paths, and return `NULL` for maintenance `window_id` to non-Admin users.
4. **Private Permission Letters:** Uploaded files undergo client MIME/extension/magic-byte checks before Storage upload, are cleaned up on booking RPC failure, and are opened strictly via short-lived signed URLs (`attachmentService.ts`).

---

## 5. Planned vs. Excluded Scope

- **Paused:** Phase 06E Stage 3 Admin Maintenance Management UI (`/admin/maintenance`).
- **Future Work:** Automated no-show detection and slot reclamation.
- **Excluded:** QR check-in is not part of the system architecture.
