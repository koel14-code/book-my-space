import { getSupabaseClient } from '@/services/supabase';
import type { UserRole } from '@/types/auth';
import type {
  AllowedAttachmentExtension,
  BookingRecord,
  UploadedPermissionLetter,
} from '@/types/booking';
import { canViewBookingAttachment } from '@/utils/bookingEligibility';
import {
  inspectPermissionLetterContent,
  MAX_PERMISSION_LETTER_FILE_SIZE_MB,
  validatePermissionLetterFilename,
} from '@/utils/bookingValidation';

export const PERMISSION_LETTERS_BUCKET = 'permission-letters' as const;
export const DEFAULT_SIGNED_URL_TTL_SECONDS = 60;
export const MIN_SIGNED_URL_TTL_SECONDS = 15;
export const MAX_SIGNED_URL_TTL_SECONDS = 300;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STORAGE_PATH_REGEX =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png)$/i;

export type AttachmentServiceErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNSUPPORTED_FILE_TYPE'
  | 'FILE_TOO_LARGE'
  | 'EMPTY_FILE'
  | 'INVALID_FILENAME'
  | 'UNAUTHORIZED'
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'UPLOAD_FAILED'
  | 'CLEANUP_FAILED'
  | 'SIGNED_URL_FAILED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export class AttachmentServiceError extends Error {
  public readonly code: AttachmentServiceErrorCode;

  constructor(code: AttachmentServiceErrorCode, message: string) {
    super(message);
    this.name = 'AttachmentServiceError';
    this.code = code;
  }
}

export interface AttachmentStorageErrorLike {
  message?: string | null;
  status?: number | null;
  statusCode?: string | number | null;
}

export interface AttachmentStorageBucketApi {
  upload(
    path: string,
    fileBody: File,
    options?: {
      contentType?: string;
      upsert?: boolean;
      cacheControl?: string;
    },
  ): Promise<{
    data: { path: string } | null;
    error: AttachmentStorageErrorLike | null;
  }>;
  remove(paths: string[]): Promise<{
    data: Array<{ name?: string }> | null;
    error: AttachmentStorageErrorLike | null;
  }>;
  createSignedUrl(
    path: string,
    expiresIn: number,
    options?: {
      download?: string | boolean;
    },
  ): Promise<{
    data: { signedUrl: string } | null;
    error: AttachmentStorageErrorLike | null;
  }>;
}

export interface AttachmentSupabaseClient {
  auth: {
    getUser(): Promise<{
      data: { user: { id: string } | null };
      error: AttachmentStorageErrorLike | null;
    }>;
  };
  storage: {
    from(bucketId: string): AttachmentStorageBucketApi;
  };
}

export interface UploadPermissionLetterInput {
  file: File;
  userId?: string;
  maxFileSizeMb?: number;
  client?: AttachmentSupabaseClient;
}

export interface DeleteUnlinkedPermissionLetterInput {
  storagePath: string;
  userId?: string;
  client?: AttachmentSupabaseClient;
}

export interface CleanupAttachmentResult {
  cleaned: boolean;
  error?: AttachmentServiceError;
}

export interface CreateSignedAttachmentUrlInput {
  storagePath: string;
  expiresInSeconds?: number;
  downloadFilename?: string;
  client?: AttachmentSupabaseClient;
}

export interface SignedAttachmentUrlResult {
  signedUrl: string;
  expiresInSeconds: number;
  expiresAt: string;
}

export interface OpenBookingAttachmentInput {
  booking: BookingRecord;
  viewerUserId?: string;
  viewerRole?: UserRole | null;
  expiresInSeconds?: number;
  download?: boolean;
  client?: AttachmentSupabaseClient;
}

function getAttachmentClient(
  overrideClient?: AttachmentSupabaseClient,
): AttachmentSupabaseClient {
  return (
    overrideClient ??
    (getSupabaseClient() as unknown as AttachmentSupabaseClient)
  );
}

function isNetworkLikeError(value: unknown): boolean {
  if (value instanceof Error) {
    const msg = value.message.toLowerCase();
    return (
      value.name === 'AbortError' ||
      value.name === 'TypeError' ||
      msg.includes('failed to fetch') ||
      msg.includes('network') ||
      msg.includes('fetch') ||
      msg.includes('timeout') ||
      msg.includes('timed out') ||
      msg.includes('econnreset')
    );
  }
  if (value && typeof value === 'object' && 'message' in value) {
    const msg = String(
      (value as { message?: unknown }).message ?? '',
    ).toLowerCase();
    return (
      msg.includes('failed to fetch') ||
      msg.includes('network') ||
      msg.includes('timeout') ||
      msg.includes('timed out')
    );
  }
  return false;
}

function mapStorageError(
  error: AttachmentStorageErrorLike,
  operation: 'upload' | 'delete' | 'signedUrl',
): AttachmentServiceError {
  if (isNetworkLikeError(error)) {
    return new AttachmentServiceError(
      'NETWORK_ERROR',
      'Network error while communicating with private file storage. Please check your connection and try again.',
    );
  }

  const rawMessage = (error.message ?? '').toLowerCase();
  const statusNum =
    typeof error.status === 'number'
      ? error.status
      : Number(error.statusCode ?? NaN);

  if (
    statusNum === 401 ||
    /\bjwt\b|token|session expired|not authenticated|unauthorized/.test(
      rawMessage,
    )
  ) {
    return new AttachmentServiceError(
      'UNAUTHORIZED',
      'Your session has expired or is not authenticated. Please sign in again.',
    );
  }

  if (
    statusNum === 403 ||
    rawMessage.includes('row-level security') ||
    rawMessage.includes('permission denied') ||
    rawMessage.includes('violates row-level security') ||
    rawMessage.includes('42501')
  ) {
    return new AttachmentServiceError(
      'PERMISSION_DENIED',
      operation === 'upload'
        ? 'You do not have permission to upload this permission letter.'
        : operation === 'delete'
          ? 'This attachment cannot be removed because it is already linked or outside your permissions.'
          : 'You do not have permission to view this permission letter.',
    );
  }

  if (statusNum === 413 || rawMessage.includes('maximum allowed size')) {
    return new AttachmentServiceError(
      'FILE_TOO_LARGE',
      `Permission letter exceeds the ${MAX_PERMISSION_LETTER_FILE_SIZE_MB} MB maximum size limit.`,
    );
  }

  if (
    statusNum === 415 ||
    rawMessage.includes('mime type') ||
    rawMessage.includes('not supported')
  ) {
    return new AttachmentServiceError(
      'UNSUPPORTED_FILE_TYPE',
      'Unsupported attachment format. Please upload a PDF, JPG, JPEG, or PNG file.',
    );
  }

  if (
    statusNum === 404 ||
    rawMessage.includes('not found') ||
    rawMessage.includes('object not found')
  ) {
    return new AttachmentServiceError(
      'NOT_FOUND',
      'The requested permission letter could not be found.',
    );
  }

  if (operation === 'upload') {
    return new AttachmentServiceError(
      'UPLOAD_FAILED',
      'Unable to upload permission letter right now. Please try again.',
    );
  }

  if (operation === 'delete') {
    return new AttachmentServiceError(
      'CLEANUP_FAILED',
      'Unable to delete the unlinked permission letter.',
    );
  }

  return new AttachmentServiceError(
    'SIGNED_URL_FAILED',
    'Unable to generate a temporary viewing link for this permission letter.',
  );
}

/**
 * Validates whether a path strictly follows `<user-uuid>/<random-uuid>.<ext>`.
 */
export function isValidPermissionLetterStoragePath(
  storagePath: string,
  expectedUserId?: string,
): boolean {
  if (typeof storagePath !== 'string' || !storagePath) {
    return false;
  }

  if (
    storagePath !== storagePath.trim() ||
    storagePath.includes('..') ||
    storagePath.includes('\\')
  ) {
    return false;
  }

  const match = STORAGE_PATH_REGEX.exec(storagePath);
  if (!match) {
    return false;
  }

  if (expectedUserId !== undefined) {
    const normalizedExpected = expectedUserId.trim().toLowerCase();
    if (!UUID_REGEX.test(normalizedExpected)) {
      return false;
    }
    return match[1].toLowerCase() === normalizedExpected;
  }

  return true;
}

/**
 * Builds an isolated per-user object key in `<authenticated-user-uuid>/<random-uuid>.<ext>` format.
 */
export function buildPermissionLetterStoragePath(
  userId: string,
  extension: AllowedAttachmentExtension,
  randomUuid?: string,
): string {
  const normalizedUserId = userId.trim().toLowerCase();
  if (!UUID_REGEX.test(normalizedUserId)) {
    throw new AttachmentServiceError(
      'UNAUTHORIZED',
      'A valid authenticated user identifier is required for attachment storage.',
    );
  }

  if (
    extension !== 'pdf' &&
    extension !== 'jpg' &&
    extension !== 'jpeg' &&
    extension !== 'png'
  ) {
    throw new AttachmentServiceError(
      'UNSUPPORTED_FILE_TYPE',
      'Unsupported file extension for attachment storage.',
    );
  }

  const resolvedUuid = (randomUuid ?? globalThis.crypto.randomUUID())
    .trim()
    .toLowerCase();
  if (!UUID_REGEX.test(resolvedUuid)) {
    throw new AttachmentServiceError(
      'VALIDATION_ERROR',
      'Unable to generate a valid unique identifier for attachment storage.',
    );
  }

  const storagePath = `${normalizedUserId}/${resolvedUuid}.${extension}`;
  if (!isValidPermissionLetterStoragePath(storagePath, normalizedUserId)) {
    throw new AttachmentServiceError(
      'VALIDATION_ERROR',
      'Generated attachment path failed security validation.',
    );
  }

  return storagePath;
}

async function resolveAuthenticatedUserId(
  client: AttachmentSupabaseClient,
  expectedUserId?: string,
): Promise<string> {
  let response: Awaited<ReturnType<AttachmentSupabaseClient['auth']['getUser']>>;
  try {
    response = await client.auth.getUser();
  } catch (error) {
    if (isNetworkLikeError(error)) {
      throw new AttachmentServiceError(
        'NETWORK_ERROR',
        'Network error while verifying your session. Please check your connection and try again.',
      );
    }
    throw new AttachmentServiceError(
      'UNAUTHORIZED',
      'Unable to verify your authenticated session. Please sign in again.',
    );
  }

  if (response.error) {
    if (isNetworkLikeError(response.error)) {
      throw new AttachmentServiceError(
        'NETWORK_ERROR',
        'Network error while verifying your session. Please check your connection and try again.',
      );
    }
    throw new AttachmentServiceError(
      'UNAUTHORIZED',
      'Your session has expired or is not authenticated. Please sign in again.',
    );
  }

  const authUserId = response.data.user?.id?.trim().toLowerCase() ?? '';
  if (!UUID_REGEX.test(authUserId)) {
    throw new AttachmentServiceError(
      'UNAUTHORIZED',
      'Authentication is required to access permission-letter storage.',
    );
  }

  if (expectedUserId !== undefined) {
    const normalizedExpected = expectedUserId.trim().toLowerCase();
    if (!UUID_REGEX.test(normalizedExpected)) {
      throw new AttachmentServiceError(
        'UNAUTHORIZED',
        'Invalid user identifier provided for attachment operation.',
      );
    }
    if (normalizedExpected !== authUserId) {
      throw new AttachmentServiceError(
        'PERMISSION_DENIED',
        'Authenticated user mismatch while accessing permission-letter storage.',
      );
    }
  }

  return authUserId;
}

/**
 * Validates file filename, size, MIME type, extension match, and binary magic bytes,
 * then uploads the permission letter into the private `permission-letters` bucket.
 */
export async function uploadPermissionLetter(
  input: UploadPermissionLetterInput,
): Promise<UploadedPermissionLetter> {
  const client = getAttachmentClient(input.client);
  const authUserId = await resolveAuthenticatedUserId(client, input.userId);

  const validation = await inspectPermissionLetterContent(
    input.file,
    input.maxFileSizeMb ?? MAX_PERMISSION_LETTER_FILE_SIZE_MB,
  );
  if (!validation.valid) {
    throw new AttachmentServiceError(validation.errorCode, validation.error);
  }

  const storagePath = buildPermissionLetterStoragePath(
    authUserId,
    validation.extension,
  );

  let uploadResponse: Awaited<
    ReturnType<AttachmentStorageBucketApi['upload']>
  >;
  try {
    uploadResponse = await client.storage
      .from(PERMISSION_LETTERS_BUCKET)
      .upload(storagePath, input.file, {
        contentType: validation.mimeType,
        upsert: false,
        cacheControl: '3600',
      });
  } catch (error) {
    if (isNetworkLikeError(error)) {
      throw new AttachmentServiceError(
        'NETWORK_ERROR',
        'Network error while uploading permission letter. Please check your connection and try again.',
      );
    }
    throw new AttachmentServiceError(
      'UPLOAD_FAILED',
      'Unable to upload permission letter right now. Please try again.',
    );
  }

  if (uploadResponse.error) {
    throw mapStorageError(uploadResponse.error, 'upload');
  }

  const returnedPath = uploadResponse.data?.path;
  if (
    returnedPath &&
    !isValidPermissionLetterStoragePath(returnedPath, authUserId)
  ) {
    throw new AttachmentServiceError(
      'UPLOAD_FAILED',
      'Uploaded permission letter location failed validation.',
    );
  }

  return {
    storagePath: returnedPath ?? storagePath,
    originalFilename: validation.normalizedFilename,
    fileType: validation.mimeType,
    fileSize: validation.fileSize,
  };
}

/**
 * Deletes an unlinked permission letter owned by the authenticated user.
 * Linked attachments are blocked by Storage RLS (`permission_letters_delete_own_unlinked`).
 */
export async function deleteUnlinkedPermissionLetter(
  input: DeleteUnlinkedPermissionLetterInput,
): Promise<void> {
  const client = getAttachmentClient(input.client);
  const authUserId = await resolveAuthenticatedUserId(client, input.userId);

  const normalizedPath =
    typeof input.storagePath === 'string' ? input.storagePath : '';
  if (!isValidPermissionLetterStoragePath(normalizedPath)) {
    throw new AttachmentServiceError(
      'VALIDATION_ERROR',
      'Invalid permission letter reference for cleanup.',
    );
  }

  if (!isValidPermissionLetterStoragePath(normalizedPath, authUserId)) {
    throw new AttachmentServiceError(
      'PERMISSION_DENIED',
      'You can only remove unlinked permission letters from your own uploads.',
    );
  }

  let removeResponse: Awaited<
    ReturnType<AttachmentStorageBucketApi['remove']>
  >;
  try {
    removeResponse = await client.storage
      .from(PERMISSION_LETTERS_BUCKET)
      .remove([normalizedPath]);
  } catch (error) {
    if (isNetworkLikeError(error)) {
      throw new AttachmentServiceError(
        'NETWORK_ERROR',
        'Network error while cleaning up the uploaded permission letter.',
      );
    }
    throw new AttachmentServiceError(
      'CLEANUP_FAILED',
      'Unable to remove the uploaded permission letter.',
    );
  }

  if (removeResponse.error) {
    throw mapStorageError(removeResponse.error, 'delete');
  }

  if (!Array.isArray(removeResponse.data) || removeResponse.data.length === 0) {
    throw new AttachmentServiceError(
      'CLEANUP_FAILED',
      'Unable to remove the uploaded permission letter. It may already be linked or unavailable.',
    );
  }
}

/**
 * Best-effort rollback helper for cleaning up an unlinked upload after a failed booking creation.
 * Never throws so the caller's primary booking error is preserved safely.
 */
export async function cleanupFailedBookingAttachment(
  input: DeleteUnlinkedPermissionLetterInput,
): Promise<CleanupAttachmentResult> {
  try {
    await deleteUnlinkedPermissionLetter(input);
    return { cleaned: true };
  } catch (error) {
    return {
      cleaned: false,
      error:
        error instanceof AttachmentServiceError
          ? error
          : new AttachmentServiceError(
              'CLEANUP_FAILED',
              'Unable to clean up the temporary permission letter upload.',
            ),
    };
  }
}

/**
 * Generates a short-lived signed URL (15s–300s, default 60s) for authorized viewing.
 * Never uses public bucket URLs or exposes raw storage paths in errors.
 */
export async function createSignedAttachmentUrl(
  input: CreateSignedAttachmentUrlInput,
): Promise<SignedAttachmentUrlResult> {
  const client = getAttachmentClient(input.client);
  await resolveAuthenticatedUserId(client);

  const normalizedPath =
    typeof input.storagePath === 'string' ? input.storagePath : '';
  if (!isValidPermissionLetterStoragePath(normalizedPath)) {
    throw new AttachmentServiceError(
      'VALIDATION_ERROR',
      'Invalid permission letter reference.',
    );
  }

  const requestedTtl = input.expiresInSeconds ?? DEFAULT_SIGNED_URL_TTL_SECONDS;
  if (!Number.isFinite(requestedTtl) || requestedTtl <= 0) {
    throw new AttachmentServiceError(
      'VALIDATION_ERROR',
      'Signed URL lifetime must be a positive number of seconds.',
    );
  }

  const ttlSeconds = Math.min(
    Math.max(Math.floor(requestedTtl), MIN_SIGNED_URL_TTL_SECONDS),
    MAX_SIGNED_URL_TTL_SECONDS,
  );

  let safeDownloadOption: { download: string } | undefined;
  if (input.downloadFilename !== undefined) {
    const filenameCheck = validatePermissionLetterFilename(
      input.downloadFilename,
    );
    if (!filenameCheck.valid) {
      throw new AttachmentServiceError(
        filenameCheck.errorCode,
        filenameCheck.error,
      );
    }
    safeDownloadOption = { download: filenameCheck.normalizedFilename };
  }

  let signedResponse: Awaited<
    ReturnType<AttachmentStorageBucketApi['createSignedUrl']>
  >;
  try {
    signedResponse = await client.storage
      .from(PERMISSION_LETTERS_BUCKET)
      .createSignedUrl(normalizedPath, ttlSeconds, safeDownloadOption);
  } catch (error) {
    if (isNetworkLikeError(error)) {
      throw new AttachmentServiceError(
        'NETWORK_ERROR',
        'Network error while generating a secure document link. Please try again.',
      );
    }
    throw new AttachmentServiceError(
      'SIGNED_URL_FAILED',
      'Unable to generate a temporary viewing link for this permission letter.',
    );
  }

  if (signedResponse.error) {
    throw mapStorageError(signedResponse.error, 'signedUrl');
  }

  const signedUrl = signedResponse.data?.signedUrl?.trim() ?? '';
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(signedUrl);
  } catch {
    throw new AttachmentServiceError(
      'SIGNED_URL_FAILED',
      'Storage returned an invalid temporary viewing link.',
    );
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new AttachmentServiceError(
      'SIGNED_URL_FAILED',
      'Storage returned an unsupported temporary viewing link protocol.',
    );
  }

  return {
    signedUrl,
    expiresInSeconds: ttlSeconds,
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
  };
}

/**
 * Verifies caller identity and booking/authority attachment authorization, then issues a
 * short-lived signed URL backed by private Storage RLS (`permission_letters_select_authorized`).
 */
export async function getAuthorizedBookingAttachmentUrl(
  input: OpenBookingAttachmentInput,
): Promise<SignedAttachmentUrlResult> {
  const client = getAttachmentClient(input.client);
  const authUserId = await resolveAuthenticatedUserId(
    client,
    input.viewerUserId,
  );

  if (!input.booking.attachment?.storagePath) {
    throw new AttachmentServiceError(
      'NOT_FOUND',
      'No permission letter is attached to this booking.',
    );
  }

  const eligibility = canViewBookingAttachment(
    input.booking,
    authUserId,
    input.viewerRole,
  );
  if (!eligibility.allowed) {
    throw new AttachmentServiceError(
      'PERMISSION_DENIED',
      eligibility.reason ??
        'You do not have permission to view this permission letter.',
    );
  }

  return createSignedAttachmentUrl({
    storagePath: input.booking.attachment.storagePath,
    expiresInSeconds: input.expiresInSeconds,
    downloadFilename: input.download
      ? input.booking.attachment.originalFilename
      : undefined,
    client,
  });
}
