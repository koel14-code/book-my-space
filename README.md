# BOOK MY SPACE

### Find It. Book It. Use It.

**Smart Campus Space Discovery & Reservation System**

> [!NOTE]
> **Project Status:** 🚧 **Planning & Early Setup Phase** — Repository structure and architecture documentation are in place. Application source code and database migrations are not yet implemented.

---

## 📖 Project Overview

**BOOK MY SPACE** is a planned centralized campus space discovery and reservation platform designed to simplify how students, faculty members, and institutional authorities find, reserve, approve, and manage shared campus spaces.

From classrooms and technical laboratories to auditoriums, seminar halls, libraries, and student activity rooms, the platform is designed to make campus facility discovery and booking transparent, conflict-free, and accessible across all buildings.

**One Campus. Multiple Spaces. One Platform.**

---

## 📌 Problem Statement

Educational institutions frequently struggle to manage and utilize campus infrastructure efficiently. Students, faculty, and staff often face recurring bottlenecks:

- Difficulty finding vacant classrooms or suitable rooms for study sessions, club events, and workshops.
- No centralized view of real-time space availability across campus buildings.
- Manual, paper-based permission and approval workflows across multiple authorities.
- Risk of double-bookings, scheduling conflicts, and underutilized rooms.
- Lack of clear building/floor navigation or attendance verification for reserved spaces.

**BOOK MY SPACE** aims to replace fragmented manual processes with a single unified digital platform.

---

## 💡 Proposed Solution

**BOOK MY SPACE** will provide a web-based platform where authorized campus members can:

- Search and filter campus spaces by category, capacity, building, equipment, and availability.
- Inspect space details, floor locations, and time-slot calendars before requesting a booking.
- Submit reservation requests with automated conflict checking and optional permission document uploads.
- Route requests through role-based approval chains (e.g., Faculty, HOD, Principal/Registrar, Administrator).
- Receive QR-coded booking confirmations for quick on-site check-in and utilization tracking.

---

## ✨ Key Planned Features

### 🔍 Smart Space Discovery
- Search campus spaces by keyword, building, or activity type.
- Filter by space category, seating capacity, and available facilities (projector, audio, lab equipment, AC, etc.).
- View detailed space profiles, rules, and live availability status.

### 📅 Booking & Reservation
- Select dates and time slots via an interactive availability calendar.
- Automatic conflict detection to prevent overlapping reservations.
- Manage upcoming, pending, approved, and past booking requests.

### 🔐 Permission & Approval Management
- Multi-tier, role-based approval workflows based on space sensitivity and user role.
- Upload signed permission letters or supporting event documents where required.
- Transparent status tracking (`Pending`, `Approved`, `Rejected`, `Cancelled`) with reviewer remarks.

### 🗺️ Interactive Campus Map
- Explore campus buildings and locate classrooms, laboratories, and event venues.
- View building, wing, and floor metadata.
- Guide users to their reserved space.

### 🤖 Smart Space Recommendations
- Suggest alternative available spaces when a preferred room is already booked.
- Match recommendations to required capacity, facilities, and activity type.

### 📱 QR-Based Check-In
- Generate unique QR codes for approved bookings.
- Verify reservations at check-in time and track attendance vs. no-shows.

### 📊 Administrative Dashboard
- Manage campus buildings, spaces, amenities, and maintenance blocks.
- Monitor incoming booking requests and override/resolve conflicts.
- View space utilization analytics and peak-usage reports.

---

## 🏢 Supported Campus Spaces

| Category | Examples |
|---|---|
| **Academic** | Classrooms, Lecture Halls, Seminar Rooms |
| **Study** | Library Zones, Reading Rooms, Group Discussion Rooms |
| **Events** | Auditoriums, Conference Halls, Open-Air Amphitheaters |
| **Activities** | Dance Rooms, Music Rooms, Club & Cultural Spaces |
| **Technical** | Computer Labs, Electronics Labs, Workshop Bays |
| **Projects** | Innovation Rooms, Makerspaces, Project Development Spaces |

---

## 👥 User Roles

| Role | Planned Responsibilities |
|---|---|
| **Student** | Discover spaces, view availability, submit booking requests, upload permission letters, and check in with QR codes. |
| **Faculty** | Reserve academic/event spaces and endorse or manage student academic activity requests. |
| **HOD (Head of Department)** | Manage departmental spaces and review/approve department-level booking requests. |
| **Principal / Registrar** | Review and approve high-level or campus-wide institutional venue requests (e.g., auditoriums, major events). |
| **Administrator** | Manage campus-wide spaces, user roles, system policies, maintenance schedules, and utilization analytics. |

---

## 🛠️ Technology Stack

| Layer | Planned Technology |
|---|---|
| **Frontend** | React, TypeScript |
| **Build Tool** | Vite |
| **Styling** | Tailwind CSS |
| **UI Components** | shadcn/ui |
| **Icons** | Lucide React |
| **Backend & BaaS** | Supabase |
| **Database** | PostgreSQL (via Supabase) |
| **Authentication** | Supabase Auth |
| **File Storage** | Supabase Storage (permission letters & space images) |
| **Campus Map** | Leaflet |
| **Data Visualization** | Recharts |
| **Deployment** | Vercel |

---

## ⚙️ Application Workflow

1. **Authenticate** — User signs in with institutional credentials via Supabase Auth.
2. **Define Need** — User selects an activity type, date/time window, and space requirements.
3. **Discover Spaces** — User searches and filters matching campus spaces and checks slot availability.
4. **Select or Review Alternatives** — User picks an available space (or reviews smart recommendations if unavailable).
5. **Submit Request** — User submits the booking request and uploads any required permission documents.
6. **Authority Review** — The system routes the request to the designated approver(s) (Faculty / HOD / Principal / Admin).
7. **Confirmation & QR Generation** — Upon approval, the booking is confirmed and a unique QR code is generated.
8. **Locate & Check In** — User locates the venue via the campus map and checks in on-site via QR verification.

---

## 📂 Project Structure & Documentation

```text
book-my-space/
├── public/
│   ├── images/          # Campus, building, and space images
│   └── icons/           # App icons and map markers
├── src/
│   ├── assets/          # Bundled static assets
│   ├── components/      # Reusable UI and feature components
│   ├── pages/           # Route-level page views
│   ├── layouts/         # Role-based and shared page layouts
│   ├── hooks/           # Custom React hooks
│   ├── context/         # Auth and global state contexts
│   ├── services/        # Supabase API and domain service modules
│   ├── utils/           # Formatting, date/slot, and validation helpers
│   ├── types/           # TypeScript interfaces and database types
│   ├── data/            # Static seed/reference constants
│   └── styles/          # Global Tailwind and theme styles
├── supabase/
│   ├── migrations/      # PostgreSQL schema and RLS migrations
│   └── seed/            # Initial campus space and role seed scripts
└── docs/                # Architecture and design documentation
```

### 📚 Documentation

- [Project Overview](docs/project-overview.md) — Goals, scope, stakeholders, and functional requirements.
- [System Architecture](docs/system-architecture.md) — Frontend, Supabase backend, security, and integration architecture.
- [Database Design](docs/database-design.md) — Planned PostgreSQL schema, relationships, constraints, and RLS policies.
- [User Workflow](docs/user-workflow.md) — End-to-end journeys for students, faculty, approvers, and administrators.

---

## 🚀 Development Roadmap

- [x] Project concept & problem definition
- [x] Initial repository & documentation structure
- [ ] Frontend scaffolding (React + TypeScript + Vite + Tailwind CSS + shadcn/ui)
- [ ] Supabase project setup, schema migrations & Row-Level Security (RLS)
- [ ] User authentication & role-based access control
- [ ] Campus space discovery & advanced filtering
- [ ] Availability calendar & conflict-free slot engine
- [ ] Booking request & permission document upload (Supabase Storage)
- [ ] Multi-tier approval workflow (Faculty / HOD / Principal / Admin)
- [ ] Interactive campus map integration (Leaflet)
- [ ] Smart alternative space recommendations
- [ ] QR code generation & check-in verification
- [ ] Administrative dashboard & utilization analytics (Recharts)
- [ ] Automated testing & production deployment (Vercel)

---

## 💻 Installation & Setup (Provisional)

> [!IMPORTANT]
> **Provisional Instructions:** The application source code (`package.json`, Vite configuration, and Supabase migrations) has not been scaffolded yet. The commands below outline the planned local setup workflow once implementation begins.

```bash
# 1. Clone the repository
git clone https://github.com/koel14-code/book-my-space.git
cd book-my-space

# 2. Install dependencies (once package.json is initialized)
npm install

# 3. Configure environment variables (once .env.example is added)
cp .env.example .env.local
# Populate VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY

# 4. Start the local development server
npm run dev
```

---

## 🔮 Future Enhancements

- AI-assisted space recommendations based on historical booking patterns and group profiles.
- Automated booking expiration and slot release for unconfirmed check-ins (no-shows).
- Real-time campus occupancy updates via Supabase Realtime subscriptions.
- Institutional academic timetable synchronization to auto-block scheduled class hours.
- Maintenance issue and facility damage reporting directly from space pages.
- Progressive Web App (PWA) / mobile-friendly campus wayfinding.

---

## 👩‍💻 Project Status

🚧 **Currently Under Development (Planning & Foundation Stage)**

The repository is currently initialized with the directory layout and technical design documentation. Core frontend modules and Supabase backend schemas will be added incrementally according to the roadmap above.

---

## 📄 License

Planned under the **MIT License** (a `LICENSE` file will be added to the repository root).
