import type { BookingPolicy, BookingPurposeOption } from '@/types/booking';
import type { CampusSpace, DiscoveryCategoryName } from '@/types/space';

/**
 * Purpose dropdown options presented on the booking request form.
 */
export const BOOKING_PURPOSE_OPTIONS: BookingPurposeOption[] = [
  'Academic Lecture',
  'Project Discussion',
  'Group Study',
  'Departmental Meeting',
  'Workshop',
  'Seminar',
  'Club Activity',
  'Cultural Activity',
  'Other',
];

const MAX_PERMISSION_FILE_SIZE_MB = 5;

/**
 * Mock category-level booking policies.
 * Separated from UI components so future Supabase space policies can replace this lookup cleanly.
 */
const CATEGORY_BOOKING_POLICIES: Record<DiscoveryCategoryName, BookingPolicy> = {
  Classrooms: {
    bookingType: 'Direct',
    requiresApproval: false,
    requiresPermissionLetter: false,
    instructions: [
      'Eligible for direct booking with immediate Confirmed status.',
      'Ensure seating and projection equipment are restored after use.',
      'Permission letter is optional unless hosting an external guest event.',
    ],
    maxFileSizeMb: MAX_PERMISSION_FILE_SIZE_MB,
  },
  'Library & Reading Rooms': {
    bookingType: 'Direct',
    requiresApproval: false,
    requiresPermissionLetter: false,
    instructions: [
      'Direct reservation confirmed immediately for study and academic prep.',
      'Observe library quiet-zone etiquette during your reserved slot.',
    ],
    maxFileSizeMb: MAX_PERMISSION_FILE_SIZE_MB,
  },
  'Project & Innovation Spaces': {
    bookingType: 'Direct',
    requiresApproval: false,
    requiresPermissionLetter: false,
    instructions: [
      'Direct reservation available for student project and ideation teams.',
      'Clean workbenches and whiteboards before vacating the room.',
    ],
    maxFileSizeMb: MAX_PERMISSION_FILE_SIZE_MB,
  },
  Laboratories: {
    bookingType: 'Approval Required',
    requiresApproval: true,
    requiresPermissionLetter: true,
    approvalAuthority: 'HOD',
    instructions: [
      'Obtain a signed permission letter from your faculty mentor or Head of Department (HOD).',
      'Upload the signed letter for verification by the Campus Administrator.',
      'Submitted requests receive Pending Approval status until reviewed.',
    ],
    maxFileSizeMb: MAX_PERMISSION_FILE_SIZE_MB,
  },
  'Seminar Rooms': {
    bookingType: 'Approval Required',
    requiresApproval: true,
    requiresPermissionLetter: true,
    approvalAuthority: 'HOD',
    instructions: [
      'Obtain departmental (HOD) approval and upload the signed event permission letter (PDF, JPG, or PNG).',
      'The Campus Administrator verifies uploaded documents before confirming reservations.',
    ],
    maxFileSizeMb: MAX_PERMISSION_FILE_SIZE_MB,
  },
  'Activity Rooms': {
    bookingType: 'Approval Required',
    requiresApproval: true,
    requiresPermissionLetter: false,
    approvalAuthority: 'Faculty Coordinator',
    instructions: [
      'Reviewed by the Campus Administrator (institutional signatory: Faculty Coordinator).',
      'Supporting permission letters are optional for standard club rehearsals.',
    ],
    maxFileSizeMb: MAX_PERMISSION_FILE_SIZE_MB,
  },
  Auditorium: {
    bookingType: 'Approval Required',
    requiresApproval: true,
    requiresPermissionLetter: true,
    approvalAuthority: 'Principal / Registrar',
    instructions: [
      'Obtain a signed official permission letter from the Principal / Registrar and upload it before submission.',
      'The Campus Administrator verifies your uploaded document prior to confirmation.',
      'Allow setup and AV sound-check time within your requested slot.',
    ],
    maxFileSizeMb: MAX_PERMISSION_FILE_SIZE_MB,
  },
};

/**
 * Space-specific policy overrides demonstrating fine-grained per-space configuration.
 */
const SPACE_POLICY_OVERRIDES: Partial<Record<string, Partial<BookingPolicy>>> = {
  'space-lh-201': {
    bookingType: 'Approval Required',
    requiresApproval: true,
    requiresPermissionLetter: false,
    approvalAuthority: 'Faculty Coordinator',
    instructions: [
      'Reviewed by the Campus Administrator (institutional signatory: Faculty Coordinator).',
      'Supporting permission letter is optional for academic sessions.',
    ],
  },
};

/**
 * Resolves the effective booking policy for a given campus space.
 * Prefers authoritative Supabase policy columns when present, while preserving
 * UI instructions and fallback category rules for mock/legacy space objects.
 */
export function getSpaceBookingPolicy(space: CampusSpace): BookingPolicy {
  const basePolicy = CATEGORY_BOOKING_POLICIES[space.category];
  const override = SPACE_POLICY_OVERRIDES[space.id];
  const fallbackPolicy: BookingPolicy = override
    ? { ...basePolicy, ...override }
    : basePolicy;

  if (!space.bookingType) {
    return fallbackPolicy;
  }

  const requiresApproval = space.bookingType === 'Approval Required';
  const requiresPermissionLetter =
    space.requiresPermissionLetter ?? fallbackPolicy.requiresPermissionLetter;
  const approvalAuthority = requiresApproval
    ? (space.responsibleAuthority ?? fallbackPolicy.approvalAuthority)
    : undefined;

  const instructions =
    fallbackPolicy.bookingType === space.bookingType &&
    fallbackPolicy.requiresPermissionLetter === requiresPermissionLetter &&
    fallbackPolicy.approvalAuthority === approvalAuthority
      ? fallbackPolicy.instructions
      : [
          requiresApproval
            ? `Reviewed by the Campus Administrator${approvalAuthority ? ` (signatory: ${approvalAuthority})` : ''} before confirmation.`
            : 'Eligible for direct booking with immediate Confirmed status.',
          requiresPermissionLetter
            ? 'A signed permission letter (PDF, JPG, or PNG) is required before submission.'
            : 'Permission letter upload is optional for standard requests.',
        ];

  return {
    bookingType: space.bookingType,
    requiresApproval,
    requiresPermissionLetter,
    ...(approvalAuthority ? { approvalAuthority } : {}),
    instructions,
    maxFileSizeMb: fallbackPolicy.maxFileSizeMb,
  };
}
