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

// Minimal synchronous TypeScript + `@/` alias hook so Node's native test runner
// executes the real frontend TypeScript modules directly without modifying Vite config
// or altering `import.meta.env.VITE_*` static replacements in `supabase.ts`.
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
const validationModule = await import('@/utils/bookingValidation');
const attachmentModule = await import('@/services/attachmentService');
const bookingServiceModule = await import('@/services/bookingService');

const {
  validatePermissionLetterFile,
  validatePermissionLetterFileDetailed,
  inspectPermissionLetterContent,
  MAX_PERMISSION_LETTER_FILE_SIZE_BYTES,
} = validationModule;

const {
  AttachmentServiceError,
  PERMISSION_LETTERS_BUCKET,
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  MIN_SIGNED_URL_TTL_SECONDS,
  MAX_SIGNED_URL_TTL_SECONDS,
  buildPermissionLetterStoragePath,
  isValidPermissionLetterStoragePath,
  uploadPermissionLetter,
  deleteUnlinkedPermissionLetter,
  cleanupFailedBookingAttachment,
  createSignedAttachmentUrl,
} = attachmentModule;

const TEST_USER_ID = '11111111-2222-4333-8444-555555555555';
const OTHER_USER_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const TEXT_BYTES = new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e]);

function makeFile(bytes, name, type) {
  return new File([bytes], name, { type });
}

function createMockSupabaseClient(overrides = {}) {
  const calls = {
    bucketNames: [],
    uploads: [],
    removes: [],
    signedUrls: [],
  };

  const client = {
    auth: {
      getUser:
        overrides.getUser ??
        (async () => ({
          data: { user: { id: TEST_USER_ID } },
          error: null,
        })),
    },
    storage: {
      from(bucketId) {
        calls.bucketNames.push(bucketId);
        return {
          upload: async (storagePath, fileBody, options) => {
            calls.uploads.push({ bucketId, storagePath, fileBody, options });
            if (overrides.upload) {
              return overrides.upload(storagePath, fileBody, options);
            }
            return { data: { path: storagePath }, error: null };
          },
          remove: async (paths) => {
            calls.removes.push({ bucketId, paths });
            if (overrides.remove) {
              return overrides.remove(paths);
            }
            return { data: paths.map((name) => ({ name })), error: null };
          },
          createSignedUrl: async (storagePath, expiresIn, options) => {
            calls.signedUrls.push({ bucketId, storagePath, expiresIn, options });
            if (overrides.createSignedUrl) {
              return overrides.createSignedUrl(storagePath, expiresIn, options);
            }
            return {
              data: {
                signedUrl: `https://example.supabase.co/storage/v1/object/sign/permission-letters/${storagePath}?token=mock`,
              },
              error: null,
            };
          },
        };
      },
    },
  };

  return { client, calls };
}

test('validation accepts valid PDF, JPG, JPEG, and PNG files including 5 MB boundary', async () => {
  const validCases = [
    makeFile(PDF_BYTES, 'Department_Letter.PDF', 'application/pdf'),
    makeFile(JPEG_BYTES, 'hod-approval.jpg', 'image/jpeg'),
    makeFile(JPEG_BYTES, 'hod-approval.jpeg', 'image/jpeg'),
    makeFile(PNG_BYTES, 'signed-letter.png', 'image/png'),
  ];

  for (const file of validCases) {
    assert.equal(validatePermissionLetterFile(file, 5), null);
    const inspected = await inspectPermissionLetterContent(file, 5);
    assert.equal(inspected.valid, true);
  }

  // Exact 5 MB boundary should succeed
  const exact5Mb = new Uint8Array(MAX_PERMISSION_LETTER_FILE_SIZE_BYTES);
  exact5Mb.set(PDF_BYTES, 0);
  const boundaryFile = makeFile(exact5Mb, 'boundary.pdf', 'application/pdf');
  const boundaryResult = await inspectPermissionLetterContent(boundaryFile, 5);
  assert.equal(boundaryResult.valid, true);
});

test('validation rejects empty files, oversized files, missing/unsupported MIME, extension mismatch, invalid filenames, and spoofed bytes', async () => {
  // Empty file
  const emptyPdf = makeFile(new Uint8Array(0), 'empty.pdf', 'application/pdf');
  assert.equal(
    validatePermissionLetterFileDetailed(emptyPdf, 5).errorCode,
    'EMPTY_FILE',
  );

  // Oversized (> 5 MB), even if caller mistakenly passes higher limit (e.g. 10 MB)
  const over5Mb = new Uint8Array(MAX_PERMISSION_LETTER_FILE_SIZE_BYTES + 1);
  over5Mb.set(PDF_BYTES, 0);
  const largeFile = makeFile(over5Mb, 'huge.pdf', 'application/pdf');
  assert.equal(
    validatePermissionLetterFileDetailed(largeFile, 10).errorCode,
    'FILE_TOO_LARGE',
  );

  // Missing MIME type must NOT bypass validation
  const missingMime = makeFile(PDF_BYTES, 'letter.pdf', '');
  assert.equal(
    validatePermissionLetterFileDetailed(missingMime, 5).errorCode,
    'UNSUPPORTED_FILE_TYPE',
  );

  // Unsupported MIME type
  const svgFile = makeFile(TEXT_BYTES, 'diagram.svg', 'image/svg+xml');
  assert.equal(
    validatePermissionLetterFileDetailed(svgFile, 5).errorCode,
    'UNSUPPORTED_FILE_TYPE',
  );

  // Extension vs declared MIME mismatch
  const mismatchedExt = makeFile(PDF_BYTES, 'image.png', 'application/pdf');
  assert.equal(
    validatePermissionLetterFileDetailed(mismatchedExt, 5).errorCode,
    'UNSUPPORTED_FILE_TYPE',
  );

  // Invalid filenames (path traversal, separators, NUL byte, missing stem, >255 chars)
  const badFilenames = [
    '',
    '   ',
    '../secret.pdf',
    'nested/letter.pdf',
    'nested\\letter.pdf',
    '.pdf',
    'bad\u0000name.pdf',
    `${'a'.repeat(252)}.pdf`,
  ];
  for (const name of badFilenames) {
    const f = makeFile(PDF_BYTES, name, 'application/pdf');
    assert.equal(
      validatePermissionLetterFileDetailed(f, 5).errorCode,
      'INVALID_FILENAME',
      `Expected INVALID_FILENAME for ${JSON.stringify(name)}`,
    );
  }

  // Spoofed magic bytes (claims PDF but contains text/HTML or PNG)
  const spoofedTextAsPdf = makeFile(TEXT_BYTES, 'spoof.pdf', 'application/pdf');
  const spoofResult = await inspectPermissionLetterContent(spoofedTextAsPdf, 5);
  assert.equal(spoofResult.valid, false);
  assert.equal(spoofResult.errorCode, 'UNSUPPORTED_FILE_TYPE');

  const pngBytesClaimingPdf = makeFile(PNG_BYTES, 'spoof2.pdf', 'application/pdf');
  const spoofResult2 = await inspectPermissionLetterContent(pngBytesClaimingPdf, 5);
  assert.equal(spoofResult2.valid, false);
  assert.equal(spoofResult2.errorCode, 'UNSUPPORTED_FILE_TYPE');
});

test('storage paths strictly enforce <user-uuid>/<random-uuid>.<ext> format', () => {
  const generated = buildPermissionLetterStoragePath(
    TEST_USER_ID.toUpperCase(),
    'pdf',
  );
  assert.match(
    generated,
    new RegExp(
      `^${TEST_USER_ID}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.pdf$`,
    ),
  );
  assert.equal(isValidPermissionLetterStoragePath(generated, TEST_USER_ID), true);
  assert.equal(isValidPermissionLetterStoragePath(generated, OTHER_USER_ID), false);

  for (const invalidPath of [
    '',
    ` ${generated}`,
    `${TEST_USER_ID}/not-a-uuid.pdf`,
    `${TEST_USER_ID}/sub/${TEST_USER_ID}.pdf`,
    `${TEST_USER_ID}/../${OTHER_USER_ID}/${TEST_USER_ID}.pdf`,
    `${TEST_USER_ID}/${TEST_USER_ID}.exe`,
  ]) {
    assert.equal(isValidPermissionLetterStoragePath(invalidPath), false);
  }
});

test('uploadPermissionLetter uploads safely to permission-letters and blocks pre-upload spoofing or auth failures', async () => {
  const { client, calls } = createMockSupabaseClient();
  const pdfFile = makeFile(PDF_BYTES, 'Approval.PDF', 'application/pdf');

  const uploaded = await uploadPermissionLetter({
    file: pdfFile,
    userId: TEST_USER_ID,
    client,
  });

  assert.equal(calls.uploads.length, 1);
  assert.equal(calls.uploads[0].bucketId, PERMISSION_LETTERS_BUCKET);
  assert.equal(calls.uploads[0].options.contentType, 'application/pdf');
  assert.equal(calls.uploads[0].options.upsert, false);
  assert.equal(
    isValidPermissionLetterStoragePath(uploaded.storagePath, TEST_USER_ID),
    true,
  );
  assert.equal(uploaded.storagePath.endsWith('.pdf'), true);
  assert.equal(uploaded.originalFilename, 'Approval.PDF');
  assert.equal(uploaded.fileType, 'application/pdf');
  assert.equal(uploaded.fileSize, PDF_BYTES.length);

  // Spoofed file must fail BEFORE any Storage upload call
  const { client: spoofClient, calls: spoofCalls } = createMockSupabaseClient();
  const spoofFile = makeFile(TEXT_BYTES, 'evil.pdf', 'application/pdf');
  await assert.rejects(
    () => uploadPermissionLetter({ file: spoofFile, client: spoofClient }),
    (err) => err instanceof AttachmentServiceError && err.code === 'UNSUPPORTED_FILE_TYPE',
  );
  assert.equal(spoofCalls.uploads.length, 0);

  // User mismatch must fail with PERMISSION_DENIED before upload
  const { client: mismatchClient, calls: mismatchCalls } =
    createMockSupabaseClient();
  await assert.rejects(
    () =>
      uploadPermissionLetter({
        file: pdfFile,
        userId: OTHER_USER_ID,
        client: mismatchClient,
      }),
    (err) => err instanceof AttachmentServiceError && err.code === 'PERMISSION_DENIED',
  );
  assert.equal(mismatchCalls.uploads.length, 0);

  // Unauthenticated session fails with UNAUTHORIZED
  const { client: anonClient } = createMockSupabaseClient({
    getUser: async () => ({ data: { user: null }, error: null }),
  });
  await assert.rejects(
    () => uploadPermissionLetter({ file: pdfFile, client: anonClient }),
    (err) => err instanceof AttachmentServiceError && err.code === 'UNAUTHORIZED',
  );

  // RLS / network upload errors map cleanly and never leak storagePath
  const { client: rlsClient } = createMockSupabaseClient({
    upload: async (pathInBucket) => ({
      data: null,
      error: {
        message: `new row violates row-level security policy for ${pathInBucket}`,
        status: 403,
      },
    }),
  });
  await assert.rejects(
    () => uploadPermissionLetter({ file: pdfFile, client: rlsClient }),
    (err) =>
      err instanceof AttachmentServiceError &&
      err.code === 'PERMISSION_DENIED' &&
      !err.message.includes(TEST_USER_ID),
  );

  const { client: netClient } = createMockSupabaseClient({
    upload: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  await assert.rejects(
    () => uploadPermissionLetter({ file: pdfFile, client: netClient }),
    (err) => err instanceof AttachmentServiceError && err.code === 'NETWORK_ERROR',
  );
});

test('deleteUnlinkedPermissionLetter & cleanupFailedBookingAttachment enforce owner paths and handle RLS blocks safely', async () => {
  const validOwnPath = `${TEST_USER_ID}/aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff.pdf`;
  const otherPath = `${OTHER_USER_ID}/aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff.pdf`;

  const { client, calls } = createMockSupabaseClient();
  await deleteUnlinkedPermissionLetter({ storagePath: validOwnPath, client });
  assert.equal(calls.removes.length, 1);
  assert.deepEqual(calls.removes[0].paths, [validOwnPath]);

  // Cross-user path rejected before calling Storage
  const { client: crossClient, calls: crossCalls } = createMockSupabaseClient();
  await assert.rejects(
    () => deleteUnlinkedPermissionLetter({ storagePath: otherPath, client: crossClient }),
    (err) => err instanceof AttachmentServiceError && err.code === 'PERMISSION_DENIED',
  );
  assert.equal(crossCalls.removes.length, 0);

  // Linked file blocked by RLS (remove returns empty array)
  const { client: linkedClient } = createMockSupabaseClient({
    remove: async () => ({ data: [], error: null }),
  });
  await assert.rejects(
    () =>
      deleteUnlinkedPermissionLetter({
        storagePath: validOwnPath,
        client: linkedClient,
      }),
    (err) => err instanceof AttachmentServiceError && err.code === 'CLEANUP_FAILED',
  );

  // Rollback helper swallows cleanup errors safely without throwing
  const cleanupResult = await cleanupFailedBookingAttachment({
    storagePath: validOwnPath,
    client: linkedClient,
  });
  assert.equal(cleanupResult.cleaned, false);
  assert.equal(cleanupResult.error?.code, 'CLEANUP_FAILED');
});

test('createSignedAttachmentUrl creates short-lived signed URLs, caps TTL, and rejects unauthorized/public URL usage', async () => {
  const authorityReadablePath = `${OTHER_USER_ID}/99999999-bbbb-4ccc-8ddd-ffffffffffff.png`;
  const { client, calls } = createMockSupabaseClient();

  // Default TTL
  const defaultResult = await createSignedAttachmentUrl({
    storagePath: authorityReadablePath,
    client,
  });
  assert.equal(defaultResult.expiresInSeconds, DEFAULT_SIGNED_URL_TTL_SECONDS);
  assert.equal(calls.signedUrls[0].expiresIn, DEFAULT_SIGNED_URL_TTL_SECONDS);
  assert.match(defaultResult.signedUrl, /^https:\/\//);

  // Caps excessive TTL at MAX_SIGNED_URL_TTL_SECONDS (300s) and floors at MIN (15s)
  const capped = await createSignedAttachmentUrl({
    storagePath: authorityReadablePath,
    expiresInSeconds: 86400,
    downloadFilename: 'letter.png',
    client,
  });
  assert.equal(capped.expiresInSeconds, MAX_SIGNED_URL_TTL_SECONDS);
  assert.equal(calls.signedUrls[1].expiresIn, MAX_SIGNED_URL_TTL_SECONDS);
  assert.deepEqual(calls.signedUrls[1].options, { download: 'letter.png' });

  const floored = await createSignedAttachmentUrl({
    storagePath: authorityReadablePath,
    expiresInSeconds: 2,
    client,
  });
  assert.equal(floored.expiresInSeconds, MIN_SIGNED_URL_TTL_SECONDS);

  // Invalid TTL or invalid path rejected
  await assert.rejects(
    () =>
      createSignedAttachmentUrl({
        storagePath: authorityReadablePath,
        expiresInSeconds: 0,
        client,
      }),
    (err) => err instanceof AttachmentServiceError && err.code === 'VALIDATION_ERROR',
  );

  await assert.rejects(
    () =>
      createSignedAttachmentUrl({
        storagePath: '../bad/path.pdf',
        client,
      }),
    (err) => err instanceof AttachmentServiceError && err.code === 'VALIDATION_ERROR',
  );

  // Unauthorized / permission denied / missing object error mapping
  const { client: deniedClient } = createMockSupabaseClient({
    createSignedUrl: async () => ({
      data: null,
      error: { message: 'Permission denied', status: 403 },
    }),
  });
  await assert.rejects(
    () =>
      createSignedAttachmentUrl({
        storagePath: authorityReadablePath,
        client: deniedClient,
      }),
    (err) => err instanceof AttachmentServiceError && err.code === 'PERMISSION_DENIED',
  );

  const { client: missingClient } = createMockSupabaseClient({
    createSignedUrl: async () => ({
      data: null,
      error: { message: 'Object not found', status: 404 },
    }),
  });
  await assert.rejects(
    () =>
      createSignedAttachmentUrl({
        storagePath: authorityReadablePath,
        client: missingClient,
      }),
    (err) => err instanceof AttachmentServiceError && err.code === 'NOT_FOUND',
  );
});

test('attachmentService never uses public storage URLs', () => {
  const source = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'services/attachmentService.ts'),
    'utf8',
  );
  assert.doesNotMatch(source, /getPublicUrl/);
});

test('bookingService createBooking works cleanly with and without attachment metadata', async () => {
  const rpcCalls = [];
  const sampleSpaceId = '22222222-3333-4444-8555-666666666666';
  const sampleBookingId = '33333333-4444-4555-8666-777777777777';
  const sampleAttachmentId = '44444444-5555-4666-8777-888888888888';
  const attachmentPath = `${TEST_USER_ID}/55555555-6666-4777-8888-999999999999.pdf`;

  supabaseMockModule.__setMockSupabaseClient({
    rpc: async (fnName, params) => {
      rpcCalls.push({ fnName, params });
      return {
        data: [
          {
            id: sampleBookingId,
            reference_code: 'BMS-20261204-ABC123',
            space_id: sampleSpaceId,
            space_slug: 'auditorium-main',
            space_name: 'Main Auditorium',
            space_code: 'AUD-01',
            space_category: 'Auditorium',
            building: 'Academic Block A',
            floor: 'Ground Floor',
            user_id: TEST_USER_ID,
            booking_date: '2026-12-10',
            start_time: '10:00:00',
            end_time: '12:00:00',
            participant_count: 100,
            purpose: 'Seminar',
            custom_purpose: null,
            additional_notes: null,
            status: 'Pending Approval',
            approval_authority: 'Principal / Registrar',
            created_at: '2026-12-04T14:00:00Z',
            attachment_id: params.p_attachment_path ? sampleAttachmentId : null,
            attachment_filename: params.p_attachment_filename ?? null,
            attachment_storage_path: params.p_attachment_path ?? null,
            attachment_file_type: params.p_attachment_type ?? null,
            attachment_file_size: params.p_attachment_size ?? null,
            attachment_uploaded_at: params.p_attachment_path
              ? '2026-12-04T14:00:00Z'
              : null,
          },
        ],
        error: null,
      };
    },
  });

  try {
    // 1. Existing booking creation without attachment passes null attachment params
    const plainBooking = await bookingServiceModule.createBooking({
      spaceId: sampleSpaceId,
      bookingDate: '2026-12-10',
      startTime: '10:00',
      endTime: '12:00',
      participantCount: 10,
      purpose: 'Group Study',
    });
    assert.equal(rpcCalls[0].fnName, 'create_booking');
    assert.equal(rpcCalls[0].params.p_attachment_path, null);
    assert.equal(plainBooking.attachment, undefined);
    assert.equal(plainBooking.permissionLetterFileName, undefined);

    // 2. Booking creation with validated attachment metadata maps attachment cleanly
    const attachedBooking = await bookingServiceModule.createBooking({
      spaceId: sampleSpaceId,
      bookingDate: '2026-12-10',
      startTime: '10:00',
      endTime: '12:00',
      participantCount: 100,
      purpose: 'Seminar',
      attachment: {
        storagePath: attachmentPath,
        originalFilename: 'dean-permission.pdf',
        fileType: 'application/pdf',
        fileSize: 2048,
      },
    });
    assert.equal(rpcCalls[1].params.p_attachment_path, attachmentPath);
    assert.equal(rpcCalls[1].params.p_attachment_filename, 'dean-permission.pdf');
    assert.equal(rpcCalls[1].params.p_attachment_type, 'application/pdf');
    assert.equal(rpcCalls[1].params.p_attachment_size, 2048);
    assert.equal(attachedBooking.permissionLetterFileName, 'dean-permission.pdf');
    assert.equal(attachedBooking.attachment?.id, sampleAttachmentId);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});
