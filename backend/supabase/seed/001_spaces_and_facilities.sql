-- ============================================================================
-- BOOK MY SPACE — Phase 05D Idempotent Seed Data (Spaces & Facilities)
-- ============================================================================
-- Purpose:
--   Seeds the 6 standardized campus facilities, all 16 existing spaces from
--   frontend/src/data/mockSpaces.ts (with policies from bookingPolicies.ts),
--   and their space_facilities associations.
--
-- Idempotency:
--   Safe to run multiple times without creating duplicate rows.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Facilities (6 standardized facilities)
-- ----------------------------------------------------------------------------
INSERT INTO public.facilities (name, icon_key)
VALUES
  ('Air Conditioning', 'wind'),
  ('Projector', 'projector'),
  ('Wi-Fi', 'wifi'),
  ('Whiteboard', 'pen-square'),
  ('Computers', 'monitor'),
  ('Audio System', 'volume-2')
ON CONFLICT (name) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. Spaces (All 16 spaces from mockSpaces.ts + bookingPolicies.ts)
-- ----------------------------------------------------------------------------
INSERT INTO public.spaces (
  slug,
  name,
  code,
  category,
  broad_category,
  building,
  floor,
  capacity,
  description,
  availability_status,
  permitted_activities,
  booking_type,
  requires_permission_letter,
  responsible_authority,
  image_url,
  is_active
)
VALUES
  (
    'space-lh-201',
    'Lecture Hall 201',
    'AB1-201',
    'Classrooms',
    'Academic',
    'Academic Block A',
    '2nd Floor',
    120,
    'Tiered main lecture hall designed for large undergraduate classes, guest talks, and academic workshops with dual projection screens and acoustic paneling.',
    'Available',
    ARRAY['Regular & Extra Lectures', 'Departmental Workshops', 'Academic Guest Talks', 'Orientation Sessions'],
    'Approval Required',
    false,
    'Faculty Coordinator',
    NULL,
    true
  ),
  (
    'space-cr-108',
    'Smart Classroom 108',
    'AB1-108',
    'Classrooms',
    'Academic',
    'Academic Block A',
    '1st Floor',
    60,
    'Bright interactive classroom equipped with modular seating, ceiling-mounted HD projection, and dual magnetic whiteboards for collaborative coursework.',
    'Available',
    ARRAY['Classroom Instruction', 'Group Tutorials', 'Student Club Meetings', 'Study Circles'],
    'Direct',
    false,
    NULL,
    NULL,
    true
  ),
  (
    'space-cr-305',
    'Tutorial Classroom 305',
    'AB2-305',
    'Classrooms',
    'Academic',
    'Academic Block B',
    '3rd Floor',
    40,
    'Compact tutorial room tailored for small-cohort instruction, problem-solving sessions, and faculty office-hour workshops.',
    'Occupied',
    ARRAY['Tutorial Sessions', 'Quiz & Review Classes', 'Academic Mentoring'],
    'Direct',
    false,
    NULL,
    NULL,
    true
  ),
  (
    'space-cs-lab-03',
    'Systems & Cloud Computer Lab',
    'TECH-303',
    'Laboratories',
    'Technical',
    'Technology Wing',
    '3rd Floor',
    60,
    'High-performance computing laboratory outfitted with 60 dual-monitor Linux/Windows workstations, high-speed wired and wireless networking, and instructor projection.',
    'Occupied',
    ARRAY['Programming Labs', 'Hackathon Prep', 'Technical Bootcamps', 'Practical Assessments'],
    'Approval Required',
    true,
    'HOD',
    NULL,
    true
  ),
  (
    'space-ai-lab-02',
    'Data Science & AI Computer Lab',
    'TECH-204',
    'Laboratories',
    'Technical',
    'Technology Wing',
    '2nd Floor',
    45,
    'GPU-enabled computing lab supporting machine learning coursework, data visualization workshops, and senior technical training sessions.',
    'Available',
    ARRAY['Coding Workshops', 'Data Analytics Sessions', 'Research Computing', 'Technical Club Clinics'],
    'Approval Required',
    true,
    'HOD',
    NULL,
    true
  ),
  (
    'space-sci-chem-102',
    'Applied Chemistry & Materials Lab',
    'SCI-102',
    'Laboratories',
    'Technical',
    'Science & Research Block',
    '1st Floor',
    32,
    'Ventilated science laboratory featuring chemical fume hoods, analytical benches, safety wash stations, and digital measurement displays.',
    'Available',
    ARRAY['Supervised Science Practicals', 'Faculty Research Demos', 'Safety-Cleared Lab Testing'],
    'Approval Required',
    true,
    'HOD',
    NULL,
    true
  ),
  (
    'space-lib-rr2',
    'Quiet Reading Room B',
    'LIB-208',
    'Library & Reading Rooms',
    'Study',
    'Central Library',
    '2nd Floor',
    32,
    'Dedicated silent study hall with individual power-equipped carrels, ergonomic task lighting, and distraction-free acoustic insulation.',
    'Under Maintenance',
    ARRAY['Individual Quiet Study', 'Exam Preparation', 'Thesis Writing'],
    'Direct',
    false,
    NULL,
    NULL,
    true
  ),
  (
    'space-lib-gd1',
    'Library Group Study Pod 1',
    'LIB-112',
    'Library & Reading Rooms',
    'Study',
    'Central Library',
    '1st Floor',
    16,
    'Glass-enclosed collaborative library room ideal for group assignments, presentation rehearsals, and peer study groups.',
    'Available',
    ARRAY['Group Study Sessions', 'Presentation Rehearsals', 'Peer Tutoring'],
    'Direct',
    false,
    NULL,
    NULL,
    true
  ),
  (
    'space-sem-104',
    'Executive Seminar Room',
    'MGMT-104',
    'Seminar Rooms',
    'Academic',
    'Management Block',
    '1st Floor',
    40,
    'Boardroom-style seminar room with wireless screen casting, conference microphones, and flexible U-shape or cluster table layouts.',
    'Available',
    ARRAY['Departmental Seminars', 'Faculty Committee Meetings', 'Viva & Thesis Defenses', 'Industry Guest Panels'],
    'Approval Required',
    true,
    'HOD',
    NULL,
    true
  ),
  (
    'space-sem-210',
    'Engineering Colloquium Hall',
    'AB2-210',
    'Seminar Rooms',
    'Academic',
    'Academic Block B',
    '2nd Floor',
    75,
    'Mid-sized seminar hall designed for symposiums, technical paper presentations, and inter-departmental colloquia.',
    'Occupied',
    ARRAY['Technical Colloquia', 'Paper Presentations', 'Placement Briefings'],
    'Approval Required',
    true,
    'HOD',
    NULL,
    true
  ),
  (
    'space-aud-01',
    'Main Campus Auditorium',
    'CCC-001',
    'Auditorium',
    'Events',
    'Cultural Complex',
    'Ground Floor',
    450,
    'Flagship institutional auditorium featuring theatrical stage lighting, line-array concert acoustics, backstage green rooms, and accessible seating.',
    'Available',
    ARRAY['Annual Convocations', 'Cultural Festivals', 'Keynote Conferences', 'Inter-College Events'],
    'Approval Required',
    true,
    'Principal / Registrar',
    NULL,
    true
  ),
  (
    'space-aud-02',
    'Mini Auditorium & Amphitheater',
    'CCC-102',
    'Auditorium',
    'Events',
    'Cultural Complex',
    '1st Floor',
    180,
    'Medium-capacity auditorium suited for film screenings, debate finals, orientation briefings, and student town halls.',
    'Under Maintenance',
    ARRAY['Debate & Quiz Finals', 'Film Club Screenings', 'Departmental Orientations'],
    'Approval Required',
    true,
    'Principal / Registrar',
    NULL,
    true
  ),
  (
    'space-act-05',
    'Performing Arts & Dance Studio',
    'SAC-105',
    'Activity Rooms',
    'Activities',
    'Student Activity Center',
    '1st Floor',
    35,
    'Sprung-floor rehearsal studio fitted with full-length wall mirrors, acoustic dampening panels, and a Bluetooth/XLR sound system.',
    'Available',
    ARRAY['Dance Rehearsals', 'Drama & Theatre Practice', 'Cultural Club Workshops'],
    'Approval Required',
    false,
    'Faculty Coordinator',
    NULL,
    true
  ),
  (
    'space-act-08',
    'Music & Acoustic Practice Room',
    'SAC-202',
    'Activity Rooms',
    'Activities',
    'Student Activity Center',
    '2nd Floor',
    20,
    'Sound-isolated music studio equipped with PA monitors, mixer console, microphone stands, and ensemble rehearsal seating.',
    'Occupied',
    ARRAY['Band & Choir Practice', 'Music Club Jam Sessions', 'Event Audio Prep'],
    'Approval Required',
    false,
    'Faculty Coordinator',
    NULL,
    true
  ),
  (
    'space-proj-01',
    'Campus Makerspace & Innovation Hub',
    'INNOV-101',
    'Project & Innovation Spaces',
    'Projects',
    'Innovation Center',
    '1st Floor',
    30,
    'Open-plan prototyping and hardware-software co-working lab with collaborative workbenches, CAD workstations, and sprint whiteboards.',
    'Available',
    ARRAY['Capstone Project Builds', 'Startup & Design Sprints', 'Robotics Prototyping', 'Hackathon Team Work'],
    'Direct',
    false,
    NULL,
    NULL,
    true
  ),
  (
    'space-proj-02',
    'Design Thinking & Ideation Studio',
    'INNOV-203',
    'Project & Innovation Spaces',
    'Projects',
    'Innovation Center',
    '2nd Floor',
    24,
    'Flexible ideation room with rolling glass whiteboards, modular lounge tables, and wireless display sharing for interdisciplinary teams.',
    'Available',
    ARRAY['Design Thinking Workshops', 'Project Pitch Rehearsals', 'Interdisciplinary Team Meetings'],
    'Direct',
    false,
    NULL,
    NULL,
    true
  )
ON CONFLICT (code) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Space-Facility Associations (Idempotent)
-- ----------------------------------------------------------------------------
WITH mapping (space_code, facility_name) AS (
  VALUES
    -- AB1-201
    ('AB1-201', 'Projector'),
    ('AB1-201', 'Audio System'),
    ('AB1-201', 'Whiteboard'),
    ('AB1-201', 'Air Conditioning'),
    ('AB1-201', 'Wi-Fi'),
    -- AB1-108
    ('AB1-108', 'Projector'),
    ('AB1-108', 'Whiteboard'),
    ('AB1-108', 'Wi-Fi'),
    ('AB1-108', 'Air Conditioning'),
    -- AB2-305
    ('AB2-305', 'Whiteboard'),
    ('AB2-305', 'Wi-Fi'),
    ('AB2-305', 'Projector'),
    -- TECH-303
    ('TECH-303', 'Computers'),
    ('TECH-303', 'Wi-Fi'),
    ('TECH-303', 'Projector'),
    ('TECH-303', 'Air Conditioning'),
    ('TECH-303', 'Whiteboard'),
    -- TECH-204
    ('TECH-204', 'Computers'),
    ('TECH-204', 'Wi-Fi'),
    ('TECH-204', 'Air Conditioning'),
    ('TECH-204', 'Projector'),
    ('TECH-204', 'Whiteboard'),
    -- SCI-102
    ('SCI-102', 'Whiteboard'),
    ('SCI-102', 'Wi-Fi'),
    ('SCI-102', 'Air Conditioning'),
    -- LIB-208
    ('LIB-208', 'Wi-Fi'),
    ('LIB-208', 'Air Conditioning'),
    -- LIB-112
    ('LIB-112', 'Whiteboard'),
    ('LIB-112', 'Wi-Fi'),
    ('LIB-112', 'Air Conditioning'),
    ('LIB-112', 'Projector'),
    -- MGMT-104
    ('MGMT-104', 'Projector'),
    ('MGMT-104', 'Audio System'),
    ('MGMT-104', 'Wi-Fi'),
    ('MGMT-104', 'Air Conditioning'),
    ('MGMT-104', 'Whiteboard'),
    -- AB2-210
    ('AB2-210', 'Projector'),
    ('AB2-210', 'Audio System'),
    ('AB2-210', 'Air Conditioning'),
    ('AB2-210', 'Wi-Fi'),
    -- CCC-001
    ('CCC-001', 'Audio System'),
    ('CCC-001', 'Projector'),
    ('CCC-001', 'Air Conditioning'),
    ('CCC-001', 'Wi-Fi'),
    -- CCC-102
    ('CCC-102', 'Audio System'),
    ('CCC-102', 'Projector'),
    ('CCC-102', 'Air Conditioning'),
    ('CCC-102', 'Wi-Fi'),
    -- SAC-105
    ('SAC-105', 'Audio System'),
    ('SAC-105', 'Air Conditioning'),
    ('SAC-105', 'Wi-Fi'),
    -- SAC-202
    ('SAC-202', 'Audio System'),
    ('SAC-202', 'Air Conditioning'),
    ('SAC-202', 'Wi-Fi'),
    -- INNOV-101
    ('INNOV-101', 'Computers'),
    ('INNOV-101', 'Whiteboard'),
    ('INNOV-101', 'Wi-Fi'),
    ('INNOV-101', 'Projector'),
    ('INNOV-101', 'Air Conditioning'),
    -- INNOV-203
    ('INNOV-203', 'Whiteboard'),
    ('INNOV-203', 'Wi-Fi'),
    ('INNOV-203', 'Projector'),
    ('INNOV-203', 'Air Conditioning')
)
INSERT INTO public.space_facilities (space_id, facility_id)
SELECT s.id, f.id
FROM mapping AS m
JOIN public.spaces AS s ON s.code = m.space_code
JOIN public.facilities AS f ON f.name = m.facility_name
ON CONFLICT (space_id, facility_id) DO NOTHING;

COMMIT;
