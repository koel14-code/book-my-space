# Project Overview — BOOK MY SPACE

> **Tagline:** *Find It. Book It. Use It.*  
> **Document Status:** Updated for Deployed Platform (Phase 06E Stage 1 & Stage 2 Complete; Stage 3 Admin Maintenance UI Paused)

---

## 1. Executive Summary

**BOOK MY SPACE** is a Smart Campus Space Discovery & Reservation System built for educational institutions. It centralizes the discovery, scheduling, conflict prevention, permission-letter governance, campus map wayfinding, and utilization tracking of shared campus spaces across academic wings, libraries, laboratories, auditoriums, and student activity areas.

The platform operates against a **Supabase PostgreSQL + Auth + Storage** backend with `Asia/Kolkata` (`IST`) wall-clock scheduling, eliminating paper registers and fragmented room booking spreadsheets.

---

## 2. Implemented Core Capabilities

| Capability | Summary |
|---|---|
| **Centralized Discovery** | Search and filter active campus spaces by category, capacity, facilities, availability status, and live IST time-slot availability (`get_spaces_availability_for_window`). |
| **Weekly Availability Calendar** | Interactive Monday–Sunday (`Asia/Kolkata`) schedule view backed by `get_space_schedule_range` displaying Confirmed, Pending Approval, Scheduled Maintenance, and open clickable slots. |
| **Conflict-Free Reservations** | PostgreSQL `tsrange` half-open slot modeling with GiST overlap exclusion and row-level locking inside `create_booking` and `review_booking`, supporting overnight bookings. |
| **Structured Governance** | Role-based approval routing (`HOD`, `Principal / Registrar`, `Librarian`, `Faculty Coordinator`, `Admin`) with mandatory permission-letter inspection and private signed URLs. |
| **Actionable Wayfinding** | Interactive Leaflet + Esri World Imagery satellite campus map (`/map`) grouping spaces by building and floor. |
| **Admin Console & Inventory** | Aggregate KPIs, visual inventory/outcome distributions, per-space utilization metrics (`admin_get_dashboard_summary`), and soft-deactivatable space management (`/admin/spaces`). |

---

## 3. Stakeholders & User Roles

| Role | Primary Capabilities |
|---|---|
| **Student** | Discover spaces, inspect weekly schedules, filter by live slots, submit booking requests (including overnight windows), upload permission letters, cancel eligible bookings, and receive notifications. |
| **Faculty** | Same discovery and reservation workflow with institutional profile support. |
| **HOD / Librarian / Faculty Coordinator / Principal** | Access `/approvals` to inspect requests routed to their signatory scope, view signed permission letters, and approve/reject with remarks. |
| **Admin (Central Administrator)** | Oversee all pending approvals across categories, inspect `/admin` analytics, and manage space inventory, facilities, and activation states on `/admin/spaces`. |

---

## 4. Scope & Roadmap Notes

- **Implemented & Deployed:** Supabase Auth & role profiles, live spaces/facilities directory, conflict-checked booking & cancellation RPCs, private permission-letter storage, persistent notifications, interactive campus map, Admin analytics & space management, Phase 06E Stage 1 SQL maintenance/schedule RPCs, and Phase 06E Stage 2 weekly calendar & live slot discovery.
- **Paused / Upcoming:** Phase 06E Stage 3 Admin Maintenance Management UI (`/admin/maintenance`).
- **Future Work:** Automated no-show detection and unused-slot release.
- **Explicitly Excluded:** QR-based check-in is excluded from the project scope.
