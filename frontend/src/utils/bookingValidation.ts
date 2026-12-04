import type {
  AllowedAttachmentExtension,
  AllowedAttachmentMimeType,
  BookingFormErrors,
  BookingFormValues,
  BookingPolicy,
} from '@/types/booking';
import type { CampusSpace } from '@/types/space';
import {
  getCampusDateString,
  isValidCommittedCampusDate,
} from '@/utils/bookingAvailability';

export const MAX_PERMISSION_LETTER_FILE_SIZE_MB = 5;
export const MAX_PERMISSION_LETTER_FILE_SIZE_BYTES =
  MAX_PERMISSION_LETTER_FILE_SIZE_MB * 1024 * 1024;
export const MAX_ATTACHMENT_FILENAME_LENGTH = 255;

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set<AllowedAttachmentMimeType>([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

export const EXPECTED_MIME_BY_EXTENSION: Record<
  AllowedAttachmentExtension,
  AllowedAttachmentMimeType
> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;

export type AttachmentValidationFailureCode =
  | 'INVALID_FILENAME'
  | 'EMPTY_FILE'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FILE_TYPE'
  | 'VALIDATION_ERROR';

export interface ValidatedPermissionLetterMetadata {
  valid: true;
  normalizedFilename: string;
  extension: AllowedAttachmentExtension;
  mimeType: AllowedAttachmentMimeType;
  fileSize: number;
}

export interface InvalidPermissionLetterMetadata {
  valid: false;
  errorCode: AttachmentValidationFailureCode;
  error: string;
}

export type PermissionLetterValidationResult =
  | ValidatedPermissionLetterMetadata
  | InvalidPermissionLetterMetadata;

/**
 * Formats a Date into campus local YYYY-MM-DD (Asia/Kolkata) for date input comparison.
 */
export function getLocalTodayDateString(now: Date = new Date()): string {
  return getCampusDateString(now);
}

export const getCampusTodayDateString = getLocalTodayDateString;

/**
 * Validates and extracts a safe permission-letter filename and normalized extension.
 * Rejects empty names, directory traversal, path separators, control characters,
 * missing basename stems, and unsupported extensions.
 */
export function validatePermissionLetterFilename(filename: string):
  | {
      valid: true;
      normalizedFilename: string;
      extension: AllowedAttachmentExtension;
    }
  | InvalidPermissionLetterMetadata {
  if (typeof filename !== 'string') {
    return {
      valid: false,
      errorCode: 'INVALID_FILENAME',
      error: 'A valid attachment filename is required.',
    };
  }

  const normalizedFilename = filename.trim();
  if (!normalizedFilename) {
    return {
      valid: false,
      errorCode: 'INVALID_FILENAME',
      error: 'Attachment filename cannot be empty.',
    };
  }

  if (normalizedFilename.length > MAX_ATTACHMENT_FILENAME_LENGTH) {
    return {
      valid: false,
      errorCode: 'INVALID_FILENAME',
      error: `Attachment filename must not exceed ${MAX_ATTACHMENT_FILENAME_LENGTH} characters.`,
    };
  }

  if (
    normalizedFilename === '.' ||
    normalizedFilename === '..' ||
    normalizedFilename.includes('/') ||
    normalizedFilename.includes('\\') ||
    normalizedFilename.includes('..') ||
    CONTROL_CHARS_REGEX.test(normalizedFilename)
  ) {
    return {
      valid: false,
      errorCode: 'INVALID_FILENAME',
      error: 'Attachment filename contains invalid path characters.',
    };
  }

  const lastDotIndex = normalizedFilename.lastIndexOf('.');
  if (lastDotIndex <= 0) {
    return {
      valid: false,
      errorCode: 'INVALID_FILENAME',
      error:
        'Attachment filename must include a file name and a .pdf, .jpg, .jpeg, or .png extension.',
    };
  }

  const stem = normalizedFilename.slice(0, lastDotIndex).trim();
  if (!stem) {
    return {
      valid: false,
      errorCode: 'INVALID_FILENAME',
      error: 'Attachment filename must include a valid base name.',
    };
  }

  const rawExtension = normalizedFilename.slice(lastDotIndex + 1).toLowerCase();
  if (
    rawExtension !== 'pdf' &&
    rawExtension !== 'jpg' &&
    rawExtension !== 'jpeg' &&
    rawExtension !== 'png'
  ) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_FILE_TYPE',
      error:
        'Unsupported file format. Please upload a PDF, JPG, JPEG, or PNG file.',
    };
  }

  return {
    valid: true,
    normalizedFilename,
    extension: rawExtension,
  };
}

/**
 * Inspects file header magic bytes to determine the true format for PDF, JPEG, or PNG.
 */
export function detectAttachmentMimeFromHeader(
  bytes: Uint8Array,
): AllowedAttachmentMimeType | null {
  // PDF: "%PDF-"
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  // JPEG: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  return null;
}

/**
 * Validates permission-letter filename, size (non-empty and <= 5 MB), declared MIME type,
 * and strict extension-to-MIME consistency synchronously.
 */
export function validatePermissionLetterFileDetailed(
  file: File,
  maxFileSizeMb: number = MAX_PERMISSION_LETTER_FILE_SIZE_MB,
): PermissionLetterValidationResult {
  if (!file || typeof file !== 'object') {
    return {
      valid: false,
      errorCode: 'VALIDATION_ERROR',
      error: 'A valid permission letter file is required.',
    };
  }

  const filenameCheck = validatePermissionLetterFilename(file.name);
  if (!filenameCheck.valid) {
    return filenameCheck;
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      errorCode: 'EMPTY_FILE',
      error: 'Selected file is empty. Please choose a valid document.',
    };
  }

  const effectiveLimitMb =
    Number.isFinite(maxFileSizeMb) && maxFileSizeMb > 0
      ? Math.min(maxFileSizeMb, MAX_PERMISSION_LETTER_FILE_SIZE_MB)
      : MAX_PERMISSION_LETTER_FILE_SIZE_MB;
  const maxBytes = effectiveLimitMb * 1024 * 1024;

  if (file.size > maxBytes) {
    return {
      valid: false,
      errorCode: 'FILE_TOO_LARGE',
      error: `File size exceeds the ${effectiveLimitMb} MB limit.`,
    };
  }

  const normalizedMime =
    typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';

  if (
    !normalizedMime ||
    !ALLOWED_ATTACHMENT_MIME_TYPES.has(normalizedMime as AllowedAttachmentMimeType)
  ) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_FILE_TYPE',
      error:
        'Unsupported or unrecognized file MIME type. Allowed formats are PDF, JPG, JPEG, and PNG.',
    };
  }

  const expectedMime = EXPECTED_MIME_BY_EXTENSION[filenameCheck.extension];
  if (expectedMime !== normalizedMime) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_FILE_TYPE',
      error:
        'File extension does not match its declared MIME type. Please upload a valid PDF, JPG, JPEG, or PNG file.',
    };
  }

  return {
    valid: true,
    normalizedFilename: filenameCheck.normalizedFilename,
    extension: filenameCheck.extension,
    mimeType: normalizedMime as AllowedAttachmentMimeType,
    fileSize: file.size,
  };
}

/**
 * Validates permission letter file type (PDF, JPG, JPEG, PNG) and max size.
 */
export function validatePermissionLetterFile(
  file: File,
  maxFileSizeMb: number = MAX_PERMISSION_LETTER_FILE_SIZE_MB,
): string | null {
  const result = validatePermissionLetterFileDetailed(file, maxFileSizeMb);
  return result.valid ? null : result.error;
}

/**
 * Deeply validates a permission letter by verifying metadata AND inspecting actual binary header bytes.
 */
export async function inspectPermissionLetterContent(
  file: File,
  maxFileSizeMb: number = MAX_PERMISSION_LETTER_FILE_SIZE_MB,
): Promise<PermissionLetterValidationResult> {
  const metadataCheck = validatePermissionLetterFileDetailed(file, maxFileSizeMb);
  if (!metadataCheck.valid) {
    return metadataCheck;
  }

  let headerBytes: Uint8Array;
  try {
    const headerBuffer = await file.slice(0, 16).arrayBuffer();
    headerBytes = new Uint8Array(headerBuffer);
  } catch {
    return {
      valid: false,
      errorCode: 'VALIDATION_ERROR',
      error: 'Unable to read the selected file. Please choose the file again.',
    };
  }

  const detectedMime = detectAttachmentMimeFromHeader(headerBytes);
  if (!detectedMime) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_FILE_TYPE',
      error:
        'File contents are not a valid PDF, JPG, JPEG, or PNG document.',
    };
  }

  if (detectedMime !== metadataCheck.mimeType) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_FILE_TYPE',
      error:
        'File contents do not match the selected file extension or MIME type.',
    };
  }

  return metadataCheck;
}

/**
 * Validates all booking request form inputs against space capacity and booking policy rules.
 */
export function validateBookingForm(
  values: BookingFormValues,
  space: CampusSpace,
  policy: BookingPolicy,
  todayDateStr: string = getLocalTodayDateString(),
): BookingFormErrors {
  const errors: BookingFormErrors = {};

  if (!values.bookingDate) {
    errors.bookingDate = 'Please select a booking date.';
  } else if (!isValidCommittedCampusDate(values.bookingDate)) {
    errors.bookingDate = 'Please enter a complete valid booking date.';
  } else if (values.bookingDate < todayDateStr) {
    errors.bookingDate = 'Booking date cannot be in the past.';
  }

  if (!values.startTime) {
    errors.startTime = 'Please select a start time.';
  }

  if (!values.endTime) {
    errors.endTime = 'Please select an end time.';
  } else if (values.startTime && values.endTime === values.startTime) {
    errors.endTime = 'End time must be different from start time.';
  }

  const trimmedCount = values.participantCount.trim();
  const parsedCount = Number(trimmedCount);
  if (!trimmedCount) {
    errors.participantCount = 'Please enter the expected number of participants.';
  } else if (!Number.isInteger(parsedCount) || parsedCount < 1) {
    errors.participantCount = 'Participant count must be at least 1.';
  } else if (parsedCount > space.capacity) {
    errors.participantCount = `Participant count cannot exceed the maximum capacity of ${space.capacity} seats.`;
  }

  if (!values.purpose) {
    errors.purpose = 'Please select a purpose for this booking.';
  } else if (values.purpose.trim().length > 120) {
    errors.purpose = 'Booking purpose must not exceed 120 characters.';
  } else if (values.purpose === 'Other') {
    const trimmedCustom = values.customPurpose.trim();
    if (!trimmedCustom) {
      errors.customPurpose = 'Please specify your booking purpose.';
    } else if (trimmedCustom.length > 200) {
      errors.customPurpose = 'Custom purpose must not exceed 200 characters.';
    }
  }

  if (values.additionalNotes.trim().length > 1000) {
    errors.additionalNotes = 'Additional notes must not exceed 1000 characters.';
  }

  if (values.permissionLetterFile) {
    const fileError = validatePermissionLetterFile(
      values.permissionLetterFile,
      policy.maxFileSizeMb,
    );
    if (fileError) {
      errors.permissionLetterFile = fileError;
    }
  } else if (policy.requiresPermissionLetter) {
    errors.permissionLetterFile =
      'A signed permission letter (PDF, JPG, JPEG, or PNG) is required for this space.';
  }

  return errors;
}
