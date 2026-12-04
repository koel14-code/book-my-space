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
  formatCampusDate,
  formatCampusTimeRange,
  formatCampusDateTime,
} = await import('@/utils/bookingAvailability');
const {
  DEFAULT_MY_BOOKINGS_FILTERS,
  hasActiveBookingFilters,
  isDateRangeInverted,
  filterMyBookings,
  isBookingEligibleForBookAgain,
  buildBookAgainPrefill,
  getBookAgainLocationState,
  parseBookAgainLocationState,
} = await import('@/utils/bookingFilters');
const {
  fetchMyNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getNotificationTargetPath,
  NotificationServiceError,
} = await import('@/services/notificationService');

const USER_ID = '11111111-2222-4333-8444-555555555555';
const NOTIF_ID = '22222222-3333-4444-8555-666666666666';
const BOOKING_UUID = '33333333-4444-4555-8666-777777777777';

function createBooking(overrides = {}) {
  return {
    id: 'BMS-20261204-AAAAAA',
    dbId: BOOKING_UUID,
    referenceCode: 'BMS-20261204-AAAAAA',
    spaceId: 'seminar-hall-1',
    spaceDbId: '44444444-5555-4666-8777-888888888888',
    spaceName: 'Seminar Hall 1',
    spaceCode: 'AB1-101',
    spaceCategory: 'Seminar Rooms',
    building: 'Academic Block 1',
    floor: '1st Floor',
    userId: USER_ID,
    bookingDate: '2026-12-04',
    startTime: '10:00',
    endTime: '12:00',
    participantCount: 40,
    purpose: 'Workshop',
    status: 'Confirmed',
    createdAt: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

test('Phase 06B IST formatting renders campus dates, time ranges, overnight slots, and UTC timestamps consistently in Asia/Kolkata', () => {
  assert.equal(formatCampusDate('2026-12-04'), '04 Dec 2026');
  assert.equal(formatCampusTimeRange('09:30', '11:30'), '09:30 – 11:30 IST');
  assert.equal(
    formatCampusTimeRange('22:00', '02:00'),
    '22:00 – 02:00 IST (+1 day)',
  );

  // 2026-12-04T18:30:00Z === 2026-12-05 00:00 IST
  const formattedIstMidnight = formatCampusDateTime('2026-12-04T18:30:00.000Z');
  assert.match(formattedIstMidnight, /05 Dec 2026/);
  assert.match(formattedIstMidnight, /12:00 AM IST$/);
});

test('Phase 06B My Bookings filtering searches by space name or booking ID and filters by status and IST date range', () => {
  const sampleBookings = [
    createBooking({
      id: 'BMS-20261204-CONF01',
      referenceCode: 'BMS-20261204-CONF01',
      spaceName: 'Main Auditorium',
      bookingDate: '2026-12-04',
      status: 'Confirmed',
    }),
    createBooking({
      id: 'BMS-20261206-PEND02',
      referenceCode: 'BMS-20261206-PEND02',
      spaceName: 'Robotics Innovation Lab',
      bookingDate: '2026-12-06',
      status: 'Pending Approval',
    }),
    createBooking({
      id: 'BMS-20261210-REJ003',
      referenceCode: 'BMS-20261210-REJ003',
      spaceName: 'Chemistry Teaching Lab',
      bookingDate: '2026-12-10',
      status: 'Rejected',
    }),
  ];

  assert.equal(hasActiveBookingFilters(DEFAULT_MY_BOOKINGS_FILTERS), false);
  assert.equal(
    filterMyBookings(sampleBookings, DEFAULT_MY_BOOKINGS_FILTERS).length,
    3,
  );

  // Search by space name
  const byName = filterMyBookings(sampleBookings, {
    ...DEFAULT_MY_BOOKINGS_FILTERS,
    query: 'robotics',
  });
  assert.deepEqual(
    byName.map((b) => b.referenceCode),
    ['BMS-20261206-PEND02'],
  );

  // Search by booking ID
  const byRef = filterMyBookings(sampleBookings, {
    ...DEFAULT_MY_BOOKINGS_FILTERS,
    query: 'rej003',
  });
  assert.deepEqual(
    byRef.map((b) => b.spaceName),
    ['Chemistry Teaching Lab'],
  );

  // Single date filter & range filter
  const singleDate = filterMyBookings(sampleBookings, {
    ...DEFAULT_MY_BOOKINGS_FILTERS,
    dateFrom: '2026-12-06',
    dateTo: '2026-12-06',
  });
  assert.deepEqual(
    singleDate.map((b) => b.referenceCode),
    ['BMS-20261206-PEND02'],
  );

  const rangeAndStatus = filterMyBookings(sampleBookings, {
    query: '',
    status: 'Confirmed',
    dateFrom: '2026-12-01',
    dateTo: '2026-12-05',
  });
  assert.deepEqual(
    rangeAndStatus.map((b) => b.referenceCode),
    ['BMS-20261204-CONF01'],
  );

  // Inverted range returns empty and triggers range warning helper
  assert.equal(isDateRangeInverted('2026-12-10', '2026-12-04'), true);
  assert.deepEqual(
    filterMyBookings(sampleBookings, {
      ...DEFAULT_MY_BOOKINGS_FILTERS,
      dateFrom: '2026-12-10',
      dateTo: '2026-12-04',
    }),
    [],
  );
});

test('Phase 06B Book Again allows only previous/closed bookings and sanitizes prefill without sensitive fields or past dates', () => {
  // 2026-12-04T08:00:00Z === 2026-12-04 13:30 IST
  const nowMiddayIst = new Date('2026-12-04T08:00:00.000Z');

  // Past Confirmed booking -> eligible
  const pastConfirmed = createBooking({
    bookingDate: '2026-12-04',
    startTime: '09:00',
    endTime: '11:00',
    status: 'Confirmed',
  });
  assert.equal(isBookingEligibleForBookAgain(pastConfirmed, nowMiddayIst), true);

  // Upcoming Confirmed booking -> NOT eligible
  const futureConfirmed = createBooking({
    bookingDate: '2026-12-04',
    startTime: '15:00',
    endTime: '17:00',
    status: 'Confirmed',
  });
  assert.equal(isBookingEligibleForBookAgain(futureConfirmed, nowMiddayIst), false);

  // Cancelled & Rejected -> eligible
  assert.equal(
    isBookingEligibleForBookAgain(
      createBooking({ bookingDate: '2026-12-12', status: 'Cancelled' }),
      nowMiddayIst,
    ),
    true,
  );
  assert.equal(
    isBookingEligibleForBookAgain(
      createBooking({ bookingDate: '2026-12-12', status: 'Rejected' }),
      nowMiddayIst,
    ),
    true,
  );

  // Custom purpose & notes prefill sanitization
  const customBooking = createBooking({
    purpose: 'Robotics Exhibition',
    customPurpose: 'Robotics Exhibition',
    additionalNotes: '  Need projector and mic  ',
    permissionLetterFileName: 'secret-signed-letter.pdf',
    attachment: {
      id: 'att-1',
      originalFilename: 'secret-signed-letter.pdf',
      storagePath: `${USER_ID}/file.pdf`,
      fileType: 'application/pdf',
      fileSize: 1024,
      uploadedAt: '2026-12-01T10:00:00Z',
    },
    rejectionReason: 'Previous conflict',
  });

  const prefill = buildBookAgainPrefill(customBooking);
  assert.equal(prefill.purpose, 'Other');
  assert.equal(prefill.customPurpose, 'Robotics Exhibition');
  assert.equal(prefill.startTime, '10:00');
  assert.equal(prefill.endTime, '12:00');
  assert.equal(prefill.participantCount, '40');
  assert.equal(prefill.additionalNotes, 'Need projector and mic');
  assert.equal('bookingDate' in prefill, false);
  assert.equal('attachment' in prefill, false);
  assert.equal('permissionLetterFile' in prefill, false);
  assert.equal('rejectionReason' in prefill, false);

  const locationState = getBookAgainLocationState(customBooking);
  const parsed = parseBookAgainLocationState(locationState);
  assert.deepEqual(parsed, prefill);
  assert.equal(parseBookAgainLocationState(null), null);
  assert.equal(parseBookAgainLocationState({ bookAgainPrefill: {} }), null);
});

test('Phase 06B notificationService reads owner notifications safely and marks read strictly via hardened RPCs', async () => {
  const queries = [];
  const rpcCalls = [];

  supabaseMockModule.__setMockSupabaseClient({
    from(tableName) {
      assert.equal(tableName, 'notifications');
      const builder = {
        select() {
          queries.push('select');
          return builder;
        },
        eq(column, value) {
          queries.push(['eq', column, value]);
          return builder;
        },
        order() {
          queries.push('order');
          return builder;
        },
        limit: async (limitCount) => {
          queries.push(['limit', limitCount]);
          return {
            data: [
              {
                id: NOTIF_ID,
                user_id: USER_ID,
                booking_id: BOOKING_UUID,
                booking_reference_code: 'BMS-20261204-AAAAAA',
                notification_type: 'booking_rejected',
                title: 'Booking Rejected',
                message:
                  'Your booking BMS-20261204-AAAAAA for Auditorium on 05 Dec 2026 (10:00 – 12:00 IST) was rejected by Admin. Reason: Auditorium reserved for convocation rehearsal.',
                is_read: false,
                read_at: null,
                created_at: '2026-12-04T12:00:00Z',
              },
            ],
            error: null,
          };
        },
      };
      return builder;
    },
    rpc: async (fnName, params) => {
      rpcCalls.push({ fnName, params });
      if (fnName === 'mark_notification_read') {
        return {
          data: [
            {
              id: NOTIF_ID,
              user_id: USER_ID,
              booking_id: BOOKING_UUID,
              booking_reference_code: 'BMS-20261204-AAAAAA',
              notification_type: 'booking_rejected',
              title: 'Booking Rejected',
              message:
                'Your booking BMS-20261204-AAAAAA for Auditorium on 05 Dec 2026 (10:00 – 12:00 IST) was rejected by Admin. Reason: Auditorium reserved for convocation rehearsal.',
              is_read: true,
              read_at: '2026-12-04T12:05:00Z',
              created_at: '2026-12-04T12:00:00Z',
            },
          ],
          error: null,
        };
      }
      if (fnName === 'mark_all_notifications_read') {
        return { data: 2, error: null };
      }
      throw new Error(`Unexpected RPC call: ${fnName}`);
    },
  });

  try {
    await assert.rejects(
      () => fetchMyNotifications('invalid-id'),
      (err) =>
        err instanceof NotificationServiceError && err.code === 'UNAUTHENTICATED',
    );

    const list = await fetchMyNotifications(USER_ID, 25);
    assert.equal(list.length, 1);
    assert.equal(list[0].type, 'booking_rejected');
    assert.match(list[0].message, /convocation rehearsal/);
    assert.equal(
      getNotificationTargetPath(list[0]),
      '/bookings/BMS-20261204-AAAAAA',
    );
    assert.equal(
      getNotificationTargetPath({
        bookingId: BOOKING_UUID,
        bookingReferenceCode: null,
      }),
      `/bookings/${BOOKING_UUID}`,
    );
    assert.equal(
      getNotificationTargetPath({
        bookingId: null,
        bookingReferenceCode: null,
      }),
      null,
    );
    assert.deepEqual(queries[1], ['eq', 'user_id', USER_ID]);

    const readItem = await markNotificationAsRead(NOTIF_ID);
    assert.equal(readItem.isRead, true);
    assert.equal(readItem.readAt, '2026-12-04T12:05:00Z');

    const updatedCount = await markAllNotificationsAsRead();
    assert.equal(updatedCount, 2);

    assert.deepEqual(rpcCalls, [
      {
        fnName: 'mark_notification_read',
        params: { p_notification_id: NOTIF_ID },
      },
      {
        fnName: 'mark_all_notifications_read',
        params: undefined,
      },
    ]);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 06B UI & security invariants: notificationService avoids direct writes and UI wires refresh triggers & Book Again safely', () => {
  const notifServiceSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'services/notificationService.ts'),
    'utf8',
  );
  assert.doesNotMatch(notifServiceSource, /\.insert\(|\.update\(|\.delete\(/);

  const mainLayoutSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'layouts/MainLayout.tsx'),
    'utf8',
  );
  assert.match(mainLayoutSource, /NotificationBell/);

  const appSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'App.tsx'),
    'utf8',
  );
  assert.match(appSource, /NotificationProvider/);

  const bookingFormSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/BookingFormPage.tsx'),
    'utf8',
  );
  assert.match(bookingFormSource, /parseBookAgainLocationState/);
  assert.match(bookingFormSource, /refreshNotifications/);

  const approvalsSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/ApprovalsPage.tsx'),
    'utf8',
  );
  assert.match(approvalsSource, /refreshNotifications/);

  const bookingsPageSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/BookingsPage.tsx'),
    'utf8',
  );
  assert.match(bookingsPageSource, /filterMyBookings/);
  assert.match(bookingsPageSource, /SearchBar/);

  const bookingCardSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'components/common/BookingCard.tsx'),
    'utf8',
  );
  assert.match(bookingCardSource, /Book Again/);
  assert.match(bookingCardSource, /formatCampusDate/);
  assert.match(bookingCardSource, /formatCampusTimeRange/);

  const notifContextSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'context/NotificationContext.tsx'),
    'utf8',
  );
  assert.match(notifContextSource, /window\.addEventListener\('focus'/);
  assert.match(notifContextSource, /visibilitychange/);
  assert.match(notifContextSource, /useLocation/);
});
