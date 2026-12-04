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
  BookingServiceError,
  fetchAuthorityBookings,
  reviewBooking,
  createBooking,
  cancelBooking,
} = await import('@/services/bookingService');
const {
  isApprovalAuthorityRole,
  canReviewBooking,
  canViewBookingAttachment,
  canCancelBooking,
} = await import('@/utils/bookingEligibility');

const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const STUDENT_ID = '11111111-2222-4333-8444-555555555555';
const FACULTY_ID = '22222222-3333-4444-8555-666666666666';
const LAB_BOOKING_ID = '33333333-4444-4555-8666-777777777771';
const AUD_BOOKING_ID = '33333333-4444-4555-8666-777777777772';
const DIRECT_BOOKING_ID = '33333333-4444-4555-8666-777777777773';
const SPACE_LAB_ID = '44444444-5555-4666-8777-888888888881';
const SPACE_AUD_ID = '44444444-5555-4666-8777-888888888882';
const SPACE_DIRECT_ID = '44444444-5555-4666-8777-888888888883';

const LAB_LETTER_PATH = `${STUDENT_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1.pdf`;
const AUD_LETTER_PATH = `${STUDENT_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2.pdf`;
const DIRECT_LETTER_PATH = `${STUDENT_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3.pdf`;

function makeBookingRecord(overrides = {}) {
  return {
    id: 'BMS-20261204-LAB001',
    dbId: LAB_BOOKING_ID,
    referenceCode: 'BMS-20261204-LAB001',
    spaceId: 'computer-lab-1',
    spaceDbId: SPACE_LAB_ID,
    spaceName: 'Computer Lab 1',
    spaceCode: 'LAB-101',
    spaceCategory: 'Laboratories',
    building: 'Tech Block',
    floor: 'Second Floor',
    userId: STUDENT_ID,
    bookingDate: '2099-12-20',
    startTime: '10:00',
    endTime: '12:00',
    participantCount: 30,
    purpose: 'Workshop',
    permissionLetterFileName: 'hod-signed-lab.pdf',
    attachment: {
      id: '55555555-6666-4777-8888-999999999991',
      bookingId: LAB_BOOKING_ID,
      originalFilename: 'hod-signed-lab.pdf',
      storagePath: LAB_LETTER_PATH,
      fileType: 'application/pdf',
      fileSize: 2048,
      uploadedAt: '2026-12-04T15:00:00Z',
    },
    status: 'Pending Approval',
    approvalAuthority: 'HOD',
    createdAt: '2026-12-04T15:00:00Z',
    ...overrides,
  };
}

function makeRawRow({
  id,
  referenceCode,
  spaceId,
  spaceName,
  category,
  status,
  approvalAuthority,
  letterPath,
  letterName,
}) {
  return {
    id,
    reference_code: referenceCode,
    space_id: spaceId,
    user_id: STUDENT_ID,
    booking_date: '2099-12-20',
    start_time: '10:00:00',
    end_time: '12:00:00',
    participant_count: 25,
    purpose: 'Seminar',
    custom_purpose: null,
    additional_notes: null,
    status,
    approval_authority: approvalAuthority,
    reviewed_by: null,
    reviewed_by_authority: null,
    reviewed_at: null,
    rejection_reason: null,
    cancelled_at: null,
    cancelled_by: null,
    created_at: '2026-12-04T15:00:00Z',
    spaces: {
      id: spaceId,
      slug: spaceName.toLowerCase().replace(/\s+/g, '-'),
      name: spaceName,
      code: 'RM-1',
      category,
      building: 'Main Campus',
      floor: 'First Floor',
    },
    approval_history: [],
    booking_attachments: letterPath
      ? [
          {
            id: '66666666-7777-4888-9999-000000000001',
            booking_id: id,
            original_filename: letterName,
            storage_path: letterPath,
            file_type: 'application/pdf',
            file_size: 1024,
            uploaded_at: '2026-12-04T15:00:00Z',
          },
        ]
      : [],
  };
}

test('Admin queue loads only Pending Approval requests across all categories and excludes Direct bookings even with optional attachments', async () => {
  const filtersSeen = [];
  const allDbRows = [
    makeRawRow({
      id: LAB_BOOKING_ID,
      referenceCode: 'BMS-20261204-LAB001',
      spaceId: SPACE_LAB_ID,
      spaceName: 'Computer Lab 1',
      category: 'Laboratories',
      status: 'Pending Approval',
      approvalAuthority: 'HOD',
      letterPath: LAB_LETTER_PATH,
      letterName: 'hod-lab.pdf',
    }),
    makeRawRow({
      id: AUD_BOOKING_ID,
      referenceCode: 'BMS-20261204-AUD001',
      spaceId: SPACE_AUD_ID,
      spaceName: 'Main Auditorium',
      category: 'Auditorium',
      status: 'Pending Approval',
      approvalAuthority: 'Principal / Registrar',
      letterPath: AUD_LETTER_PATH,
      letterName: 'principal-aud.pdf',
    }),
    makeRawRow({
      id: DIRECT_BOOKING_ID,
      referenceCode: 'BMS-20261204-DIR001',
      spaceId: SPACE_DIRECT_ID,
      spaceName: 'Classroom 101',
      category: 'Classrooms',
      status: 'Confirmed',
      approvalAuthority: null,
      letterPath: DIRECT_LETTER_PATH,
      letterName: 'optional-note.pdf',
    }),
  ];

  supabaseMockModule.__setMockSupabaseClient({
    from() {
      const builder = {
        select() {
          return builder;
        },
        eq(col, val) {
          filtersSeen.push({ op: 'eq', col, val });
          return builder;
        },
        not(col, op, val) {
          filtersSeen.push({ op: `not:${op}`, col, val });
          return builder;
        },
        order: async () => ({
          data: allDbRows.filter(
            (r) =>
              r.status === 'Pending Approval' && r.approval_authority !== null,
          ),
          error: null,
        }),
      };
      return builder;
    },
  });

  try {
    const queue = await fetchAuthorityBookings('Admin');
    assert.equal(queue.length, 2);
    assert.deepEqual(
      queue.map((b) => b.approvalAuthority),
      ['HOD', 'Principal / Registrar'],
    );
    assert.ok(
      filtersSeen.some(
        (f) => f.op === 'eq' && f.col === 'status' && f.val === 'Pending Approval',
      ),
    );
    assert.ok(
      filtersSeen.some(
        (f) => f.op === 'not:is' && f.col === 'approval_authority' && f.val === null,
      ),
    );
    // Ensure no `.eq('approval_authority', 'Admin')` filter blocks category bookings
    assert.equal(
      filtersSeen.some(
        (f) => f.op === 'eq' && f.col === 'approval_authority' && f.val === 'Admin',
      ),
      false,
    );
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Admin can approve Laboratory and Auditorium bookings and reject with mandatory reason', async () => {
  const labBooking = makeBookingRecord({ approvalAuthority: 'HOD' });
  const audBooking = makeBookingRecord({
    id: 'BMS-20261204-AUD001',
    dbId: AUD_BOOKING_ID,
    spaceCategory: 'Auditorium',
    approvalAuthority: 'Principal / Registrar',
  });

  assert.equal(canReviewBooking(labBooking, 'Admin', ADMIN_ID).canApprove, true);
  assert.equal(canReviewBooking(audBooking, 'Admin', ADMIN_ID).canApprove, true);

  // Retained future compatibility: specific role still scoped to matching authority
  assert.equal(canReviewBooking(labBooking, 'HOD', ADMIN_ID).canApprove, true);
  assert.equal(
    canReviewBooking(audBooking, 'HOD', ADMIN_ID).canApprove,
    false,
  );

  const rpcCalls = [];
  supabaseMockModule.__setMockSupabaseClient({
    rpc: async (fnName, params) => {
      rpcCalls.push({ fnName, params });
      const isRejected = params.p_decision === 'Rejected';
      return {
        data: [
          {
            id: params.p_booking_id,
            reference_code:
              params.p_booking_id === LAB_BOOKING_ID
                ? 'BMS-20261204-LAB001'
                : 'BMS-20261204-AUD001',
            space_id:
              params.p_booking_id === LAB_BOOKING_ID
                ? SPACE_LAB_ID
                : SPACE_AUD_ID,
            space_slug: 'space-slug',
            space_name:
              params.p_booking_id === LAB_BOOKING_ID
                ? 'Computer Lab 1'
                : 'Main Auditorium',
            space_code: 'SP-1',
            space_category:
              params.p_booking_id === LAB_BOOKING_ID
                ? 'Laboratories'
                : 'Auditorium',
            building: 'Block A',
            floor: 'Ground',
            user_id: STUDENT_ID,
            booking_date: '2099-12-20',
            start_time: '10:00:00',
            end_time: '12:00:00',
            participant_count: 30,
            purpose: 'Workshop',
            custom_purpose: null,
            additional_notes: null,
            status: isRejected ? 'Rejected' : 'Confirmed',
            approval_authority:
              params.p_booking_id === LAB_BOOKING_ID
                ? 'HOD'
                : 'Principal / Registrar',
            reviewed_by: ADMIN_ID,
            reviewed_by_authority: 'Admin',
            reviewed_at: '2026-12-04T15:10:00Z',
            rejection_reason: isRejected ? params.p_remarks : null,
            created_at: '2026-12-04T15:00:00Z',
          },
        ],
        error: null,
      };
    },
  });

  try {
    const approvedLab = await reviewBooking({
      bookingId: LAB_BOOKING_ID,
      decision: 'Approved',
      remarks: 'Verified HOD signed letter.',
    });
    assert.equal(approvedLab.status, 'Confirmed');
    assert.equal(approvedLab.reviewedByAuthority, 'Admin');
    assert.equal(approvedLab.approvalAuthority, 'HOD');

    const approvedAud = await reviewBooking({
      bookingId: AUD_BOOKING_ID,
      decision: 'Approved',
      remarks: 'Verified Principal letter.',
    });
    assert.equal(approvedAud.status, 'Confirmed');
    assert.equal(approvedAud.reviewedByAuthority, 'Admin');
    assert.equal(approvedAud.approvalAuthority, 'Principal / Registrar');

    const rejected = await reviewBooking({
      bookingId: LAB_BOOKING_ID,
      decision: 'Rejected',
      remarks: 'Signature missing on uploaded letter.',
    });
    assert.equal(rejected.status, 'Rejected');
    assert.equal(
      rejected.rejectionReason,
      'Signature missing on uploaded letter.',
    );

    // Empty rejection reason fails validation before RPC
    await assert.rejects(
      () =>
        reviewBooking({
          bookingId: LAB_BOOKING_ID,
          decision: 'Rejected',
          remarks: '   ',
        }),
      (err) =>
        err instanceof BookingServiceError && err.code === 'VALIDATION_ERROR',
    );
    assert.equal(rpcCalls.length, 3);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Admin can view uploaded permission letters for pending bookings, while Direct bookings stay excluded', async () => {
  const labBooking = makeBookingRecord({ approvalAuthority: 'HOD' });
  const audBooking = makeBookingRecord({
    dbId: AUD_BOOKING_ID,
    approvalAuthority: 'Principal / Registrar',
    attachment: {
      id: '55555555-6666-4777-8888-999999999992',
      bookingId: AUD_BOOKING_ID,
      originalFilename: 'principal-signed.pdf',
      storagePath: AUD_LETTER_PATH,
      fileType: 'application/pdf',
      fileSize: 4096,
      uploadedAt: '2026-12-04T15:00:00Z',
    },
  });
  const directBookingWithOptionalFile = makeBookingRecord({
    dbId: DIRECT_BOOKING_ID,
    status: 'Confirmed',
    approvalAuthority: undefined,
    attachment: {
      id: '55555555-6666-4777-8888-999999999993',
      bookingId: DIRECT_BOOKING_ID,
      originalFilename: 'optional.pdf',
      storagePath: DIRECT_LETTER_PATH,
      fileType: 'application/pdf',
      fileSize: 1024,
      uploadedAt: '2026-12-04T15:00:00Z',
    },
  });

  const signedCalls = [];
  const storageClient = {
    auth: {
      getUser: async () => ({ data: { user: { id: ADMIN_ID } }, error: null }),
    },
    storage: {
      from() {
        return {
          upload: async () => {
            throw new Error('unused');
          },
          remove: async () => {
            throw new Error('unused');
          },
          createSignedUrl: async (storagePath, expiresIn) => {
            signedCalls.push({ storagePath, expiresIn });
            return {
              data: {
                signedUrl: `https://example.supabase.co/storage/v1/object/sign/permission-letters/${storagePath}?token=admin-view`,
              },
              error: null,
            };
          },
        };
      },
    },
  };

  const labSigned = await getAuthorizedBookingAttachmentUrl({
    booking: labBooking,
    viewerUserId: ADMIN_ID,
    viewerRole: 'Admin',
    client: storageClient,
  });
  const audSigned = await getAuthorizedBookingAttachmentUrl({
    booking: audBooking,
    viewerUserId: ADMIN_ID,
    viewerRole: 'Admin',
    client: storageClient,
  });
  assert.match(labSigned.signedUrl, /^https:\/\//);
  assert.match(audSigned.signedUrl, /^https:\/\//);
  assert.equal(signedCalls.length, 2);

  // Admin cannot access a Student's Direct booking optional attachment
  assert.equal(
    canViewBookingAttachment(directBookingWithOptionalFile, ADMIN_ID, 'Admin')
      .allowed,
    false,
  );
  await assert.rejects(
    () =>
      getAuthorizedBookingAttachmentUrl({
        booking: directBookingWithOptionalFile,
        viewerUserId: ADMIN_ID,
        viewerRole: 'Admin',
        client: storageClient,
      }),
    (err) =>
      err instanceof AttachmentServiceError && err.code === 'PERMISSION_DENIED',
  );
  assert.equal(signedCalls.length, 2);
});

test('Student and Faculty do not receive administrative approval permissions, and self-review stays blocked', async () => {
  const pendingBooking = makeBookingRecord();
  const adminOwnPending = makeBookingRecord({ userId: ADMIN_ID });

  assert.equal(isApprovalAuthorityRole('Admin'), true);
  assert.equal(isApprovalAuthorityRole('Student'), false);
  assert.equal(isApprovalAuthorityRole('Faculty'), false);

  assert.equal(
    canReviewBooking(pendingBooking, null, STUDENT_ID).allowed,
    false,
  );
  assert.equal(
    canReviewBooking(pendingBooking, 'Student', STUDENT_ID).allowed,
    false,
  );
  assert.equal(
    canReviewBooking(pendingBooking, 'Faculty', FACULTY_ID).allowed,
    false,
  );

  // Admin cannot approve or reject their own booking
  const selfReview = canReviewBooking(adminOwnPending, 'Admin', ADMIN_ID);
  assert.equal(selfReview.allowed, false);
  assert.equal(selfReview.canApprove, false);
  assert.equal(selfReview.canReject, false);

  // Student and Faculty blocked at service queue boundary too
  await assert.rejects(
    () => fetchAuthorityBookings('Faculty'),
    (err) => err instanceof BookingServiceError && err.code === 'UNAUTHORIZED',
  );

  // Faculty cannot view another student's attachment
  assert.equal(
    canViewBookingAttachment(pendingBooking, FACULTY_ID, 'Faculty').allowed,
    false,
  );
});

test('Direct booking creation and cancellation remain auto-confirmed and unaffected', async () => {
  const directBooking = makeBookingRecord({
    id: 'BMS-20261204-DIR001',
    dbId: DIRECT_BOOKING_ID,
    status: 'Confirmed',
    approvalAuthority: undefined,
  });

  assert.equal(canCancelBooking(directBooking).allowed, true);
  assert.equal(canReviewBooking(directBooking, 'Admin', ADMIN_ID).allowed, false);

  supabaseMockModule.__setMockSupabaseClient({
    rpc: async (fnName) => ({
      data: [
        {
          id: DIRECT_BOOKING_ID,
          reference_code: 'BMS-20261204-DIR001',
          space_id: SPACE_DIRECT_ID,
          space_slug: 'classroom-101',
          space_name: 'Classroom 101',
          space_code: 'CR-101',
          space_category: 'Classrooms',
          building: 'Block B',
          floor: 'First',
          user_id: STUDENT_ID,
          booking_date: '2099-12-20',
          start_time: '14:00:00',
          end_time: '15:00:00',
          participant_count: 20,
          purpose: 'Academic Lecture',
          custom_purpose: null,
          additional_notes: null,
          status: fnName === 'cancel_booking' ? 'Cancelled' : 'Confirmed',
          approval_authority: null,
          created_at: '2026-12-04T15:00:00Z',
        },
      ],
      error: null,
    }),
  });

  try {
    const created = await createBooking({
      spaceId: SPACE_DIRECT_ID,
      bookingDate: '2099-12-20',
      startTime: '14:00',
      endTime: '15:00',
      participantCount: 20,
      purpose: 'Academic Lecture',
    });
    assert.equal(created.status, 'Confirmed');
    assert.equal(created.approvalAuthority, undefined);

    const cancelled = await cancelBooking(DIRECT_BOOKING_ID);
    assert.equal(cancelled.status, 'Cancelled');
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});
