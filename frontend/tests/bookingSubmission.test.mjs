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
  uploadPermissionLetter,
  cleanupFailedBookingAttachment,
} = await import('@/services/attachmentService');
const { BookingServiceError, submitBookingRequest } = await import(
  '@/services/bookingService'
);
const { validateBookingForm, MAX_PERMISSION_LETTER_FILE_SIZE_BYTES } =
  await import('@/utils/bookingValidation');

const USER_ID = '11111111-2222-4333-8444-555555555555';
const SPACE_UUID = '22222222-3333-4444-8555-666666666666';
const BOOKING_UUID = '33333333-4444-4555-8666-777777777777';
const ATTACHMENT_UUID = '44444444-5555-4666-8777-888888888888';

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const TEXT_BYTES = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21]);

function makeFile(bytes, name, type) {
  return new File([bytes], name, { type });
}

function makeStorageAndRpcHarness(options = {}) {
  const events = [];
  const storageClient = {
    auth: {
      getUser: async () => ({ data: { user: { id: USER_ID } }, error: null }),
    },
    storage: {
      from(bucketId) {
        return {
          upload: async (storagePath, _file, uploadOpts) => {
            events.push({ type: 'upload', bucketId, storagePath, uploadOpts });
            if (options.uploadError) {
              return { data: null, error: options.uploadError };
            }
            return { data: { path: storagePath }, error: null };
          },
          remove: async (paths) => {
            events.push({ type: 'remove', bucketId, paths });
            if (options.removeThrows) {
              throw options.removeThrows;
            }
            if (options.removeError) {
              return { data: null, error: options.removeError };
            }
            if (options.removeEmpty) {
              return { data: [], error: null };
            }
            return { data: paths.map((name) => ({ name })), error: null };
          },
          createSignedUrl: async () => {
            throw new Error('Signed URLs are not part of Phase 05E.5.3 submission');
          },
        };
      },
    },
  };

  supabaseMockModule.__setMockSupabaseClient({
    rpc: async (fnName, params) => {
      events.push({ type: 'rpc', fnName, params });
      if (options.rpcError) {
        return { data: null, error: options.rpcError };
      }
      return {
        data: [
          {
            id: BOOKING_UUID,
            reference_code: 'BMS-20261204-XYZ789',
            space_id: SPACE_UUID,
            space_slug: 'auditorium-main',
            space_name: 'Main Auditorium',
            space_code: 'AUD-01',
            space_category: 'Auditorium',
            building: 'Academic Block A',
            floor: 'Ground Floor',
            user_id: USER_ID,
            booking_date: params.p_booking_date,
            start_time: `${params.p_start_time}:00`,
            end_time: `${params.p_end_time}:00`,
            participant_count: params.p_participant_count,
            purpose: params.p_purpose,
            custom_purpose: params.p_custom_purpose,
            additional_notes: params.p_additional_notes,
            status: params.p_attachment_path ? 'Pending Approval' : 'Confirmed',
            approval_authority: params.p_attachment_path
              ? 'Principal / Registrar'
              : null,
            created_at: '2026-12-04T15:00:00Z',
            attachment_id: params.p_attachment_path ? ATTACHMENT_UUID : null,
            attachment_filename: params.p_attachment_filename,
            attachment_storage_path: params.p_attachment_path,
            attachment_file_type: params.p_attachment_type,
            attachment_file_size: params.p_attachment_size,
            attachment_uploaded_at: params.p_attachment_path
              ? '2026-12-04T15:00:00Z'
              : null,
          },
        ],
        error: null,
      };
    },
  });

  return {
    events,
    deps: {
      uploadAttachment: (input) =>
        uploadPermissionLetter({ ...input, client: storageClient }),
      cleanupAttachment: (input) =>
        cleanupFailedBookingAttachment({ ...input, client: storageClient }),
    },
  };
}

test('Phase 05E.5.3: successful permission letter upload and atomic booking creation', async () => {
  const { events, deps } = makeStorageAndRpcHarness();
  const stages = [];
  const pdfFile = makeFile(PDF_BYTES, 'hod-signed.pdf', 'application/pdf');

  try {
    const booking = await submitBookingRequest({
      spaceId: SPACE_UUID,
      bookingDate: '2026-12-12',
      startTime: '10:00',
      endTime: '12:00',
      participantCount: 120,
      purpose: 'Seminar',
      additionalNotes: 'Need projector',
      userId: USER_ID,
      permissionLetterFile: pdfFile,
      requiresPermissionLetter: true,
      maxFileSizeMb: 5,
      onStageChange: (stage) => stages.push(stage),
      deps,
    });

    assert.deepEqual(stages, ['uploading', 'submitting']);
    assert.equal(events.length, 2);
    assert.equal(events[0].type, 'upload');
    assert.equal(events[1].type, 'rpc');
    assert.equal(events[1].params.p_attachment_path, events[0].storagePath);
    assert.equal(events[1].params.p_attachment_filename, 'hod-signed.pdf');
    assert.equal(events[1].params.p_attachment_type, 'application/pdf');
    assert.equal(events[1].params.p_attachment_size, PDF_BYTES.length);
    assert.equal(booking.permissionLetterFileName, 'hod-signed.pdf');
    assert.equal(booking.attachment?.storagePath, events[0].storagePath);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 05E.5.3: missing mandatory permission letter fails before upload or RPC', async () => {
  const { events, deps } = makeStorageAndRpcHarness();

  try {
    await assert.rejects(
      () =>
        submitBookingRequest({
          spaceId: SPACE_UUID,
          bookingDate: '2026-12-12',
          startTime: '10:00',
          endTime: '12:00',
          participantCount: 50,
          purpose: 'Seminar',
          userId: USER_ID,
          permissionLetterFile: null,
          requiresPermissionLetter: true,
          maxFileSizeMb: 5,
          deps,
        }),
      (err) =>
        err instanceof BookingServiceError &&
        err.code === 'PERMISSION_LETTER_REQUIRED',
    );
    assert.equal(events.length, 0);

    const formErrors = validateBookingForm(
      {
        bookingDate: '2026-12-12',
        startTime: '10:00',
        endTime: '12:00',
        participantCount: '50',
        purpose: 'Seminar',
        customPurpose: '',
        additionalNotes: '',
        permissionLetterFile: null,
      },
      {
        id: 'auditorium-main',
        name: 'Main Auditorium',
        code: 'AUD-01',
        category: 'Auditorium',
        broadCategory: 'Auditoriums & Seminar Halls',
        building: 'Block A',
        floor: 'Ground Floor',
        capacity: 300,
        status: 'Available',
        facilities: [],
        description: '',
        permittedActivities: [],
      },
      {
        bookingType: 'Approval Required',
        requiresApproval: true,
        requiresPermissionLetter: true,
        approvalAuthority: 'Principal / Registrar',
        instructions: [],
        maxFileSizeMb: 5,
      },
      '2026-12-04',
    );
    assert.ok(formErrors.permissionLetterFile);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 05E.5.3: invalid MIME, mismatched extension, oversized, and empty files fail before Storage or RPC', async () => {
  const { events, deps } = makeStorageAndRpcHarness();

  const over5Mb = new Uint8Array(MAX_PERMISSION_LETTER_FILE_SIZE_BYTES + 1);
  over5Mb.set(PDF_BYTES, 0);

  const badInputs = [
    {
      file: makeFile(TEXT_BYTES, 'script.exe', 'application/octet-stream'),
      expectedCode: 'UNSUPPORTED_FILE_TYPE',
    },
    {
      file: makeFile(PDF_BYTES, 'photo.png', 'application/pdf'),
      expectedCode: 'UNSUPPORTED_FILE_TYPE',
    },
    {
      file: makeFile(TEXT_BYTES, 'spoofed.pdf', 'application/pdf'),
      expectedCode: 'UNSUPPORTED_FILE_TYPE',
    },
    {
      file: makeFile(over5Mb, 'too-big.pdf', 'application/pdf'),
      expectedCode: 'FILE_TOO_LARGE',
    },
    {
      file: makeFile(new Uint8Array(0), 'empty.pdf', 'application/pdf'),
      expectedCode: 'EMPTY_FILE',
    },
  ];

  try {
    for (const testCase of badInputs) {
      await assert.rejects(
        () =>
          submitBookingRequest({
            spaceId: SPACE_UUID,
            bookingDate: '2026-12-12',
            startTime: '10:00',
            endTime: '12:00',
            participantCount: 20,
            purpose: 'Seminar',
            userId: USER_ID,
            permissionLetterFile: testCase.file,
            requiresPermissionLetter: true,
            maxFileSizeMb: 5,
            deps,
          }),
        (err) =>
          err instanceof AttachmentServiceError &&
          err.code === testCase.expectedCode,
      );
    }
    assert.equal(events.length, 0);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 05E.5.3: upload failure aborts before createBooking and skips cleanup', async () => {
  const { events, deps } = makeStorageAndRpcHarness({
    uploadError: { message: 'new row violates row-level security policy', status: 403 },
  });
  const pdfFile = makeFile(PDF_BYTES, 'letter.pdf', 'application/pdf');

  try {
    await assert.rejects(
      () =>
        submitBookingRequest({
          spaceId: SPACE_UUID,
          bookingDate: '2026-12-12',
          startTime: '10:00',
          endTime: '12:00',
          participantCount: 20,
          purpose: 'Seminar',
          userId: USER_ID,
          permissionLetterFile: pdfFile,
          requiresPermissionLetter: true,
          deps,
        }),
      (err) =>
        err instanceof AttachmentServiceError && err.code === 'PERMISSION_DENIED',
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'upload');
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 05E.5.3: booking RPC failure cleans up newly uploaded unlinked file and preserves original booking error', async () => {
  const { events, deps } = makeStorageAndRpcHarness({
    rpcError: {
      code: '23P01',
      message: 'BOOKING_SLOT_CONFLICT: Time slot overlaps.',
    },
  });
  const pdfFile = makeFile(PDF_BYTES, 'letter.pdf', 'application/pdf');

  try {
    await assert.rejects(
      () =>
        submitBookingRequest({
          spaceId: SPACE_UUID,
          bookingDate: '2026-12-12',
          startTime: '10:00',
          endTime: '12:00',
          participantCount: 20,
          purpose: 'Seminar',
          userId: USER_ID,
          permissionLetterFile: pdfFile,
          requiresPermissionLetter: true,
          deps,
        }),
      (err) => err instanceof BookingServiceError && err.code === 'SLOT_CONFLICT',
    );

    assert.equal(events.length, 3);
    assert.equal(events[0].type, 'upload');
    assert.equal(events[1].type, 'rpc');
    assert.equal(events[2].type, 'remove');
    assert.deepEqual(events[2].paths, [events[0].storagePath]);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 05E.5.3: failed or RLS-blocked cleanup preserves original booking error without masking it', async () => {
  const { events, deps } = makeStorageAndRpcHarness({
    rpcError: {
      code: '23514',
      message: 'Booking date cannot be in the past.',
    },
    removeEmpty: true,
  });
  const pdfFile = makeFile(PDF_BYTES, 'letter.pdf', 'application/pdf');

  try {
    await assert.rejects(
      () =>
        submitBookingRequest({
          spaceId: SPACE_UUID,
          bookingDate: '2026-12-12',
          startTime: '10:00',
          endTime: '12:00',
          participantCount: 20,
          purpose: 'Seminar',
          userId: USER_ID,
          permissionLetterFile: pdfFile,
          requiresPermissionLetter: true,
          deps,
        }),
      (err) =>
        err instanceof BookingServiceError &&
        err.code === 'VALIDATION_ERROR' &&
        err.message === 'Booking date cannot be in the past.',
    );

    assert.equal(events.length, 3);
    assert.equal(events[2].type, 'remove');
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 05E.5.3: spaces not requiring permission letters work cleanly without Storage calls', async () => {
  const { events, deps } = makeStorageAndRpcHarness();
  const stages = [];

  try {
    const booking = await submitBookingRequest({
      spaceId: SPACE_UUID,
      bookingDate: '2026-12-12',
      startTime: '14:00',
      endTime: '15:00',
      participantCount: 8,
      purpose: 'Group Study',
      userId: USER_ID,
      permissionLetterFile: null,
      requiresPermissionLetter: false,
      onStageChange: (stage) => stages.push(stage),
      deps,
    });

    assert.deepEqual(stages, ['submitting']);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'rpc');
    assert.equal(events[0].params.p_attachment_path, null);
    assert.equal(booking.status, 'Confirmed');
    assert.equal(booking.attachment, undefined);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 05E.5.3: BookingFormPage integrates upload/cleanup safely without Phase 05E.5.4 viewing or secret exposure', () => {
  const pageSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/BookingFormPage.tsx'),
    'utf8',
  );
  assert.match(pageSource, /submitBookingRequest/);
  assert.match(pageSource, /inspectPermissionLetterContent/);
  assert.match(pageSource, /AttachmentServiceError/);
  assert.match(pageSource, /submittingRef\.current/);
  assert.match(pageSource, /submissionStage/);
  assert.doesNotMatch(pageSource, /cloud upload enables in Phase 05E\.5/i);
  assert.doesNotMatch(pageSource, /createSignedAttachmentUrl/);
  assert.doesNotMatch(pageSource, /getPublicUrl/);
});
