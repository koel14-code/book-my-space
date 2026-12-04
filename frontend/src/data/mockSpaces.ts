import {
  BookOpen,
  Cpu,
  GraduationCap,
  Lightbulb,
  Mic2,
  Music,
} from 'lucide-react';
import type {
  AvailabilityFilter,
  CampusSpace,
  DiscoveryCategoryName,
  FacilityOption,
  SpaceCategoryItem,
  SpaceStatus,
} from '@/types/space';

/**
 * All availability and approval badge variants showcased in Phase 02.
 */
export const allStatusVariants: SpaceStatus[] = [
  'Available',
  'Occupied',
  'Pending',
  'Approved',
  'Rejected',
  'Under Maintenance',
];

/**
 * Discovery category filter options for Phase 03.
 */
export const discoveryCategories: DiscoveryCategoryName[] = [
  'Classrooms',
  'Laboratories',
  'Library & Reading Rooms',
  'Seminar Rooms',
  'Auditorium',
  'Activity Rooms',
  'Project & Innovation Spaces',
];

/**
 * Availability filter options for Space Discovery.
 */
export const availabilityOptions: AvailabilityFilter[] = [
  'All',
  'Available',
  'Occupied',
  'Under Maintenance',
];

/**
 * Standard facility filter options for Space Discovery.
 */
export const facilityOptions: FacilityOption[] = [
  'Air Conditioning',
  'Projector',
  'Wi-Fi',
  'Whiteboard',
  'Computers',
  'Audio System',
];

/**
 * Capacity preset options for minimum capacity filtering.
 */
export const capacityOptions: { label: string; value: number }[] = [
  { label: 'Any capacity', value: 0 },
  { label: '15+ seats', value: 15 },
  { label: '30+ seats', value: 30 },
  { label: '50+ seats', value: 50 },
  { label: '80+ seats', value: 80 },
  { label: '150+ seats', value: 150 },
  { label: '300+ seats', value: 300 },
];

/**
 * Sample high-level campus space categories for UI preview purposes.
 */
export const sampleCategories: SpaceCategoryItem[] = [
  {
    id: 'cat-academic',
    name: 'Academic',
    description: 'Classrooms, lecture halls, and seminar rooms for coursework.',
    icon: GraduationCap,
    itemCount: 5,
  },
  {
    id: 'cat-study',
    name: 'Study',
    description: 'Quiet reading rooms, library zones, and group study pods.',
    icon: BookOpen,
    itemCount: 2,
  },
  {
    id: 'cat-events',
    name: 'Events',
    description: 'Auditoriums and conference halls for talks and symposiums.',
    icon: Mic2,
    itemCount: 2,
  },
  {
    id: 'cat-activities',
    name: 'Activities',
    description: 'Music, dance, and student club rehearsal spaces.',
    icon: Music,
    itemCount: 2,
  },
  {
    id: 'cat-technical',
    name: 'Technical',
    description: 'Computer labs, science labs, and testing facilities.',
    icon: Cpu,
    itemCount: 3,
  },
  {
    id: 'cat-projects',
    name: 'Projects',
    description: 'Innovation hubs and capstone project development rooms.',
    icon: Lightbulb,
    itemCount: 2,
  },
];

/**
 * Realistic campus spaces dataset for Space Discovery, Details, and Preview (mock data only).
 */
export const sampleSpaces: CampusSpace[] = [
  {
    id: 'space-lh-201',
    name: 'Lecture Hall 201',
    code: 'AB1-201',
    category: 'Classrooms',
    broadCategory: 'Academic',
    building: 'Academic Block A',
    floor: '2nd Floor',
    capacity: 120,
    facilities: ['Projector', 'Audio System', 'Whiteboard', 'Air Conditioning', 'Wi-Fi'],
    status: 'Available',
    description:
      'Tiered main lecture hall designed for large undergraduate classes, guest talks, and academic workshops with dual projection screens and acoustic paneling.',
    permittedActivities: [
      'Regular & Extra Lectures',
      'Departmental Workshops',
      'Academic Guest Talks',
      'Orientation Sessions',
    ],
  },
  {
    id: 'space-cr-108',
    name: 'Smart Classroom 108',
    code: 'AB1-108',
    category: 'Classrooms',
    broadCategory: 'Academic',
    building: 'Academic Block A',
    floor: '1st Floor',
    capacity: 60,
    facilities: ['Projector', 'Whiteboard', 'Wi-Fi', 'Air Conditioning'],
    status: 'Available',
    description:
      'Bright interactive classroom equipped with modular seating, ceiling-mounted HD projection, and dual magnetic whiteboards for collaborative coursework.',
    permittedActivities: [
      'Classroom Instruction',
      'Group Tutorials',
      'Student Club Meetings',
      'Study Circles',
    ],
  },
  {
    id: 'space-cr-305',
    name: 'Tutorial Classroom 305',
    code: 'AB2-305',
    category: 'Classrooms',
    broadCategory: 'Academic',
    building: 'Academic Block B',
    floor: '3rd Floor',
    capacity: 40,
    facilities: ['Whiteboard', 'Wi-Fi', 'Projector'],
    status: 'Occupied',
    description:
      'Compact tutorial room tailored for small-cohort instruction, problem-solving sessions, and faculty office-hour workshops.',
    permittedActivities: [
      'Tutorial Sessions',
      'Quiz & Review Classes',
      'Academic Mentoring',
    ],
  },
  {
    id: 'space-cs-lab-03',
    name: 'Systems & Cloud Computer Lab',
    code: 'TECH-303',
    category: 'Laboratories',
    broadCategory: 'Technical',
    building: 'Technology Wing',
    floor: '3rd Floor',
    capacity: 60,
    facilities: ['Computers', 'Wi-Fi', 'Projector', 'Air Conditioning', 'Whiteboard'],
    status: 'Occupied',
    description:
      'High-performance computing laboratory outfitted with 60 dual-monitor Linux/Windows workstations, high-speed wired and wireless networking, and instructor projection.',
    permittedActivities: [
      'Programming Labs',
      'Hackathon Prep',
      'Technical Bootcamps',
      'Practical Assessments',
    ],
  },
  {
    id: 'space-ai-lab-02',
    name: 'Data Science & AI Computer Lab',
    code: 'TECH-204',
    category: 'Laboratories',
    broadCategory: 'Technical',
    building: 'Technology Wing',
    floor: '2nd Floor',
    capacity: 45,
    facilities: ['Computers', 'Wi-Fi', 'Air Conditioning', 'Projector', 'Whiteboard'],
    status: 'Available',
    description:
      'GPU-enabled computing lab supporting machine learning coursework, data visualization workshops, and senior technical training sessions.',
    permittedActivities: [
      'Coding Workshops',
      'Data Analytics Sessions',
      'Research Computing',
      'Technical Club Clinics',
    ],
  },
  {
    id: 'space-sci-chem-102',
    name: 'Applied Chemistry & Materials Lab',
    code: 'SCI-102',
    category: 'Laboratories',
    broadCategory: 'Technical',
    building: 'Science & Research Block',
    floor: '1st Floor',
    capacity: 32,
    facilities: ['Whiteboard', 'Wi-Fi', 'Air Conditioning'],
    status: 'Available',
    description:
      'Ventilated science laboratory featuring chemical fume hoods, analytical benches, safety wash stations, and digital measurement displays.',
    permittedActivities: [
      'Supervised Science Practicals',
      'Faculty Research Demos',
      'Safety-Cleared Lab Testing',
    ],
  },
  {
    id: 'space-lib-rr2',
    name: 'Quiet Reading Room B',
    code: 'LIB-208',
    category: 'Library & Reading Rooms',
    broadCategory: 'Study',
    building: 'Central Library',
    floor: '2nd Floor',
    capacity: 32,
    facilities: ['Wi-Fi', 'Air Conditioning'],
    status: 'Under Maintenance',
    description:
      'Dedicated silent study hall with individual power-equipped carrels, ergonomic task lighting, and distraction-free acoustic insulation.',
    permittedActivities: [
      'Individual Quiet Study',
      'Exam Preparation',
      'Thesis Writing',
    ],
  },
  {
    id: 'space-lib-gd1',
    name: 'Library Group Study Pod 1',
    code: 'LIB-112',
    category: 'Library & Reading Rooms',
    broadCategory: 'Study',
    building: 'Central Library',
    floor: '1st Floor',
    capacity: 16,
    facilities: ['Whiteboard', 'Wi-Fi', 'Air Conditioning', 'Projector'],
    status: 'Available',
    description:
      'Glass-enclosed collaborative library room ideal for group assignments, presentation rehearsals, and peer study groups.',
    permittedActivities: [
      'Group Study Sessions',
      'Presentation Rehearsals',
      'Peer Tutoring',
    ],
  },
  {
    id: 'space-sem-104',
    name: 'Executive Seminar Room',
    code: 'MGMT-104',
    category: 'Seminar Rooms',
    broadCategory: 'Academic',
    building: 'Management Block',
    floor: '1st Floor',
    capacity: 40,
    facilities: ['Projector', 'Audio System', 'Wi-Fi', 'Air Conditioning', 'Whiteboard'],
    status: 'Available',
    description:
      'Boardroom-style seminar room with wireless screen casting, conference microphones, and flexible U-shape or cluster table layouts.',
    permittedActivities: [
      'Departmental Seminars',
      'Faculty Committee Meetings',
      'Viva & Thesis Defenses',
      'Industry Guest Panels',
    ],
  },
  {
    id: 'space-sem-210',
    name: 'Engineering Colloquium Hall',
    code: 'AB2-210',
    category: 'Seminar Rooms',
    broadCategory: 'Academic',
    building: 'Academic Block B',
    floor: '2nd Floor',
    capacity: 75,
    facilities: ['Projector', 'Audio System', 'Air Conditioning', 'Wi-Fi'],
    status: 'Occupied',
    description:
      'Mid-sized seminar hall designed for symposiums, technical paper presentations, and inter-departmental colloquia.',
    permittedActivities: [
      'Technical Colloquia',
      'Paper Presentations',
      'Placement Briefings',
    ],
  },
  {
    id: 'space-aud-01',
    name: 'Main Campus Auditorium',
    code: 'CCC-001',
    category: 'Auditorium',
    broadCategory: 'Events',
    building: 'Cultural Complex',
    floor: 'Ground Floor',
    capacity: 450,
    facilities: ['Audio System', 'Projector', 'Air Conditioning', 'Wi-Fi'],
    status: 'Available',
    description:
      'Flagship institutional auditorium featuring theatrical stage lighting, line-array concert acoustics, backstage green rooms, and accessible seating.',
    permittedActivities: [
      'Annual Convocations',
      'Cultural Festivals',
      'Keynote Conferences',
      'Inter-College Events',
    ],
  },
  {
    id: 'space-aud-02',
    name: 'Mini Auditorium & Amphitheater',
    code: 'CCC-102',
    category: 'Auditorium',
    broadCategory: 'Events',
    building: 'Cultural Complex',
    floor: '1st Floor',
    capacity: 180,
    facilities: ['Audio System', 'Projector', 'Air Conditioning', 'Wi-Fi'],
    status: 'Under Maintenance',
    description:
      'Medium-capacity auditorium suited for film screenings, debate finals, orientation briefings, and student town halls.',
    permittedActivities: [
      'Debate & Quiz Finals',
      'Film Club Screenings',
      'Departmental Orientations',
    ],
  },
  {
    id: 'space-act-05',
    name: 'Performing Arts & Dance Studio',
    code: 'SAC-105',
    category: 'Activity Rooms',
    broadCategory: 'Activities',
    building: 'Student Activity Center',
    floor: '1st Floor',
    capacity: 35,
    facilities: ['Audio System', 'Air Conditioning', 'Wi-Fi'],
    status: 'Available',
    description:
      'Sprung-floor rehearsal studio fitted with full-length wall mirrors, acoustic dampening panels, and a Bluetooth/XLR sound system.',
    permittedActivities: [
      'Dance Rehearsals',
      'Drama & Theatre Practice',
      'Cultural Club Workshops',
    ],
  },
  {
    id: 'space-act-08',
    name: 'Music & Acoustic Practice Room',
    code: 'SAC-202',
    category: 'Activity Rooms',
    broadCategory: 'Activities',
    building: 'Student Activity Center',
    floor: '2nd Floor',
    capacity: 20,
    facilities: ['Audio System', 'Air Conditioning', 'Wi-Fi'],
    status: 'Occupied',
    description:
      'Sound-isolated music studio equipped with PA monitors, mixer console, microphone stands, and ensemble rehearsal seating.',
    permittedActivities: [
      'Band & Choir Practice',
      'Music Club Jam Sessions',
      'Event Audio Prep',
    ],
  },
  {
    id: 'space-proj-01',
    name: 'Campus Makerspace & Innovation Hub',
    code: 'INNOV-101',
    category: 'Project & Innovation Spaces',
    broadCategory: 'Projects',
    building: 'Innovation Center',
    floor: '1st Floor',
    capacity: 30,
    facilities: ['Computers', 'Whiteboard', 'Wi-Fi', 'Projector', 'Air Conditioning'],
    status: 'Available',
    description:
      'Open-plan prototyping and hardware-software co-working lab with collaborative workbenches, CAD workstations, and sprint whiteboards.',
    permittedActivities: [
      'Capstone Project Builds',
      'Startup & Design Sprints',
      'Robotics Prototyping',
      'Hackathon Team Work',
    ],
  },
  {
    id: 'space-proj-02',
    name: 'Design Thinking & Ideation Studio',
    code: 'INNOV-203',
    category: 'Project & Innovation Spaces',
    broadCategory: 'Projects',
    building: 'Innovation Center',
    floor: '2nd Floor',
    capacity: 24,
    facilities: ['Whiteboard', 'Wi-Fi', 'Projector', 'Air Conditioning'],
    status: 'Available',
    description:
      'Flexible ideation room with rolling glass whiteboards, modular lounge tables, and wireless display sharing for interdisciplinary teams.',
    permittedActivities: [
      'Design Thinking Workshops',
      'Project Pitch Rehearsals',
      'Interdisciplinary Team Meetings',
    ],
  },
];
