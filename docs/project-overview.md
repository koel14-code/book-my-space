# Project Overview — BOOK MY SPACE

> **Tagline:** *Find It. Book It. Use It.*  
> **Document Status:** Planned Specification (Pre-Implementation)

---

## 1. Executive Summary

**BOOK MY SPACE** is a planned Smart Campus Space Discovery & Reservation System built for educational institutions. It centralizes the discovery, reservation, approval, navigation, and utilization tracking of shared campus spaces across academic buildings, libraries, laboratories, auditoriums, and student activity centers.

The platform is designed to eliminate fragmented, paper-based room booking processes and provide students, faculty, department heads, institutional leadership, and campus administrators with a single source of truth for space availability.

---

## 2. Problem Context & Pain Points

Across a typical college or university campus, spaces are managed by different departments, facility coordinators, and administrative offices. This creates several operational issues:

1. **Low Visibility of Available Spaces** — Students and faculty have no unified tool to check which classrooms, discussion rooms, or labs are vacant at a given time.
2. **Manual Permission Bottlenecks** — Reserving auditoriums, seminar halls, or after-hours labs frequently requires physically tracking down faculty mentors, HODs, or registrars for signatures.
3. **Scheduling Conflicts & Double Bookings** — Paper registers and disconnected spreadsheets make overlapping reservations common.
4. **Underutilized Infrastructure** — Without occupancy data or check-in verification, reserved rooms often sit empty due to unrecorded cancellations or no-shows.
5. **Campus Wayfinding Friction** — First-year students, visiting speakers, and cross-departmental groups struggle to locate specific rooms across multi-building campuses.

---

## 3. Project Goals & Objectives

| Objective | Description |
|---|---|
| **Centralized Discovery** | Provide a searchable, filterable catalog of all reservable campus spaces with accurate capacities, amenities, and rules. |
| **Conflict-Free Scheduling** | Enforce real-time time-slot validation at the database level to prevent double-bookings. |
| **Structured Governance** | Implement role-based approval workflows and verifiable permission letter uploads tailored to each space's governance policy. |
| **Actionable Wayfinding** | Integrate an interactive campus map (Leaflet) showing building coordinates, floor info, and space markers. |
| **Accountable Utilization** | Introduce QR-based check-ins to verify reservation attendance and power utilization analytics for campus planners. |

---

## 4. Scope

### 4.1 In-Scope (Planned v1)
- Institutional user authentication and role management (`Student`, `Faculty`, `HOD`, `Principal / Registrar`, `Administrator`).
- Space directory covering six core categories: **Academic**, **Study**, **Events**, **Activities**, **Technical**, and **Projects**.
- Availability calendar and time-slot reservation engine.
- Multi-tier approval workflow with optional PDF/image permission letter upload.
- Alternative space recommendations when a requested space is unavailable.
- Interactive campus map displaying buildings and space locations.
- QR code generation upon booking approval and QR check-in verification.
- Administrative dashboard for space CRUD, maintenance blocks, booking oversight, and utilization charts.

### 4.2 Out-of-Scope for Initial Release (Future Enhancements)
- Automated ERP/academic timetable synchronization.
- IoT smart-lock or HVAC hardware integration.
- AI-driven predictive occupancy forecasting.
- Native iOS/Android mobile apps (responsive web / PWA approach planned first).

---

## 5. Stakeholders & User Personas

| Role | Primary Needs | Key Capabilities |
|---|---|---|
| **Student** | Quickly find rooms for group study, club meetings, project work, or events. | Search & filter spaces, submit booking requests, upload permission letters, view QR passes, check in. |
| **Faculty** | Book lecture/seminar rooms for extra classes, workshops, or student mentoring. | Direct or expedited booking for academic rooms, endorse student requests. |
| **HOD** | Oversee departmental classrooms, labs, and project rooms. | Approve/reject department-scoped booking requests, block slots for departmental events. |
| **Principal / Registrar** | Govern high-capacity or institution-wide venues (auditoriums, conference halls). | Final approval/rejection on escalated or high-priority requests. |
| **Administrator** | Maintain system integrity, campus catalog, and operational metrics. | Manage buildings, spaces, user roles, maintenance schedules, QR check-in audits, and analytics. |

---

## 6. Supported Space Categories

1. **Academic:** Classrooms, Lecture Halls, Seminar Rooms
2. **Study:** Library Zones, Reading Rooms, Group Discussion Rooms
3. **Events:** Auditoriums, Conference Halls, Cultural Stages
4. **Activities:** Dance Rooms, Music Rooms, Club Activity Halls
5. **Technical:** Computer Labs, Electronics Labs, Specialized Testing Labs
6. **Projects:** Innovation Rooms, Makerspaces, Project Development Spaces

---

## 7. High-Level Functional Requirements

- **FR-1 (Discovery & Filtering):** Users must be able to filter spaces by category, building, date/time window, minimum capacity, and amenities.
- **FR-2 (Availability & Conflict Prevention):** The system must prevent overlapping `Approved` (and optionally held) bookings for the same space and time range.
- **FR-3 (Approval Routing):** Each space must define an approval policy (e.g., auto-approved for faculty, HOD approval required, or multi-step HOD → Principal approval) and whether a signed permission letter is mandatory.
- **FR-4 (Smart Recommendations):** When a user's selected slot is unavailable, the system should suggest available spaces matching similar capacity, category, and facilities.
- **FR-5 (QR Verification):** Every confirmed booking must generate a unique, tamper-resistant QR token verifiable at check-in.
- **FR-6 (Analytics & Auditability):** Administrators must be able to inspect booking volume, peak hours, approval turnaround times, and no-show rates.
