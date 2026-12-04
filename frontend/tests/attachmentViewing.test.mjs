import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC_DIR = path.resolve(__dirname, '../src');
const SUPABASE_FILE_URL = pathToFileURL(
  path.join(FRONTEND_SRC_DIR, 'services/supabase.ts'),
).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const basePath = path.join(FRONTEND_SRC_DIR, specifier.slice(2));
      const candidate = fs.existsSync(`${basePath}.ts`)
        ? `${basePath}.ts`
        : path.join(basePath, 'index.ts');
      return {
        shortCircuit: true,
        url: pathToFileURL(candidate).href,
      };
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file:') &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(tsCandidate)) {
        return {
          shortCircuit: true,
          url: pathToFileURL(tsCandidate).href,
        };
      }
    }

    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === SUPABASE_FILE_URL) {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export let mockSupabaseClient = null;
          export function __setMockSupabaseClient(client) { mockSupabaseClient = client; }
          export function getSupabaseClient() {
            if (!mockSupabaseClient) {
              throw new Error('Mock Supabase client not configured for Node test.');
            }
            return mockSupabaseClient;
          }
        `,
      };
    }
    return nextLoad(url, context);
  },
});

const supabaseMockModule = await import('@/services/supabase');
const {
  AttachmentServiceError,
  getAuthorizedBookingAttachmentUrl,
} = await import('@/services/attachmentService');
const {
  fetchMyBookings,
  fetchAuthorityBookings,
  cancelBooking,
  reviewBooking,
} = await import('@/services/bookingService');
const {
  canViewBookingAttachment,
  canCancelBooking,
  canReviewBooking,
} = await import('@/utils/bookingEligibility');

const STUDENT_A_ID = '11111111-2222-4333-8444-555555555555';
const STUDENT_B_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const HOD_USER_ID = '99999999-8888-4777-8666-555555555555';
const FACULTY_USER_ID = '77777777-6666-4555-8444-333333333333';
const SPACE_UUID = '22222222-3333-4444-8555-666666666666';
const BOOKING_UUID = '33333333-4444-4555-8666-777777777777';
const ATTACHMENT_UUID = '44444444-5555-4666-8777-888888888888';
const STORAGE_PATH = `${STUDENT_A_ID}/55555555-6666-4777-8888-999999999999.pdf`;

function makeSampleBooking(overrides = {}) {
  return {
    id: 'BMS-20261204-SEC001',
    dbId: BOOKING_UUID,
    referenceCode: 'BMS-20261204-SEC001',
    spaceId: 'seminar-hall-1',
    spaceDbId: SPACE_UUID,
    spaceName: 'Seminar Hall 1',
    spaceCode: 'SH-101',
    spaceCategory: 'Seminar Rooms',
    building: 'Academic Block A',
    floor: 'First Floor',
    userId: STUDENT_A_ID,
    bookingDate: '2099-12-20',
    startTime: '10:00',
    endTime: '12:00',
    participantCount: 40,
    purpose: 'Seminar',
    permissionLetterFileName: 'hod-approval-letter.pdf',
    attachment: {
      id: ATTACHMENT_UUID,
      bookingId: BOOKING_UUID,
      originalFilename: 'hod-approval-letter.pdf',
      storagePath: STORAGE_PATH,
      fileType: 'application/pdf',
      fileSize: 4096,
      uploadedAt: '2026-12-04T15:00:00Z',
    },
    status: 'Pending Approval',
    approvalAuthority: 'HOD',
    createdAt: '2026-12-04T15:00:00Z',
    ...overrides,
  };
}

function makeMockStorageClient({
  authUserId = STUDENT_A_ID,
  signedUrlResult,
  signedUrlThrows,
} = {}) {
  const signedUrlCalls = [];
  const client = {
    auth: {
      getUser: async () => ({
        data: { user: authUserId ? { id: authUserId } : null },
        error: null,
      }),
    },
    storage: {
      from(bucketId) {
        return {
          upload: async () => {
            throw new Error('Unexpected upload in viewing test');
          },
          remove: async () => {
            throw new Error('Unexpected remove in viewing test');
          },
          createSignedUrl: async (storagePath, expiresIn, options) => {
            signedUrlCalls.push({ bucketId, storagePath, expiresIn, options });
            if (signedUrlThrows) throw signedUrlThrows;
            if (signedUrlResult) return signedUrlResult;
            return {
              data: {
                signedUrl: `https://example.supabase.co/storage/v1/object/sign/permission-letters/${storagePath}?token=short-lived`,
              },
              error: null,
            };
          },
        };
      },
    },
  };
  return { client, signedUrlCalls };
}

test('Phase 05E.5.4: student can view permission letter attached to their own booking via short-lived signed URL', async () => {
  const booking = makeSampleBooking();
  const { client, signedUrlCalls } = makeMockStorageClient({
    authUserId: STUDENT_A_ID,
  });

  const result = await getAuthorizedBookingAttachmentUrl({
    booking,
    viewerUserId: STUDENT_A_ID,
    viewerRole: 'Student',
    client,
  });

  assert.equal(signedUrlCalls.length, 1);
  assert.equal(signedUrlCalls[0].bucketId, 'permission-letters');
  assert.equal(signedUrlCalls[0].storagePath, STORAGE_PATH);
  assert.equal(signedUrlCalls[0].expiresIn, 60);
  assert.match(result.signedUrl, /^https:\/\//);
  assert.equal(result.expiresInSeconds, 60);
  assert.equal('storagePath' in result, false);
});

test('Phase 05E.5.4: student is denied access to another student attachment before Storage signing', async () => {
  const booking = makeSampleBooking({ userId: STUDENT_A_ID });
  const { client, signedUrlCalls } = makeMockStorageClient({
    authUserId: STUDENT_B_ID,
  });

  assert.equal(
    canViewBookingAttachment(booking, STUDENT_B_ID, 'Student').allowed,
    false,
  );

  await assert.rejects(
    () =>
      getAuthorizedBookingAttachmentUrl({
        booking,
        viewerUserId: STUDENT_B_ID,
        viewerRole: 'Student',
        client,
      }),
    (err) =>
      err instanceof AttachmentServiceError && err.code === 'PERMISSION_DENIED',
  );
  assert.equal(signedUrlCalls.length, 0);
});

test('Phase 05E.5.4: assigned authority can view attached permission letter for bookings in their scope', async () => {
  const booking = makeSampleBooking({ approvalAuthority: 'HOD' });
  const { client, signedUrlCalls } = makeMockStorageClient({
    authUserId: HOD_USER_ID,
  });

  assert.equal(
    canViewBookingAttachment(booking, HOD_USER_ID, 'HOD').allowed,
    true,
  );

  const result = await getAuthorizedBookingAttachmentUrl({
    booking,
    viewerUserId: HOD_USER_ID,
    viewerRole: 'HOD',
    expiresInSeconds: 120,
    client,
  });

  assert.equal(signedUrlCalls.length, 1);
  assert.equal(signedUrlCalls[0].expiresIn, 120);
  assert.match(result.signedUrl, /^https:\/\//);
});

test('Phase 05E.5.4: unassigned authorities and Faculty are denied access to another user attachment; Direct attachments stay restricted', async () => {
  const hodBooking = makeSampleBooking({ approvalAuthority: 'HOD' });
  const directBooking = makeSampleBooking({
    status: 'Confirmed',
    approvalAuthority: undefined,
  });

  for (const [viewerId, role] of [
    [HOD_USER_ID, 'Librarian'],
    [HOD_USER_ID, 'Faculty Coordinator'],
    [HOD_USER_ID, 'Principal / Registrar'],
    [FACULTY_USER_ID, 'Faculty'],
  ]) {
    const { client, signedUrlCalls } = makeMockStorageClient({
      authUserId: viewerId,
    });

    assert.equal(
      canViewBookingAttachment(hodBooking, viewerId, role).allowed,
      false,
    );

    await assert.rejects(
      () =>
        getAuthorizedBookingAttachmentUrl({
          booking: hodBooking,
          viewerUserId: viewerId,
          viewerRole: role,
          client,
        }),
      (err) =>
        err instanceof AttachmentServiceError &&
        err.code === 'PERMISSION_DENIED',
    );
    assert.equal(signedUrlCalls.length, 0);
  }

  // Authority and central Admin cannot view another user's direct booking attachment
  assert.equal(
    canViewBookingAttachment(directBooking, HOD_USER_ID, 'HOD').allowed,
    false,
  );
  assert.equal(
    canViewBookingAttachment(directBooking, HOD_USER_ID, 'Admin').allowed,
    false,
  );
});

test('Phase 05E.5.4: missing attachment returns clean NOT_FOUND error', async () => {
  const withoutAttachment = makeSampleBooking({
    permissionLetterFileName: undefined,
    attachment: undefined,
  });
  const { client, signedUrlCalls } = makeMockStorageClient({
    authUserId: STUDENT_A_ID,
  });

  assert.equal(
    canViewBookingAttachment(withoutAttachment, STUDENT_A_ID, 'Student').allowed,
    false,
  );

  await assert.rejects(
    () =>
      getAuthorizedBookingAttachmentUrl({
        booking: withoutAttachment,
        viewerUserId: STUDENT_A_ID,
        viewerRole: 'Student',
        client,
      }),
    (err) => err instanceof AttachmentServiceError && err.code === 'NOT_FOUND',
  );
  assert.equal(signedUrlCalls.length, 0);
});

test('Phase 05E.5.4: signed URL generation failures map safely without leaking storage paths', async () => {
  const booking = makeSampleBooking();

  // Backend RLS denial (403)
  const { client: rlsDeniedClient } = makeMockStorageClient({
    authUserId: STUDENT_A_ID,
    signedUrlResult: {
      data: null,
      error: {
        message: `new row violates row-level security policy for ${STORAGE_PATH}`,
        status: 403,
      },
    },
  });
  await assert.rejects(
    () =>
      getAuthorizedBookingAttachmentUrl({
        booking,
        viewerUserId: STUDENT_A_ID,
        viewerRole: 'Student',
        client: rlsDeniedClient,
      }),
    (err) =>
      err instanceof AttachmentServiceError &&
      err.code === 'PERMISSION_DENIED' &&
      !err.message.includes(STORAGE_PATH) &&
      !err.message.includes(STUDENT_A_ID),
  );

  // Network failure
  const { client: netClient } = makeMockStorageClient({
    authUserId: STUDENT_A_ID,
    signedUrlThrows: new TypeError('Failed to fetch'),
  });
  await assert.rejects(
    () =>
      getAuthorizedBookingAttachmentUrl({
        booking,
        viewerUserId: STUDENT_A_ID,
        viewerRole: 'Student',
        client: netClient,
      }),
    (err) =>
      err instanceof AttachmentServiceError && err.code === 'NETWORK_ERROR',
  );
});

test('Phase 05E.5.4: no public Storage URLs or raw storagePath UI exposure exist across frontend/src', () => {
  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return entries.flatMap((entry) => {
      const fullPath = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(fullPath) : [fullPath];
    });
  };

  const tsFiles = walk(FRONTEND_SRC_DIR).filter(
    (file) => file.endsWith('.ts') || file.endsWith('.tsx'),
  );

  for (const file of tsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      content,
      /getPublicUrl/,
      `Unexpected getPublicUrl in ${path.relative(FRONTEND_SRC_DIR, file)}`,
    );
    assert.doesNotMatch(
      content,
      /service_role/,
      `Unexpected service_role in ${path.relative(FRONTEND_SRC_DIR, file)}`,
    );
  }

  for (const uiFile of [
    'pages/BookingDetailsPage.tsx',
    'pages/BookingsPage.tsx',
    'pages/ApprovalsPage.tsx',
    'components/common/BookingCard.tsx',
    'components/common/ApprovalReviewModal.tsx',
    'components/common/PermissionLetterAction.tsx',
  ]) {
    const content = fs.readFileSync(path.join(FRONTEND_SRC_DIR, uiFile), 'utf8');
    assert.doesNotMatch(
      content,
      /\.storagePath\b/,
      `UI component ${uiFile} should use PermissionLetterViewRow/attachment metadata without referencing storagePath directly`,
    );
  }
});

test('Phase 05E.5.4: existing booking reads, cancellation, and authority review workflows remain unaffected', async () => {
  const sampleRow = {
    id: BOOKING_UUID,
    reference_code: 'BMS-20261204-SEC001',
    space_id: SPACE_UUID,
    user_id: STUDENT_A_ID,
    booking_date: '2099-12-20',
    start_time: '10:00:00',
    end_time: '12:00:00',
    participant_count: 40,
    purpose: 'Seminar',
    custom_purpose: null,
    additional_notes: null,
    status: 'Pending Approval',
    approval_authority: 'HOD',
    reviewed_by: null,
    reviewed_by_authority: null,
    reviewed_at: null,
    rejection_reason: null,
    cancelled_at: null,
    cancelled_by: null,
    created_at: '2026-12-04T15:00:00Z',
    spaces: {
      id: SPACE_UUID,
      slug: 'seminar-hall-1',
      name: 'Seminar Hall 1',
      code: 'SH-101',
      category: 'Seminar Rooms',
      building: 'Academic Block A',
      floor: 'First Floor',
    },
    approval_history: [],
    booking_attachments: [
      {
        id: ATTACHMENT_UUID,
        booking_id: BOOKING_UUID,
        original_filename: 'hod-approval-letter.pdf',
        storage_path: STORAGE_PATH,
        file_type: 'application/pdf',
        file_size: 4096,
        uploaded_at: '2026-12-04T15:00:00Z',
      },
    ],
  };

  supabaseMockModule.__setMockSupabaseClient({
    from() {
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        not() {
          return builder;
        },
        order: async () => ({ data: [sampleRow], error: null }),
      };
      return builder;
    },
    rpc: async (fnName) => ({
      data: [
        {
          id: BOOKING_UUID,
          reference_code: 'BMS-20261204-SEC001',
          space_id: SPACE_UUID,
          space_slug: 'seminar-hall-1',
          space_name: 'Seminar Hall 1',
          space_code: 'SH-101',
          space_category: 'Seminar Rooms',
          building: 'Academic Block A',
          floor: 'First Floor',
          user_id: STUDENT_A_ID,
          booking_date: '2099-12-20',
          start_time: '10:00:00',
          end_time: '12:00:00',
          participant_count: 40,
          purpose: 'Seminar',
          custom_purpose: null,
          additional_notes: null,
          status: fnName === 'cancel_booking' ? 'Cancelled' : 'Confirmed',
          approval_authority: 'HOD',
          created_at: '2026-12-04T15:00:00Z',
        },
      ],
      error: null,
    }),
  });

  try {
    const myBookings = await fetchMyBookings(STUDENT_A_ID);
    assert.equal(myBookings.length, 1);
    assert.equal(myBookings[0].attachment?.storagePath, STORAGE_PATH);
    assert.equal(myBookings[0].permissionLetterFileName, 'hod-approval-letter.pdf');
    assert.equal(canCancelBooking(myBookings[0]).allowed, true);

    const authorityBookings = await fetchAuthorityBookings('HOD');
    assert.equal(authorityBookings.length, 1);
    assert.equal(
      canReviewBooking(authorityBookings[0], 'HOD', HOD_USER_ID).canApprove,
      true,
    );

    const cancelled = await cancelBooking(BOOKING_UUID);
    assert.equal(cancelled.status, 'Cancelled');

    const approved = await reviewBooking({
      bookingId: BOOKING_UUID,
      decision: 'Approved',
      remarks: 'Verified permission letter.',
    });
    assert.equal(approved.status, 'Confirmed');
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});
