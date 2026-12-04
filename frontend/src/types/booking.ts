import type { BookingStatus } from '@/components/ui/StatusBadge';
import type { DiscoveryCategoryName } from '@/types/space';

export type { BookingStatus };

/**
 * Policy mode governing whether a space is auto-confirmed or routed for approval.
 */
export type BookingType = 'Direct' | 'Approval Required';

/**
 * Campus space-level signatory authority roles retained for section-wise routing and permission letters.
 */
export type ApprovalAuthority =
  | 'Faculty Coordinator'
  | 'HOD'
  | 'Principal / Registrar'
  | 'Librarian';

/**
 * Institutional roles permitted to review bookings (`Admin` centrally or specific section authorities).
 */
export type ReviewerAuthority = ApprovalAuthority | 'Admin';

/**
 * Decision recorded in a booking's approval audit trail.
 */
export type ApprovalDecision = 'Approved' | 'Rejected';

/**
 * Single decision event in a booking's approval history.
 */
export interface ApprovalHistoryEntry {
  id?: string;
  reviewerId?: string | null;
  decision: ApprovalDecision;
  authority: ReviewerAuthority;
  decidedAt: string;
  remarks?: string;
  rejectionReason?: string;
}

/**
 * Standardized booking purpose choices.
 */
export type BookingPurposeOption =
  | 'Academic Lecture'
  | 'Project Discussion'
  | 'Group Study'
  | 'Departmental Meeting'
  | 'Workshop'
  | 'Seminar'
  | 'Club Activity'
  | 'Cultural Activity'
  | 'Other';

/**
 * Status filter choices for the My Bookings management dashboard.
 */
export type BookingStatusFilter = 'All' | BookingStatus;

/**
 * Status filter choices for the Booking Approvals dashboard.
 */
export type ApprovalStatusFilter = 'All' | 'Pending' | 'Approved' | 'Rejected';

/**
 * Data-driven policy configuration controlling approval and permission letter rules.
 */
export interface BookingPolicy {
  bookingType: BookingType;
  requiresApproval: boolean;
  requiresPermissionLetter: boolean;
  approvalAuthority?: ApprovalAuthority;
  instructions: string[];
  maxFileSizeMb: number;
}

export type AllowedAttachmentMimeType =
  | 'application/pdf'
  | 'image/jpeg'
  | 'image/png';

export type AllowedAttachmentExtension = 'pdf' | 'jpg' | 'jpeg' | 'png';

/**
 * Validated permission-letter object stored in the private `permission-letters` bucket.
 */
export interface UploadedPermissionLetter {
  storagePath: string;
  originalFilename: string;
  fileType: AllowedAttachmentMimeType;
  fileSize: number;
}

/**
 * Attachment metadata linked to a booking via `public.booking_attachments`.
 */
export interface BookingAttachmentRecord {
  id: string;
  bookingId?: string;
  originalFilename: string;
  storagePath: string;
  fileType: AllowedAttachmentMimeType;
  fileSize: number;
  uploadedAt: string;
}

/**
 * Persisted booking record structured for localStorage and Supabase PostgreSQL persistence.
 */
export interface BookingRecord {
  id: string;
  dbId?: string;
  referenceCode?: string;
  spaceId: string;
  spaceDbId?: string;
  spaceName: string;
  spaceCode: string;
  spaceCategory?: DiscoveryCategoryName;
  building: string;
  floor: string;
  userId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  participantCount: number;
  purpose: string;
  customPurpose?: string;
  additionalNotes?: string;
  permissionLetterFileName?: string;
  attachment?: BookingAttachmentRecord;
  status: BookingStatus;
  approvalAuthority?: ApprovalAuthority;
  reviewedBy?: string;
  reviewedByAuthority?: ReviewerAuthority;
  reviewedAt?: string;
  rejectionReason?: string;
  approvalHistory?: ApprovalHistoryEntry[];
  createdAt: string;
  cancelledAt?: string;
  cancelledBy?: string;
  isOwnBooking?: boolean;
}

/**
 * Privacy-safe occupied/held slot returned by `get_space_availability` RPC.
 */
export interface SpaceAvailabilitySlot {
  spaceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: Extract<BookingStatus, 'Confirmed' | 'Pending Approval'>;
  isOwnBooking: boolean;
}

export type ScheduleBlockType = 'Booking' | 'Maintenance';

/**
 * Privacy-safe booking or maintenance block returned by `get_space_schedule_range` RPC.
 * Non-Admin callers receive `windowId: null` for maintenance windows.
 */
export interface SpaceScheduleBlock {
  spaceId: string;
  blockType: ScheduleBlockType;
  windowId: string | null;
  bookingDate: string;
  startTime: string;
  endTime: string;
  startAt: string;
  endAt: string;
  status: Extract<BookingStatus, 'Confirmed' | 'Pending Approval'> | 'Scheduled Maintenance';
  isOwnBooking: boolean;
  maintenanceReason: string | null;
}

/**
 * Normalized scheduled maintenance block in campus Asia/Kolkata (IST) wall-clock time.
 */
export interface MaintenanceWindowBlock {
  id: string;
  spaceId: string;
  startAt: string;
  endAt: string;
  reason: string;
}

export type SpacesWindowConflictType =
  | 'none'
  | 'past_slot'
  | 'space_maintenance'
  | 'scheduled_maintenance'
  | 'booking';

/**
 * Privacy-safe live availability status for a space during a requested window,
 * returned by `get_spaces_availability_for_window` RPC.
 */
export interface SpacesWindowAvailabilityItem {
  spaceId: string;
  isAvailable: boolean;
  conflictType: SpacesWindowConflictType;
  conflictCount: number;
}

/**
 * Sanitized date/time prefill payload passed from calendar or slot discovery into BookingFormPage.
 */
export interface SlotPrefill {
  spaceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
}

export interface SlotPrefillLocationState {
  slotPrefill: SlotPrefill;
}

/**
 * Payload sent to the hardened `create_booking` Supabase RPC.
 */
export interface CreateBookingInput {
  spaceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  participantCount: number;
  purpose: BookingPurposeOption | string;
  customPurpose?: string;
  additionalNotes?: string;
  attachment?: UploadedPermissionLetter;
}

/**
 * Payload sent to the hardened `review_booking` Supabase RPC.
 */
export interface ReviewBookingInput {
  bookingId: string;
  decision: ApprovalDecision;
  remarks?: string;
}

export type BookingServiceErrorCode =
  | 'SLOT_CONFLICT'
  | 'PERMISSION_LETTER_REQUIRED'
  | 'CAPACITY_EXCEEDED'
  | 'SPACE_UNAVAILABLE'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'VALIDATION_ERROR'
  | 'UNKNOWN';

/**
 * Controlled form state for the booking request workflow.
 */
export interface BookingFormValues {
  bookingDate: string;
  startTime: string;
  endTime: string;
  participantCount: string;
  purpose: BookingPurposeOption | '';
  customPurpose: string;
  additionalNotes: string;
  permissionLetterFile: File | null;
}

/**
 * Field-level validation errors for the booking request form.
 */
export type BookingFormErrors = Partial<
  Record<
    | 'bookingDate'
    | 'startTime'
    | 'endTime'
    | 'participantCount'
    | 'purpose'
    | 'customPurpose'
    | 'additionalNotes'
    | 'permissionLetterFile',
    string
  >
>;
