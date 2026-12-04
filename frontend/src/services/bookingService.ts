import {
  cleanupFailedBookingAttachment,
  isValidPermissionLetterStoragePath,
  uploadPermissionLetter,
} from '@/services/attachmentService';
import { getSupabaseClient } from '@/services/supabase';
import type {
  AllowedAttachmentMimeType,
  ApprovalAuthority,
  ApprovalDecision,
  ApprovalHistoryEntry,
  BookingAttachmentRecord,
  BookingPurposeOption,
  BookingRecord,
  BookingServiceErrorCode,
  BookingStatus,
  CreateBookingInput,
  MaintenanceWindowBlock,
  ReviewBookingInput,
  ReviewerAuthority,
  ScheduleBlockType,
  SpaceAvailabilitySlot,
  SpaceScheduleBlock,
  SpacesWindowAvailabilityItem,
  SpacesWindowConflictType,
} from '@/types/booking';
import type { DiscoveryCategoryName } from '@/types/space';
import {
  getCampusDayStartMs,
  parseTimeToMinutes,
} from '@/utils/bookingAvailability';
import { isApprovalAuthorityRole } from '@/utils/bookingEligibility';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RawJoinedSpaceRow {
  id: string;
  slug: string | null;
  name: string;
  code: string;
  category: DiscoveryCategoryName;
  building: string;
  floor: string;
}

interface RawApprovalHistoryRow {
  id: string;
  reviewer_id: string | null;
  authority: ReviewerAuthority;
  decision: ApprovalDecision;
  remarks: string | null;
  rejection_reason: string | null;
  decided_at: string;
}

interface RawBookingAttachmentRow {
  id: string;
  booking_id: string;
  original_filename: string;
  storage_path: string;
  file_type: AllowedAttachmentMimeType;
  file_size: number;
  uploaded_at: string;
}

interface RawBookingTableRow {
  id: string;
  reference_code: string;
  space_id: string;
  user_id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  participant_count: number;
  purpose: string;
  custom_purpose: string | null;
  additional_notes: string | null;
  status: BookingStatus;
  approval_authority: ApprovalAuthority | null;
  reviewed_by: string | null;
  reviewed_by_authority: ReviewerAuthority | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  created_at: string;
  spaces: RawJoinedSpaceRow | RawJoinedSpaceRow[] | null;
  approval_history: RawApprovalHistoryRow[] | null;
  booking_attachments?:
    | RawBookingAttachmentRow[]
    | RawBookingAttachmentRow
    | null;
}

interface RawBookingRpcRow {
  id: string;
  reference_code: string;
  space_id: string;
  space_slug: string | null;
  space_name: string;
  space_code: string;
  space_category: DiscoveryCategoryName;
  building: string;
  floor: string;
  user_id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  participant_count: number;
  purpose: string;
  custom_purpose: string | null;
  additional_notes: string | null;
  status: BookingStatus;
  approval_authority: ApprovalAuthority | null;
  reviewed_by?: string | null;
  reviewed_by_authority?: ReviewerAuthority | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  created_at: string;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  attachment_id?: string | null;
  attachment_filename?: string | null;
  attachment_storage_path?: string | null;
  attachment_file_type?: AllowedAttachmentMimeType | null;
  attachment_file_size?: number | null;
  attachment_uploaded_at?: string | null;
}

interface RawAvailabilityRpcRow {
  space_id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: Extract<BookingStatus, 'Confirmed' | 'Pending Approval'>;
  is_own_booking: boolean;
}

interface RawScheduleRangeRpcRow {
  space_id: string;
  block_type: ScheduleBlockType;
  window_id: string | null;
  booking_date: string;
  start_time: string;
  end_time: string;
  start_at: string;
  end_at: string;
  status:
    | Extract<BookingStatus, 'Confirmed' | 'Pending Approval'>
    | 'Scheduled Maintenance';
  is_own_booking: boolean;
  maintenance_reason: string | null;
}

interface RawSpacesWindowAvailabilityRow {
  space_id: string;
  is_available: boolean;
  conflict_type: SpacesWindowConflictType;
  conflict_count: number;
}

const BOOKING_SELECT_FIELDS = `
  id,
  reference_code,
  space_id,
  user_id,
  booking_date,
  start_time,
  end_time,
  participant_count,
  purpose,
  custom_purpose,
  additional_notes,
  status,
  approval_authority,
  reviewed_by,
  reviewed_by_authority,
  reviewed_at,
  rejection_reason,
  cancelled_at,
  cancelled_by,
  created_at,
  spaces (
    id,
    slug,
    name,
    code,
    category,
    building,
    floor
  ),
  approval_history (
    id,
    reviewer_id,
    authority,
    decision,
    remarks,
    rejection_reason,
    decided_at
  ),
  booking_attachments (
    id,
    booking_id,
    original_filename,
    storage_path,
    file_type,
    file_size,
    uploaded_at
  )
`;

export class BookingServiceError extends Error {
  public readonly code: BookingServiceErrorCode;

  constructor(code: BookingServiceErrorCode, message: string) {
    super(message);
    this.name = 'BookingServiceError';
    this.code = code;
  }
}

function normalizeDbTime(timeStr: string): string {
  const match = /^(\d{2}:\d{2})/.exec(timeStr.trim());
  return match ? match[1] : timeStr;
}

function extractJoinedSpace(
  rawSpace: RawJoinedSpaceRow | RawJoinedSpaceRow[] | null,
): RawJoinedSpaceRow | null {
  if (!rawSpace) return null;
  return Array.isArray(rawSpace) ? (rawSpace[0] ?? null) : rawSpace;
}

function mapApprovalHistory(
  rows: RawApprovalHistoryRow[] | null | undefined,
): ApprovalHistoryEntry[] {
  if (!Array.isArray(rows)) return [];

  return [...rows]
    .sort((a, b) => a.decided_at.localeCompare(b.decided_at))
    .map((entry) => {
      const resolvedRemarks =
        entry.remarks ?? entry.rejection_reason ?? undefined;

      return {
        id: entry.id,
        reviewerId: entry.reviewer_id,
        decision: entry.decision,
        authority: entry.authority,
        decidedAt: entry.decided_at,
        ...(resolvedRemarks ? { remarks: resolvedRemarks } : {}),
        ...(entry.rejection_reason
          ? { rejectionReason: entry.rejection_reason }
          : {}),
      };
    });
}

function resolveDisplayPurpose(
  purpose: string,
  customPurpose: string | null,
): string {
  if (purpose === 'Other' && customPurpose?.trim()) {
    return customPurpose.trim();
  }
  return purpose;
}

function extractPrimaryAttachment(
  rawAttachment:
    | RawBookingAttachmentRow[]
    | RawBookingAttachmentRow
    | null
    | undefined,
): BookingAttachmentRecord | null {
  const row = Array.isArray(rawAttachment)
    ? (rawAttachment[0] ?? null)
    : (rawAttachment ?? null);

  if (!row) return null;

  return {
    id: row.id,
    bookingId: row.booking_id,
    originalFilename: row.original_filename,
    storagePath: row.storage_path,
    fileType: row.file_type,
    fileSize: Number(row.file_size),
    uploadedAt: row.uploaded_at,
  };
}

function mapBookingTableRow(row: RawBookingTableRow): BookingRecord {
  const space = extractJoinedSpace(row.spaces);
  const attachment = extractPrimaryAttachment(row.booking_attachments);

  return {
    id: row.reference_code,
    dbId: row.id,
    referenceCode: row.reference_code,
    spaceId: space?.slug ?? row.space_id,
    spaceDbId: row.space_id,
    spaceName: space?.name ?? 'Campus Space',
    spaceCode: space?.code ?? 'N/A',
    ...(space?.category ? { spaceCategory: space.category } : {}),
    building: space?.building ?? 'Campus',
    floor: space?.floor ?? 'N/A',
    userId: row.user_id,
    bookingDate: row.booking_date,
    startTime: normalizeDbTime(row.start_time),
    endTime: normalizeDbTime(row.end_time),
    participantCount: row.participant_count,
    purpose: resolveDisplayPurpose(row.purpose, row.custom_purpose),
    ...(row.custom_purpose ? { customPurpose: row.custom_purpose } : {}),
    ...(row.additional_notes ? { additionalNotes: row.additional_notes } : {}),
    ...(attachment
      ? {
          permissionLetterFileName: attachment.originalFilename,
          attachment,
        }
      : {}),
    status: row.status,
    ...(row.approval_authority
      ? { approvalAuthority: row.approval_authority }
      : {}),
    ...(row.reviewed_by ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.reviewed_by_authority
      ? { reviewedByAuthority: row.reviewed_by_authority }
      : {}),
    ...(row.reviewed_at ? { reviewedAt: row.reviewed_at } : {}),
    ...(row.rejection_reason ? { rejectionReason: row.rejection_reason } : {}),
    approvalHistory: mapApprovalHistory(row.approval_history),
    createdAt: row.created_at,
    ...(row.cancelled_at ? { cancelledAt: row.cancelled_at } : {}),
    ...(row.cancelled_by ? { cancelledBy: row.cancelled_by } : {}),
  };
}

function mapBookingRpcRow(row: RawBookingRpcRow): BookingRecord {
  const hasAttachment = Boolean(
    row.attachment_id &&
      row.attachment_filename &&
      row.attachment_storage_path &&
      row.attachment_file_type &&
      row.attachment_file_size !== null &&
      row.attachment_file_size !== undefined &&
      Number.isFinite(Number(row.attachment_file_size)) &&
      row.attachment_uploaded_at,
  );

  const attachment: BookingAttachmentRecord | undefined = hasAttachment
    ? {
        id: row.attachment_id!,
        bookingId: row.id,
        originalFilename: row.attachment_filename!,
        storagePath: row.attachment_storage_path!,
        fileType: row.attachment_file_type!,
        fileSize: Number(row.attachment_file_size!),
        uploadedAt: row.attachment_uploaded_at!,
      }
    : undefined;

  return {
    id: row.reference_code,
    dbId: row.id,
    referenceCode: row.reference_code,
    spaceId: row.space_slug ?? row.space_id,
    spaceDbId: row.space_id,
    spaceName: row.space_name,
    spaceCode: row.space_code,
    spaceCategory: row.space_category,
    building: row.building,
    floor: row.floor,
    userId: row.user_id,
    bookingDate: row.booking_date,
    startTime: normalizeDbTime(row.start_time),
    endTime: normalizeDbTime(row.end_time),
    participantCount: row.participant_count,
    purpose: resolveDisplayPurpose(row.purpose, row.custom_purpose),
    ...(row.custom_purpose ? { customPurpose: row.custom_purpose } : {}),
    ...(row.additional_notes ? { additionalNotes: row.additional_notes } : {}),
    ...(attachment
      ? {
          permissionLetterFileName: attachment.originalFilename,
          attachment,
        }
      : {}),
    status: row.status,
    ...(row.approval_authority
      ? { approvalAuthority: row.approval_authority }
      : {}),
    ...(row.reviewed_by ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.reviewed_by_authority
      ? { reviewedByAuthority: row.reviewed_by_authority }
      : {}),
    ...(row.reviewed_at ? { reviewedAt: row.reviewed_at } : {}),
    ...(row.rejection_reason ? { rejectionReason: row.rejection_reason } : {}),
    approvalHistory: [],
    createdAt: row.created_at,
    ...(row.cancelled_at ? { cancelledAt: row.cancelled_at } : {}),
    ...(row.cancelled_by ? { cancelledBy: row.cancelled_by } : {}),
  };
}

function mapSupabaseBookingError(error: {
  code?: string | null;
  message?: string | null;
}): BookingServiceError {
  const pgCode = error.code ?? '';
  const message = error.message ?? 'Unable to complete booking operation.';

  if (pgCode === '23P01' || message.includes('BOOKING_SLOT_CONFLICT')) {
    return new BookingServiceError(
      'SLOT_CONFLICT',
      'The selected time slot conflicts with an existing confirmed or pending booking.',
    );
  }

  if (message.includes('PERMISSION_LETTER_REQUIRED')) {
    return new BookingServiceError(
      'PERMISSION_LETTER_REQUIRED',
      'A signed permission letter (PDF, JPG, JPEG, or PNG) is required for this space.',
    );
  }

  if (message.includes('exceeds maximum space capacity')) {
    return new BookingServiceError('CAPACITY_EXCEEDED', message);
  }

  if (message.includes('MAINTENANCE_WINDOW_CONFLICT')) {
    return new BookingServiceError(
      'SPACE_UNAVAILABLE',
      message.replace(/^MAINTENANCE_WINDOW_CONFLICT:\s*/i, ''),
    );
  }

  if (
    message.includes('currently inactive') ||
    message.includes('under maintenance')
  ) {
    return new BookingServiceError('SPACE_UNAVAILABLE', message);
  }

  if (message.includes('not assigned to your authority scope')) {
    return new BookingServiceError(
      'NOT_FOUND',
      'Booking record was not found or is not assigned to your authority scope.',
    );
  }

  if (pgCode === 'P0002' || message.includes('Booking record not found')) {
    return new BookingServiceError(
      'NOT_FOUND',
      'Booking record was not found or you do not have permission to cancel it.',
    );
  }

  if (message.includes('cannot approve or reject your own')) {
    return new BookingServiceError(
      'UNAUTHORIZED',
      'You cannot approve or reject your own booking request.',
    );
  }

  if (message.includes('Only an authorized approval authority')) {
    return new BookingServiceError(
      'UNAUTHORIZED',
      'Only an authorized approval authority may review bookings.',
    );
  }

  if (
    message.includes('does not belong to the authenticated user') ||
    message.includes('Attachment storage path is invalid')
  ) {
    return new BookingServiceError(
      'UNAUTHORIZED',
      'Selected permission letter does not belong to your authenticated account.',
    );
  }

  if (
    pgCode === '23505' &&
    message.includes('already linked to another booking')
  ) {
    return new BookingServiceError(
      'VALIDATION_ERROR',
      'This uploaded permission letter is already linked to another booking.',
    );
  }

  const lowerMessage = message.toLowerCase();

  if (
    pgCode === '42501' ||
    pgCode === 'PGRST301' ||
    pgCode === 'PGRST302' ||
    message.includes('Authentication required') ||
    /\bjwt\b|jwserror|session expired/.test(lowerMessage)
  ) {
    return new BookingServiceError(
      'UNAUTHORIZED',
      'Your session has expired or is not authenticated. Please sign in again.',
    );
  }

  if (pgCode === '23514' || pgCode === '22023' || pgCode === '23503') {
    const safeValidationHints = [
      'Booking date cannot be in the past.',
      'Start time and end time are required.',
      'Start time and end time must be valid wall-clock times before 24:00.',
      'Start time and end time must define a non-zero booking duration.',
      'Cannot create booking for a start time that has already passed.',
      'Cannot create booking for a time slot that has already ended.',
      'Participant count must be at least 1.',
      'A booking purpose is required.',
      'Booking purpose must not exceed 120 characters.',
      'Custom purpose is required when purpose is Other.',
      'Custom purpose must not exceed 200 characters.',
      'Additional notes must not exceed 1000 characters.',
      'This booking has already been cancelled.',
      'Rejected bookings cannot be cancelled.',
      'Bookings whose scheduled end time has passed cannot be cancelled.',
      'This booking is not eligible for cancellation.',
      'A valid booking ID is required.',
      'Review decision must be Approved or Rejected.',
      'Review remarks must not exceed 1000 characters.',
      'A rejection reason is required when rejecting a booking.',
      'Cancelled bookings cannot be reviewed.',
      'This booking has already been approved.',
      'This booking has already been rejected.',
      'This booking is not eligible for review.',
      'Cannot approve a booking whose scheduled end time has already passed.',
      'Incomplete permission-letter attachment metadata.',
      'Attachment filename is invalid or exceeds 255 characters.',
      'Unsupported attachment format. Allowed formats are PDF, JPG, JPEG, and PNG.',
      'Attachment size must be between 1 byte and 5 MB.',
      'Attachment file extension does not match the declared MIME type.',
      'Uploaded permission letter could not be found in private storage.',
      'Uploaded permission letter metadata is missing or invalid.',
      'Stored attachment format is not allowed.',
      'Stored attachment size must be between 1 byte and 5 MB.',
      'Stored attachment MIME type does not match the file extension.',
      'Declared attachment metadata does not match the stored file metadata.',
    ];
    const matchedHint = safeValidationHints.find((hint) =>
      message.includes(hint),
    );
    return new BookingServiceError(
      'VALIDATION_ERROR',
      matchedHint ??
        'Please verify your booking details and try again.',
    );
  }

  if (
    message.toLowerCase().includes('failed to fetch') ||
    message.toLowerCase().includes('network')
  ) {
    return new BookingServiceError(
      'UNKNOWN',
      'Network error while contacting Supabase. Please check your connection and try again.',
    );
  }

  return new BookingServiceError(
    'UNKNOWN',
    'Unable to complete booking request right now. Please try again.',
  );
}

/**
 * Fetches privacy-safe active blocking slots (`Confirmed` and `Pending Approval`)
 * for a given active space via the `get_space_availability` RPC.
 */
export async function fetchSpaceAvailability(
  spaceDbId: string,
  bookingDate?: string,
): Promise<SpaceAvailabilitySlot[]> {
  const normalizedSpaceId = spaceDbId.trim();
  if (!UUID_REGEX.test(normalizedSpaceId)) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'A valid space UUID is required to check availability.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('get_space_availability', {
    p_space_id: normalizedSpaceId,
    p_booking_date: bookingDate ?? null,
  });

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  const rows = Array.isArray(data)
    ? (data as RawAvailabilityRpcRow[])
    : [];

  return rows.map((row) => ({
    spaceId: row.space_id,
    bookingDate: row.booking_date,
    startTime: normalizeDbTime(row.start_time),
    endTime: normalizeDbTime(row.end_time),
    status: row.status,
    isOwnBooking: Boolean(row.is_own_booking),
  }));
}

function normalizeDbTimestamp(rawTimestamp: string): string {
  return rawTimestamp.trim().replace(' ', 'T').slice(0, 19);
}

/**
 * Fetches privacy-safe unified blocking intervals (bookings + scheduled maintenance windows)
 * across a bounded campus date range (max 32 days inclusive) via `get_space_schedule_range`.
 */
export async function fetchSpaceScheduleRange(
  spaceDbId: string,
  startDate: string,
  endDate: string,
): Promise<SpaceScheduleBlock[]> {
  const normalizedSpaceId = spaceDbId.trim();
  if (!UUID_REGEX.test(normalizedSpaceId)) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'A valid space UUID is required to inspect the weekly schedule.',
    );
  }

  const startMs = getCampusDayStartMs(startDate);
  const endMs = getCampusDayStartMs(endDate);
  if (startMs === null || endMs === null) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'Valid YYYY-MM-DD start and end dates are required.',
    );
  }

  if (endMs < startMs) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'Schedule end date cannot be earlier than start date.',
    );
  }

  const spanDays = Math.round((endMs - startMs) / 86_400_000);
  if (spanDays > 31) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'Schedule range cannot exceed 32 days per request.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('get_space_schedule_range', {
    p_space_id: normalizedSpaceId,
    p_start_date: startDate.trim(),
    p_end_date: endDate.trim(),
  });

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  const rows = Array.isArray(data)
    ? (data as RawScheduleRangeRpcRow[])
    : [];

  return rows.map((row) => ({
    spaceId: row.space_id,
    blockType: row.block_type,
    windowId: row.window_id ?? null,
    bookingDate: row.booking_date,
    startTime: normalizeDbTime(row.start_time),
    endTime: normalizeDbTime(row.end_time),
    startAt: normalizeDbTimestamp(row.start_at),
    endAt: normalizeDbTimestamp(row.end_at),
    status: row.status,
    isOwnBooking: Boolean(row.is_own_booking),
    maintenanceReason: row.maintenance_reason ?? null,
  }));
}

/**
 * Adapts `get_space_schedule_range` blocks into `BookingRecord[]` and `MaintenanceWindowBlock[]`
 * consumed by IST daily/weekly timeline builders and validation helpers.
 */
export function mapScheduleBlocksToAvailabilityState(
  blocks: SpaceScheduleBlock[],
  spaceLookupId: string,
): {
  bookings: BookingRecord[];
  maintenanceWindows: MaintenanceWindowBlock[];
} {
  const bookings: BookingRecord[] = [];
  const maintenanceWindows: MaintenanceWindowBlock[] = [];

  blocks.forEach((block, index) => {
    if (block.blockType === 'Maintenance') {
      maintenanceWindows.push({
        id:
          block.windowId ??
          `maint-${block.startAt}-${block.endAt}-${index}`,
        spaceId: spaceLookupId,
        startAt: block.startAt,
        endAt: block.endAt,
        reason: block.maintenanceReason?.trim() || 'Scheduled maintenance',
      });
      return;
    }

    bookings.push({
      id: `slot-${block.bookingDate}-${block.startTime}-${block.endTime}-${index}`,
      spaceId: spaceLookupId,
      spaceDbId: block.spaceId,
      spaceName: '',
      spaceCode: '',
      building: '',
      floor: '',
      userId: '',
      bookingDate: block.bookingDate,
      startTime: block.startTime,
      endTime: block.endTime,
      participantCount: 1,
      purpose: '',
      status:
        block.status === 'Pending Approval' ? 'Pending Approval' : 'Confirmed',
      createdAt: '',
      isOwnBooking: block.isOwnBooking,
    });
  });

  return { bookings, maintenanceWindows };
}

/**
 * Evaluates live availability across all active campus spaces for a single
 * Asia/Kolkata date + time window in one RPC round-trip with zero PII leakage.
 */
export async function fetchSpacesAvailabilityForWindow(
  bookingDate: string,
  startTime: string,
  endTime: string,
): Promise<SpacesWindowAvailabilityItem[]> {
  if (getCampusDayStartMs(bookingDate) === null) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'A valid YYYY-MM-DD date is required.',
    );
  }

  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin === null || endMin === null || startMin === endMin) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'Start time and end time must define a non-zero booking window.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc(
    'get_spaces_availability_for_window',
    {
      p_booking_date: bookingDate.trim(),
      p_start_time: startTime.trim(),
      p_end_time: endTime.trim(),
    },
  );

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  const rows = Array.isArray(data)
    ? (data as RawSpacesWindowAvailabilityRow[])
    : [];

  return rows.map((row) => ({
    spaceId: row.space_id,
    isAvailable: Boolean(row.is_available),
    conflictType: row.conflict_type,
    conflictCount: Number(row.conflict_count ?? 0),
  }));
}

/**
 * Adapts privacy-safe availability slots into minimal BookingRecord shapes so
 * existing client timeline and overlap utilities can consume RPC output cleanly.
 */
export function mapAvailabilitySlotsToRecords(
  slots: SpaceAvailabilitySlot[],
  spaceLookupId: string,
): BookingRecord[] {
  return slots.map((slot, index) => ({
    id: `slot-${slot.bookingDate}-${slot.startTime}-${slot.endTime}-${index}`,
    spaceId: spaceLookupId,
    spaceDbId: slot.spaceId,
    spaceName: '',
    spaceCode: '',
    building: '',
    floor: '',
    userId: '',
    bookingDate: slot.bookingDate,
    startTime: slot.startTime,
    endTime: slot.endTime,
    participantCount: 1,
    purpose: '',
    status: slot.status,
    createdAt: '',
    isOwnBooking: slot.isOwnBooking,
  }));
}

/**
 * Creates a new booking exclusively through the hardened `create_booking` RPC.
 * Status, user_id, reference_code, and approval_authority are derived server-side.
 */
export async function createBooking(
  input: CreateBookingInput,
): Promise<BookingRecord> {
  const normalizedSpaceId = input.spaceId.trim();
  if (!UUID_REGEX.test(normalizedSpaceId)) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'A valid space UUID is required to submit a booking.',
    );
  }

  if (input.attachment) {
    if (!isValidPermissionLetterStoragePath(input.attachment.storagePath)) {
      throw new BookingServiceError(
        'VALIDATION_ERROR',
        'Invalid permission letter storage reference.',
      );
    }
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('create_booking', {
    p_space_id: normalizedSpaceId,
    p_booking_date: input.bookingDate,
    p_start_time: input.startTime,
    p_end_time: input.endTime,
    p_participant_count: input.participantCount,
    p_purpose: input.purpose,
    p_custom_purpose:
      input.purpose === 'Other' ? input.customPurpose?.trim() || null : null,
    p_additional_notes: input.additionalNotes?.trim() || null,
    p_attachment_path: input.attachment?.storagePath ?? null,
    p_attachment_filename: input.attachment?.originalFilename ?? null,
    p_attachment_type: input.attachment?.fileType ?? null,
    p_attachment_size: input.attachment?.fileSize ?? null,
  });

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawBookingRpcRow | undefined) ?? null)
    : (data as RawBookingRpcRow | null);

  if (!row) {
    throw new BookingServiceError(
      'UNKNOWN',
      'Booking was created but no record was returned.',
    );
  }

  return mapBookingRpcRow(row);
}

export type BookingSubmissionStage = 'uploading' | 'submitting';

export interface SubmitBookingRequestInput extends CreateBookingInput {
  userId: string;
  permissionLetterFile?: File | null;
  requiresPermissionLetter?: boolean;
  maxFileSizeMb?: number;
  purpose: BookingPurposeOption | string;
  onStageChange?: (stage: BookingSubmissionStage) => void;
  deps?: {
    uploadAttachment?: typeof uploadPermissionLetter;
    cleanupAttachment?: typeof cleanupFailedBookingAttachment;
    submitCreateBooking?: typeof createBooking;
  };
}

/**
 * Orchestrates optional/mandatory permission-letter upload followed by atomic `create_booking` RPC.
 * If upload succeeds and booking creation fails, safely cleans up only the newly uploaded unlinked
 * object while always preserving and re-throwing the original booking error.
 */
export async function submitBookingRequest(
  input: SubmitBookingRequestInput,
): Promise<BookingRecord> {
  const uploadAttachment = input.deps?.uploadAttachment ?? uploadPermissionLetter;
  const cleanupAttachment =
    input.deps?.cleanupAttachment ?? cleanupFailedBookingAttachment;
  const submitCreateBooking = input.deps?.submitCreateBooking ?? createBooking;

  if (input.requiresPermissionLetter && !input.permissionLetterFile) {
    throw new BookingServiceError(
      'PERMISSION_LETTER_REQUIRED',
      'A signed permission letter (PDF, JPG, JPEG, or PNG) is required for this space.',
    );
  }

  let uploadedAttachment: CreateBookingInput['attachment'];

  if (input.permissionLetterFile) {
    input.onStageChange?.('uploading');
    uploadedAttachment = await uploadAttachment({
      file: input.permissionLetterFile,
      userId: input.userId,
      maxFileSizeMb: input.maxFileSizeMb,
    });
  }

  input.onStageChange?.('submitting');

  try {
    return await submitCreateBooking({
      spaceId: input.spaceId,
      bookingDate: input.bookingDate,
      startTime: input.startTime,
      endTime: input.endTime,
      participantCount: input.participantCount,
      purpose: input.purpose,
      customPurpose: input.customPurpose,
      additionalNotes: input.additionalNotes,
      attachment: uploadedAttachment,
    });
  } catch (bookingError) {
    if (uploadedAttachment) {
      try {
        await cleanupAttachment({
          storagePath: uploadedAttachment.storagePath,
          userId: input.userId,
        });
      } catch {
        // Never allow cleanup failures to mask the primary booking submission error.
      }
    }
    throw bookingError;
  }
}

/**
 * Fetches bookings owned by the currently authenticated user, newest first.
 */
export async function fetchMyBookings(userId: string): Promise<BookingRecord[]> {
  const normalizedUserId = userId.trim();
  if (!UUID_REGEX.test(normalizedUserId)) {
    throw new BookingServiceError(
      'UNAUTHORIZED',
      'Authenticated user UUID is required to load bookings.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('bookings')
    .select(BOOKING_SELECT_FIELDS)
    .eq('user_id', normalizedUserId)
    .order('created_at', { ascending: false });

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  return ((data as unknown as RawBookingTableRow[] | null) ?? []).map(
    mapBookingTableRow,
  );
}

/**
 * Fetches Pending Approval bookings for the Approvals queue.
 * - `Admin` receives all Pending Approval requests across every approval-required space category.
 * - Future section authorities (`HOD`, `Librarian`, `Faculty Coordinator`, `Principal / Registrar`)
 *   receive Pending Approval requests assigned to their specific authority.
 * Direct bookings (`status = 'Confirmed'`, `approval_authority IS NULL`) are always excluded.
 * Access is enforced server-side against `public.profiles.role` via RLS.
 */
export async function fetchAuthorityBookings(
  authority: ReviewerAuthority,
): Promise<BookingRecord[]> {
  if (!isApprovalAuthorityRole(authority)) {
    throw new BookingServiceError(
      'UNAUTHORIZED',
      'Only an authorized approval authority or administrator may view the approvals queue.',
    );
  }

  const client = getSupabaseClient();
  let query = client
    .from('bookings')
    .select(BOOKING_SELECT_FIELDS)
    .eq('status', 'Pending Approval')
    .not('approval_authority', 'is', null);

  if (authority !== 'Admin') {
    query = query.eq('approval_authority', authority);
  }

  const { data, error } = await query.order('created_at', { ascending: false });

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  return ((data as unknown as RawBookingTableRow[] | null) ?? [])
    .map(mapBookingTableRow)
    .filter(
      (booking) =>
        booking.status === 'Pending Approval' &&
        Boolean(booking.approvalAuthority),
    );
}

/**
 * Fetches a single authorized booking by UUID (`id`) or BMS reference code (`reference_code`).
 * When `ownerUserId` is provided, scopes the query strictly to that owner's bookings.
 */
export async function fetchBookingById(
  idOrReference: string,
  ownerUserId?: string,
): Promise<BookingRecord | null> {
  const normalized = idOrReference.trim();
  if (!normalized) return null;

  let normalizedOwnerId: string | null = null;
  if (ownerUserId !== undefined) {
    normalizedOwnerId = ownerUserId.trim();
    if (!UUID_REGEX.test(normalizedOwnerId)) {
      throw new BookingServiceError(
        'UNAUTHORIZED',
        'Authenticated user UUID is required to load booking details.',
      );
    }
  }

  const filterColumn = UUID_REGEX.test(normalized) ? 'id' : 'reference_code';
  const client = getSupabaseClient();

  let query = client
    .from('bookings')
    .select(BOOKING_SELECT_FIELDS)
    .eq(filterColumn, normalized);

  if (normalizedOwnerId) {
    query = query.eq('user_id', normalizedOwnerId);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  if (!data) {
    return null;
  }

  return mapBookingTableRow(data as unknown as RawBookingTableRow);
}

/**
 * Cancels an eligible booking owned by the authenticated user via the `cancel_booking` RPC.
 */
export async function cancelBooking(
  bookingDbId: string,
): Promise<BookingRecord> {
  const normalizedBookingId = bookingDbId.trim();
  if (!UUID_REGEX.test(normalizedBookingId)) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'A valid booking UUID is required to cancel a reservation.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('cancel_booking', {
    p_booking_id: normalizedBookingId,
  });

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawBookingRpcRow | undefined) ?? null)
    : (data as RawBookingRpcRow | null);

  if (!row) {
    throw new BookingServiceError(
      'UNKNOWN',
      'Cancellation completed but updated booking record was not returned.',
    );
  }

  return mapBookingRpcRow(row);
}

/**
 * Approves or rejects an eligible Pending Approval booking via the `review_booking` RPC.
 * Caller role, authority assignment, self-review check, and past-slot cutoff are enforced server-side.
 */
export async function reviewBooking(
  input: ReviewBookingInput,
): Promise<BookingRecord> {
  const normalizedBookingId = input.bookingId.trim();
  if (!UUID_REGEX.test(normalizedBookingId)) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'A valid booking UUID is required to review a request.',
    );
  }

  if (input.decision !== 'Approved' && input.decision !== 'Rejected') {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'Review decision must be Approved or Rejected.',
    );
  }

  const trimmedRemarks = input.remarks?.trim() ?? '';
  if (trimmedRemarks.length > 1000) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'Review remarks must not exceed 1000 characters.',
    );
  }

  if (input.decision === 'Rejected' && !trimmedRemarks) {
    throw new BookingServiceError(
      'VALIDATION_ERROR',
      'A rejection reason is required when rejecting a booking.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('review_booking', {
    p_booking_id: normalizedBookingId,
    p_decision: input.decision,
    p_remarks: trimmedRemarks || null,
  });

  if (error) {
    throw mapSupabaseBookingError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawBookingRpcRow | undefined) ?? null)
    : (data as RawBookingRpcRow | null);

  if (!row) {
    throw new BookingServiceError(
      'UNKNOWN',
      'Review completed but updated booking record was not returned.',
    );
  }

  return mapBookingRpcRow(row);
}
