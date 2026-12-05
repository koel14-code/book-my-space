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
  addCampusDays,
  buildDailyTimeline,
  buildWeeklyHourlyMatrix,
  checkSpaceAvailability,
  computeEndTimeForDuration,
  getBookedSlotsForSpaceOnDate,
  getCampusDateString,
  getCampusDayStartMs,
  getCampusWeekDates,
  getDurationMinutesForRange,
  getTimeIntervalMs,
  isOvernightTimeRange,
  isSlotWindowInPast,
  isValidCommittedCampusDate,
  parseCampusDateParts,
  SLOT_DURATION_PRESETS,
} = await import('@/utils/bookingAvailability');
const {
  buildBookAgainPrefill,
  getSlotPrefillLocationState,
  parseSlotPrefillLocationState,
} = await import('@/utils/bookingFilters');
const { validateBookingForm } = await import('@/utils/bookingValidation');
const {
  buildSearchParamsFromSpaceFilters,
  DEFAULT_SPACE_FILTERS,
  filterSpaces,
  filterSpacesWithWindowAvailability,
  getAlternativeSpaceRecommendationsForFilters,
  getAlternativeSpaceRecommendationsForSpace,
  hasActiveSpaceFilters,
  hasValidSlotWindowFilter,
  parseSpaceFiltersFromSearchParams,
} = await import('@/utils/spaceFilters');
const {
  BookingServiceError,
  createBooking,
  fetchSpaceScheduleRange,
  fetchSpacesAvailabilityForWindow,
  mapScheduleBlocksToAvailabilityState,
} = await import('@/services/bookingService');

const SPACE_UUID = '11111111-2222-4333-8444-555555555555';
const ALT_SPACE_UUID = '22222222-3333-4444-8555-666666666666';

test('Phase 06E Stage 2: getCampusWeekDates builds Monday–Sunday IST ranges and highlights IST Today accurately', () => {
  // 2026-12-06 is Sunday; IST 10:00 on Dec 5 = 2026-12-05T04:30:00Z
  const istDec5Morning = new Date('2026-12-05T04:30:00.000Z');
  const sundayAnchorWeek = getCampusWeekDates('2026-12-06', istDec5Morning);

  assert.equal(sundayAnchorWeek.weekStartDate, '2026-11-30'); // Monday
  assert.equal(sundayAnchorWeek.weekEndDate, '2026-12-06'); // Sunday
  assert.equal(sundayAnchorWeek.days.length, 7);
  assert.equal(sundayAnchorWeek.days[0].weekdayShort, 'Mon');
  assert.equal(sundayAnchorWeek.days[6].weekdayShort, 'Sun');

  const dec5Day = sundayAnchorWeek.days.find((d) => d.dateStr === '2026-12-05');
  assert.equal(dec5Day?.isToday, true);
  assert.equal(
    sundayAnchorWeek.days.filter((d) => d.isToday).length,
    1,
  );

  assert.equal(addCampusDays('2026-11-30', 7), '2026-12-07');
  assert.equal(addCampusDays('2026-11-30', -7), '2026-11-23');
});

test('Phase 06E Stage 2: weekly matrix and daily timeline render Confirmed, Pending, Scheduled Maintenance, and open clickable slots', () => {
  const nowIstDec5_0930 = new Date('2026-12-05T04:00:00.000Z'); // 09:30 IST on Saturday Dec 5
  const week = getCampusWeekDates('2026-12-05', nowIstDec5_0930);

  const bookings = [
    {
      id: 'bk-1',
      spaceId: 'space-aud-01',
      spaceName: '',
      spaceCode: '',
      building: '',
      floor: '',
      userId: '',
      bookingDate: '2026-12-05',
      startTime: '11:00',
      endTime: '12:00',
      participantCount: 1,
      purpose: '',
      status: 'Confirmed',
      createdAt: '',
      isOwnBooking: false,
    },
    {
      id: 'bk-2',
      spaceId: 'space-aud-01',
      spaceName: '',
      spaceCode: '',
      building: '',
      floor: '',
      userId: '',
      bookingDate: '2026-12-06',
      startTime: '14:00',
      endTime: '15:00',
      participantCount: 1,
      purpose: '',
      status: 'Pending Approval',
      createdAt: '',
      isOwnBooking: true,
    },
  ];

  const maintenance = [
    {
      id: 'maint-1',
      spaceId: 'space-aud-01',
      startAt: '2026-12-05T16:00:00',
      endAt: '2026-12-06T11:00:00',
      reason: 'Stage projector calibration',
    },
  ];

  const matrix = buildWeeklyHourlyMatrix(
    week.days,
    'space-aud-01',
    bookings,
    maintenance,
    {
      operatingStartHour: 8,
      operatingEndHour: 21,
      spaceStatus: 'Available',
      now: nowIstDec5_0930,
    },
  );

  // Sat Dec 5 (index 5): 08:00 & 09:00 passed (startTime <= 09:30 IST), 10:00 open, 11:00 confirmed, 16:00 maintenance
  assert.equal(matrix[0][5].kind, 'past'); // 08:00
  assert.equal(matrix[1][5].kind, 'past'); // 09:00
  assert.equal(matrix[2][5].kind, 'available'); // 10:00
  assert.equal(matrix[2][5].isSelectable, true);
  assert.equal(matrix[3][5].kind, 'confirmed'); // 11:00
  assert.equal(matrix[3][5].isSelectable, false);
  assert.equal(matrix[8][5].kind, 'maintenance'); // 16:00
  assert.equal(matrix[8][5].maintenanceReason, 'Stage projector calibration');

  // Sun Dec 6 (index 6): multi-day maintenance continues through 11:00, 14:00 is pending (own), 12:00 open
  assert.equal(matrix[0][6].kind, 'maintenance'); // 08:00
  assert.equal(matrix[4][6].kind, 'available'); // 12:00
  assert.equal(matrix[6][6].kind, 'pending'); // 14:00
  assert.equal(matrix[6][6].isOwnBooking, true);

  // Timeline clipping on Sun Dec 6 shows 00:00–11:00 maintenance reason
  const dec6Slots = getBookedSlotsForSpaceOnDate(
    'space-aud-01',
    '2026-12-06',
    bookings,
    maintenance,
  );
  const dec6Timeline = buildDailyTimeline(dec6Slots);
  assert.equal(dec6Timeline[0].kind, 'maintenance');
  assert.equal(dec6Timeline[0].startLabel, '00:00');
  assert.equal(dec6Timeline[0].endLabel, '11:00');
  assert.equal(
    dec6Timeline[0].maintenanceReason,
    'Stage projector calibration',
  );

  const conflictCheck = checkSpaceAvailability(
    {
      spaceId: 'space-aud-01',
      bookingDate: '2026-12-06',
      startTime: '09:00',
      endTime: '11:00',
    },
    bookings,
    maintenance,
  );
  assert.equal(conflictCheck.available, false);
  assert.match(conflictCheck.reason ?? '', /scheduled maintenance/i);
});

test('Phase 06E Stage 2: fetchSpaceScheduleRange enforces bounded ranges and maps Bookings + Maintenance via get_space_schedule_range', async () => {
  await assert.rejects(
    () => fetchSpaceScheduleRange(SPACE_UUID, '2026-12-01', '2027-01-15'),
    (error) =>
      error instanceof BookingServiceError &&
      error.code === 'VALIDATION_ERROR' &&
      /exceed 32 days/i.test(error.message),
  );

  const rpcCalls = [];
  supabaseMockModule.__setMockSupabaseClient({
    async rpc(fnName, params) {
      rpcCalls.push({ fnName, params });
      if (fnName === 'get_space_schedule_range') {
        return {
          data: [
            {
              space_id: SPACE_UUID,
              block_type: 'Booking',
              window_id: null,
              booking_date: '2026-12-07',
              start_time: '10:00:00',
              end_time: '11:00:00',
              start_at: '2026-12-07 10:00:00',
              end_at: '2026-12-07 11:00:00',
              status: 'Confirmed',
              is_own_booking: false,
              maintenance_reason: null,
            },
            {
              space_id: SPACE_UUID,
              block_type: 'Maintenance',
              window_id: null,
              booking_date: '2026-12-08',
              start_time: '09:00:00',
              end_time: '13:00:00',
              start_at: '2026-12-08 09:00:00',
              end_at: '2026-12-08 13:00:00',
              status: 'Scheduled Maintenance',
              is_own_booking: false,
              maintenance_reason: 'UPS Battery Replacement',
            },
          ],
          error: null,
        };
      }
      if (fnName === 'get_spaces_availability_for_window') {
        return {
          data: [
            {
              space_id: SPACE_UUID,
              is_available: false,
              conflict_type: 'scheduled_maintenance',
              conflict_count: 1,
            },
            {
              space_id: ALT_SPACE_UUID,
              is_available: true,
              conflict_type: 'none',
              conflict_count: 0,
            },
          ],
          error: null,
        };
      }
      if (fnName === 'create_booking') {
        return {
          data: null,
          error: {
            code: '23514',
            message:
              'MAINTENANCE_WINDOW_CONFLICT: Selected time slot overlaps scheduled maintenance (08 Dec 2026 09:00 – 08 Dec 2026 13:00 IST): UPS Battery Replacement.',
          },
        };
      }
      throw new Error(`Unexpected RPC ${fnName}`);
    },
  });

  try {
    const blocks = await fetchSpaceScheduleRange(
      SPACE_UUID,
      '2026-12-07',
      '2026-12-13',
    );
    assert.equal(rpcCalls[0].fnName, 'get_space_schedule_range');
    assert.equal(blocks.length, 2);
    assert.equal(blocks[1].startAt, '2026-12-08T09:00:00');

    const mapped = mapScheduleBlocksToAvailabilityState(blocks, 'space-01');
    assert.equal(mapped.bookings.length, 1);
    assert.equal(mapped.bookings[0].startTime, '10:00');
    assert.equal(mapped.maintenanceWindows.length, 1);
    assert.equal(
      mapped.maintenanceWindows[0].reason,
      'UPS Battery Replacement',
    );

    const windowItems = await fetchSpacesAvailabilityForWindow(
      '2026-12-08',
      '10:00',
      '11:00',
    );
    assert.equal(windowItems.length, 2);
    assert.equal(windowItems[0].isAvailable, false);
    assert.equal(windowItems[0].conflictType, 'scheduled_maintenance');
    assert.equal(windowItems[1].isAvailable, true);

    await assert.rejects(
      () =>
        createBooking({
          spaceId: SPACE_UUID,
          bookingDate: '2026-12-08',
          startTime: '10:00',
          endTime: '11:00',
          participantCount: 25,
          purpose: 'Workshop',
        }),
      (err) =>
        err instanceof BookingServiceError &&
        err.code === 'SPACE_UNAVAILABLE' &&
        /UPS Battery Replacement/.test(err.message),
    );
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 06E Stage 2: slot prefill parsing and Spaces live window URL filtering behave safely', () => {
  const validState = getSlotPrefillLocationState({
    spaceId: 'space-aud-01',
    bookingDate: '2026-12-10',
    startTime: '10:00',
    endTime: '11:00',
  });
  const parsedPrefill = parseSlotPrefillLocationState(validState);
  assert.deepEqual(parsedPrefill, {
    spaceId: 'space-aud-01',
    bookingDate: '2026-12-10',
    startTime: '10:00',
    endTime: '11:00',
  });

  // Equal start/end zero-duration prefill must still be rejected
  assert.equal(
    parseSlotPrefillLocationState({
      slotPrefill: {
        spaceId: 'space-aud-01',
        bookingDate: '2026-12-10',
        startTime: '14:00',
        endTime: '14:00',
      },
    }),
    null,
  );

  // Overnight prefill (22:00 -> 02:00) is preserved safely
  assert.deepEqual(
    parseSlotPrefillLocationState({
      slotPrefill: {
        spaceId: 'space-aud-01',
        bookingDate: '2026-12-10',
        startTime: '22:00',
        endTime: '02:00',
      },
    }),
    {
      spaceId: 'space-aud-01',
      bookingDate: '2026-12-10',
      startTime: '22:00',
      endTime: '02:00',
    },
  );

  // URL filter serialization for live time window
  const withSlot = {
    ...DEFAULT_SPACE_FILTERS,
    slotDate: '2026-12-10',
    slotStartTime: '10:00',
    slotEndTime: '12:00',
  };
  assert.equal(hasValidSlotWindowFilter(withSlot), true);
  const queryParams = buildSearchParamsFromSpaceFilters(withSlot);
  assert.equal(queryParams.toString(), 'date=2026-12-10&start=10%3A00&end=12%3A00');
  assert.deepEqual(parseSpaceFiltersFromSearchParams(queryParams), withSlot);

  const sampleSpaces = [
    {
      id: 'space-1',
      dbId: SPACE_UUID,
      name: 'Hall A',
      code: 'A-101',
      category: 'Classrooms',
      broadCategory: 'Academic',
      building: 'Block A',
      floor: '1st Floor',
      capacity: 60,
      facilities: [],
      status: 'Available',
      description: '',
      permittedActivities: [],
    },
    {
      id: 'space-2',
      dbId: ALT_SPACE_UUID,
      name: 'Hall B',
      code: 'B-201',
      category: 'Classrooms',
      broadCategory: 'Academic',
      building: 'Block B',
      floor: '2nd Floor',
      capacity: 60,
      facilities: [],
      status: 'Available',
      description: '',
      permittedActivities: [],
    },
  ];

  const availMap = new Map([
    [
      SPACE_UUID,
      {
        spaceId: SPACE_UUID,
        isAvailable: false,
        conflictType: 'booking',
        conflictCount: 1,
      },
    ],
    [
      ALT_SPACE_UUID,
      {
        spaceId: ALT_SPACE_UUID,
        isAvailable: true,
        conflictType: 'none',
        conflictCount: 0,
      },
    ],
  ]);

  const matched = filterSpacesWithWindowAvailability(
    sampleSpaces,
    withSlot,
    availMap,
  );
  assert.deepEqual(
    matched.map((s) => s.id),
    ['space-2'],
  );
});

test('Phase 06E Stage 2 UI invariants: weekly calendar, stale-request guards, and booking validation rules preserved', () => {
  const hookSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'hooks/useSpaceAvailability.ts'),
    'utf8',
  );
  assert.match(hookSource, /fetchSpaceScheduleRange/);
  assert.match(hookSource, /fetchSpacesAvailabilityForWindow/);
  assert.match(hookSource, /currentRequestId !== requestIdRef\.current/);

  const weeklyCalSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'components/common/SpaceWeeklyCalendar.tsx'),
    'utf8',
  );
  assert.match(weeklyCalSource, /Prev Week/);
  assert.match(weeklyCalSource, /Next Week/);
  assert.match(weeklyCalSource, /This Week/);
  assert.match(weeklyCalSource, /Today/);
  assert.match(weeklyCalSource, /Retry Weekly Schedule/);
  assert.match(weeklyCalSource, /Scheduled Maintenance/);
  // Must not reference or expose other users' personal identity/purpose strings
  assert.doesNotMatch(weeklyCalSource, /user\.email|fullName|purpose/);

  const detailsSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/SpaceDetailsPage.tsx'),
    'utf8',
  );
  assert.match(detailsSource, /SpaceWeeklyCalendar/);
  assert.match(detailsSource, /getCampusWeekDates/);
  assert.match(detailsSource, /getSlotPrefillLocationState/);

  const bookingFormSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/BookingFormPage.tsx'),
    'utf8',
  );
  assert.match(bookingFormSource, /parseSlotPrefillLocationState/);
  assert.match(bookingFormSource, /validateBookingForm/);
  assert.match(bookingFormSource, /requiresPermissionLetter/);
  assert.match(bookingFormSource, /fetchSpacesAvailabilityForWindow/);
});

test('Phase 06E Stage 2 targeted fixes: loading suppression, IST past-slot detection, and duration presets', () => {
  // Task 1: When live window filter is active and RPC map is undefined (loading/unsettled),
  // filterSpacesWithWindowAvailability must return [] rather than flashing unfiltered rooms.
  const sampleSpaces = [
    {
      id: 'space-1',
      dbId: SPACE_UUID,
      name: 'Hall A',
      code: 'A-101',
      category: 'Classrooms',
      broadCategory: 'Academic',
      building: 'Block A',
      floor: '1st Floor',
      capacity: 60,
      facilities: [],
      status: 'Under Maintenance',
      description: '',
      permittedActivities: [],
    },
    {
      id: 'space-2',
      dbId: ALT_SPACE_UUID,
      name: 'Hall B',
      code: 'B-201',
      category: 'Classrooms',
      broadCategory: 'Academic',
      building: 'Block B',
      floor: '2nd Floor',
      capacity: 60,
      facilities: [],
      status: 'Available',
      description: '',
      permittedActivities: [],
    },
  ];
  const withSlot = {
    ...DEFAULT_SPACE_FILTERS,
    slotDate: '2026-12-10',
    slotStartTime: '10:00',
    slotEndTime: '12:00',
  };
  assert.deepEqual(
    filterSpacesWithWindowAvailability(sampleSpaces, withSlot, undefined),
    [],
  );

  // Task 2: IST past-slot boundary check (15:00 IST on 2026-12-05 === 2026-12-05T09:30:00Z)
  const istDec5_1500 = new Date('2026-12-05T09:30:00.000Z');
  assert.equal(
    isSlotWindowInPast('2026-12-05', '15:00', '16:00', istDec5_1500),
    true,
  );
  assert.equal(
    isSlotWindowInPast('2026-12-05', '14:00', '16:00', istDec5_1500),
    true,
  );
  assert.equal(
    isSlotWindowInPast('2026-12-05', '15:01', '16:00', istDec5_1500),
    false,
  );

  // Task 3 & 5: Duration preset computation with clean overnight rollover
  assert.deepEqual(
    SLOT_DURATION_PRESETS.map((p) => p.minutes),
    [30, 60, 90, 120, 180],
  );
  assert.equal(computeEndTimeForDuration('10:00', 30), '10:30');
  assert.equal(computeEndTimeForDuration('10:15', 90), '11:45');
  assert.equal(computeEndTimeForDuration('22:30', 120), '00:30');
  assert.equal(getDurationMinutesForRange('09:30', '11:00'), 90);
  assert.equal(getDurationMinutesForRange('22:00', '01:00'), 180);
  assert.equal(getDurationMinutesForRange('10:00', '10:00'), null);

  // SpacesPage & useSpaceAvailability wiring invariants for loading + past slot + duration
  const spacesSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/SpacesPage.tsx'),
    'utf8',
  );
  assert.match(spacesSource, /isSlotWindowActive && isWindowLoading/);
  assert.match(spacesSource, /Selected time slot has already passed/);
  assert.match(spacesSource, /isSelectedSlotInPast/);
  assert.match(spacesSource, /slot-duration-filter/);
  assert.match(spacesSource, /SLOT_DURATION_PRESETS/);

  const hookSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'hooks/useSpaceAvailability.ts'),
    'utf8',
  );
  assert.match(hookSource, /expectedWindowKey/);
  assert.match(hookSource, /resolvedResult\.windowKey === expectedWindowKey/);
});

test('Phase 06E Stage 2 Task 4: live alternative recommendations enforce capacity & facility guardrails, explain partial matches, and check live availability', () => {
  const hall100 = {
    id: 'hall-100',
    dbId: SPACE_UUID,
    name: 'Auditorium Annex',
    code: 'AUD-100',
    category: 'Seminar Rooms',
    broadCategory: 'Academic',
    building: 'Block A',
    floor: '1st Floor',
    capacity: 100,
    facilities: ['Projector', 'Audio System', 'Air Conditioning'],
    status: 'Available',
    description: '',
    permittedActivities: [],
  };

  const tinyStudyRoom = {
    id: 'study-12',
    dbId: '33333333-3333-4333-8333-333333333333',
    name: 'Quiet Pod',
    code: 'LIB-12',
    category: 'Library & Reading Rooms',
    broadCategory: 'Study',
    building: 'Library',
    floor: '2nd Floor',
    capacity: 12,
    facilities: ['Wi-Fi'],
    status: 'Available',
    description: '',
    permittedActivities: [],
  };

  const partialMatchSeminar = {
    id: 'sem-80',
    dbId: ALT_SPACE_UUID,
    name: 'Seminar Hall B',
    code: 'SEM-80',
    category: 'Seminar Rooms',
    broadCategory: 'Academic',
    building: 'Block B',
    floor: '2nd Floor',
    capacity: 80,
    facilities: ['Projector', 'Air Conditioning'],
    status: 'Available',
    description: '',
    permittedActivities: [],
  };

  // Requiring 100 seats + Projector + Audio System must NOT recommend the 12-seat room
  const recs = getAlternativeSpaceRecommendationsForFilters(
    [hall100, tinyStudyRoom, partialMatchSeminar],
    {
      ...DEFAULT_SPACE_FILTERS,
      categories: ['Seminar Rooms'],
      minCapacity: 100,
      facilities: ['Projector', 'Audio System'],
    },
    new Set(['hall-100']),
    3,
  );

  assert.equal(recs.length, 1);
  assert.equal(recs[0].space.id, 'sem-80');
  assert.equal(recs[0].isExactFit, false);
  assert.match(recs[0].fitNote ?? '', /Smaller capacity \(80 vs 100 seats\)/);
  assert.match(recs[0].fitNote ?? '', /Missing: Audio System/);

  // Requiring 100 seats & Audio System when NO candidate shares any requested facility -> empty
  const zeroMatch = getAlternativeSpaceRecommendationsForFilters(
    [tinyStudyRoom],
    {
      ...DEFAULT_SPACE_FILTERS,
      categories: ['Auditorium'],
      minCapacity: 200,
      facilities: ['Audio System'],
    },
    new Set(),
    3,
  );
  assert.deepEqual(zeroMatch, []);

  // Space-level recommendations explain smaller capacity & missing facilities clearly
  const spaceRecs = getAlternativeSpaceRecommendationsForSpace(
    hall100,
    [hall100, tinyStudyRoom, partialMatchSeminar],
    3,
  );
  assert.equal(spaceRecs.length, 1);
  assert.equal(spaceRecs[0].space.id, 'sem-80');
  assert.match(spaceRecs[0].fitNote ?? '', /Missing: Audio System/);

  // SpaceDetailsPage must verify alternatives live via useSpacesWindowAvailability (no static status filter)
  const detailsSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/SpaceDetailsPage.tsx'),
    'utf8',
  );
  assert.match(detailsSource, /useSpacesWindowAvailability/);
  assert.match(detailsSource, /getAlternativeSpaceRecommendationsForSpace/);
  assert.match(detailsSource, /altAvailabilityByDbId\.get\(rec\.space\.dbId!\)\?\.isAvailable === true/);
  assert.doesNotMatch(detailsSource, /candidate\.status === 'Available'/);
});

test('Phase 06E Stage 2 Task 5: overnight bookings work consistently across validation, rollover availability, Book Again, and BookingFormPage', () => {
  assert.equal(isOvernightTimeRange('22:00', '02:00'), true);
  assert.equal(isOvernightTimeRange('10:00', '12:00'), false);
  assert.equal(isOvernightTimeRange('22:00', '22:00'), false);

  // Zero-duration range returns null in interval helper
  assert.equal(getTimeIntervalMs('2026-12-10', '22:00', '22:00'), null);

  const spaceObj = {
    id: 'lab-01',
    dbId: SPACE_UUID,
    name: 'Innovation Lab',
    code: 'LAB-01',
    category: 'Laboratories',
    broadCategory: 'Technical',
    building: 'Tech Wing',
    floor: '3rd Floor',
    capacity: 40,
    facilities: ['Computers'],
    status: 'Available',
    description: '',
    permittedActivities: [],
  };
  const policyObj = {
    bookingType: 'Direct',
    requiresApproval: false,
    requiresPermissionLetter: false,
    instructions: [],
    maxFileSizeMb: 5,
  };

  // validateBookingForm allows valid overnight slot and still rejects zero-duration identical times
  const overnightErrors = validateBookingForm(
    {
      bookingDate: '2026-12-10',
      startTime: '22:00',
      endTime: '02:00',
      participantCount: '20',
      purpose: 'Hackathon',
      customPurpose: '',
      additionalNotes: '',
      permissionLetterFile: null,
    },
    spaceObj,
    policyObj,
    '2026-12-05',
  );
  assert.deepEqual(overnightErrors, {});

  const zeroDurationErrors = validateBookingForm(
    {
      bookingDate: '2026-12-10',
      startTime: '22:00',
      endTime: '22:00',
      participantCount: '20',
      purpose: 'Hackathon',
      customPurpose: '',
      additionalNotes: '',
      permissionLetterFile: null,
    },
    spaceObj,
    policyObj,
    '2026-12-05',
  );
  assert.ok(zeroDurationErrors.endTime);

  // Conflict detection catches next-day maintenance (Dec 11 01:00–03:00) against Dec 10 22:00–02:00 overnight request
  const overnightConflict = checkSpaceAvailability(
    {
      spaceId: 'lab-01',
      bookingDate: '2026-12-10',
      startTime: '22:00',
      endTime: '02:00',
    },
    [],
    [
      {
        id: 'maint-next-day',
        spaceId: 'lab-01',
        startAt: '2026-12-11T01:00:00',
        endAt: '2026-12-11T03:00:00',
        reason: 'Nightly server backup window',
      },
    ],
  );
  assert.equal(overnightConflict.available, false);
  assert.match(overnightConflict.reason ?? '', /Nightly server backup window/);

  // Book Again preserves overnight start/end pair safely
  const overnightPrefill = buildBookAgainPrefill({
    id: 'bk-old',
    spaceId: 'lab-01',
    spaceName: 'Innovation Lab',
    spaceCode: 'LAB-01',
    building: 'Tech Wing',
    floor: '3rd Floor',
    userId: 'u-1',
    bookingDate: '2026-12-01',
    startTime: '22:00',
    endTime: '02:00',
    participantCount: 15,
    purpose: 'Hackathon',
    status: 'Confirmed',
    createdAt: '2026-12-01T10:00:00Z',
  });
  assert.equal(overnightPrefill.startTime, '22:00');
  assert.equal(overnightPrefill.endTime, '02:00');

  // BookingFormPage fetches date + next day for overnight slot conflict checking
  const bookingFormSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/BookingFormPage.tsx'),
    'utf8',
  );
  assert.match(bookingFormSource, /addCampusDays\(availabilityDate,\s*1\)/);
  assert.match(bookingFormSource, /values\.endTime !== values\.startTime/);
  assert.match(bookingFormSource, /Overnight booking:/);
});

test('Phase 06E date-input fixes: Date.UTC 0-99 years, valid/invalid dates, IST boundaries, and manual entry guards', () => {
  // 1. Years 0..99 must parse accurately without JS Date.UTC 1900-offset coercion
  assert.deepEqual(parseCampusDateParts('0002-12-05'), {
    year: 2,
    month: 12,
    day: 5,
  });
  assert.deepEqual(parseCampusDateParts('0000-02-29'), {
    year: 0,
    month: 2,
    day: 29,
  });
  assert.deepEqual(parseCampusDateParts('0099-07-15'), {
    year: 99,
    month: 7,
    day: 15,
  });
  assert.equal(parseCampusDateParts('0001-02-29'), null);

  const year2Ms = getCampusDayStartMs('0002-12-05');
  assert.ok(year2Ms !== null);
  assert.equal(new Date(year2Ms).getUTCFullYear(), 2);

  // 2. Valid and genuinely invalid modern dates
  assert.deepEqual(parseCampusDateParts('2026-12-05'), {
    year: 2026,
    month: 12,
    day: 5,
  });
  assert.deepEqual(parseCampusDateParts('2024-02-29'), {
    year: 2024,
    month: 2,
    day: 29,
  });
  assert.equal(parseCampusDateParts('2025-02-29'), null);
  assert.equal(parseCampusDateParts('2026-04-31'), null);
  assert.equal(parseCampusDateParts('2026-13-01'), null);
  assert.equal(parseCampusDateParts('not-a-date'), null);

  // 3. Committed date helper blocks incomplete intermediate years (0002, 0020, 0202)
  assert.equal(isValidCommittedCampusDate('0002-12-05'), false);
  assert.equal(isValidCommittedCampusDate('0020-12-05'), false);
  assert.equal(isValidCommittedCampusDate('0202-12-05'), false);
  assert.equal(isValidCommittedCampusDate(''), false);
  assert.equal(isValidCommittedCampusDate('2026-12-05'), true);

  // 4. URL parser ignores intermediate year values while preserving complete modern dates
  assert.equal(
    parseSpaceFiltersFromSearchParams(new URLSearchParams('date=0002-12-05'))
      .slotDate,
    '',
  );
  assert.equal(
    parseSpaceFiltersFromSearchParams(new URLSearchParams('date=2026-12-10'))
      .slotDate,
    '2026-12-10',
  );

  // 5. Booking validation rejects incomplete/non-modern dates and preserves past-date rules
  const spaceObj = {
    id: 'hall-01',
    dbId: SPACE_UUID,
    name: 'Seminar Hall',
    code: 'SEM-01',
    category: 'Seminar Rooms',
    broadCategory: 'Academic',
    building: 'Block A',
    floor: '1st Floor',
    capacity: 60,
    facilities: [],
    status: 'Available',
    description: '',
    permittedActivities: [],
  };
  const policyObj = {
    bookingType: 'Direct',
    requiresApproval: false,
    requiresPermissionLetter: false,
    instructions: [],
    maxFileSizeMb: 5,
  };

  const incompleteYearError = validateBookingForm(
    {
      bookingDate: '0202-12-10',
      startTime: '10:00',
      endTime: '11:00',
      participantCount: '20',
      purpose: 'Seminar',
      customPurpose: '',
      additionalNotes: '',
      permissionLetterFile: null,
    },
    spaceObj,
    policyObj,
    '2026-12-05',
  );
  assert.match(incompleteYearError.bookingDate ?? '', /valid booking date/i);

  const pastDateError = validateBookingForm(
    {
      bookingDate: '2026-12-04',
      startTime: '10:00',
      endTime: '11:00',
      participantCount: '20',
      purpose: 'Seminar',
      customPurpose: '',
      additionalNotes: '',
      permissionLetterFile: null,
    },
    spaceObj,
    policyObj,
    '2026-12-05',
  );
  assert.match(pastDateError.bookingDate ?? '', /cannot be in the past/i);

  // 6. Asia/Kolkata midnight boundary & week rollover
  assert.equal(
    getCampusDateString(new Date('2026-12-04T18:29:59.000Z')),
    '2026-12-04',
  );
  assert.equal(
    getCampusDateString(new Date('2026-12-04T18:30:00.000Z')),
    '2026-12-05',
  );

  // 7. Static source checks on SpacesPage, BookingFormPage, SpaceAvailabilityPanel, SpaceDetailsPage, and hooks
  const spacesSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/SpacesPage.tsx'),
    'utf8',
  );
  assert.match(spacesSource, /slotDateInput/);
  assert.match(spacesSource, /handleSlotDateChange/);
  assert.match(spacesSource, /isValidCommittedCampusDate\(nextDateValue\)/);

  const panelSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'components/common/SpaceAvailabilityPanel.tsx'),
    'utf8',
  );
  assert.match(panelSource, /dateInput/);
  assert.match(panelSource, /isValidCommittedCampusDate/);

  const bookingFormSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/BookingFormPage.tsx'),
    'utf8',
  );
  assert.match(bookingFormSource, /hasCompleteBookingDate/);
  assert.match(bookingFormSource, /isValidCommittedCampusDate\(values\.bookingDate\)/);

  const detailsSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/SpaceDetailsPage.tsx'),
    'utf8',
  );
  assert.match(detailsSource, /id="alt-check-date"/);
  assert.match(detailsSource, /syncAltDateWithCalendar/);
  assert.match(detailsSource, /handleAltDateChange/);

  const hookSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'hooks/useSpaceAvailability.ts'),
    'utf8',
  );
  assert.match(hookSource, /hasValidRangeDates/);
  assert.match(hookSource, /isValidCommittedCampusDate\(bookingDate\)/);
});

test('Building and purpose filters serialize cleanly to URLSearchParams and filter spaces', () => {
  const customFilters = {
    ...DEFAULT_SPACE_FILTERS,
    building: 'Technology Wing',
    purpose: 'Workshop',
  };

  assert.equal(hasActiveSpaceFilters(customFilters), true);
  assert.equal(hasActiveSpaceFilters(DEFAULT_SPACE_FILTERS), false);

  const params = buildSearchParamsFromSpaceFilters(customFilters);
  assert.equal(params.get('building'), 'Technology Wing');
  assert.equal(params.get('purpose'), 'Workshop');

  const reparsed = parseSpaceFiltersFromSearchParams(params);
  assert.equal(reparsed.building, 'Technology Wing');
  assert.equal(reparsed.purpose, 'Workshop');

  const sampleSpaces = [
    {
      id: 'lab-1',
      name: 'Computing Lab 1',
      code: 'TECH-101',
      category: 'Laboratories',
      broadCategory: 'Technical',
      building: 'Technology Wing',
      floor: '1st Floor',
      capacity: 60,
      facilities: ['Computers', 'Projector'],
      status: 'Available',
      description: 'Lab for technical workshops.',
      permittedActivities: ['Workshop', 'Academic Lecture'],
    },
    {
      id: 'aud-1',
      name: 'Main Auditorium',
      code: 'AUD-101',
      category: 'Auditorium',
      broadCategory: 'Events',
      building: 'Academic Block',
      floor: '2nd Floor',
      capacity: 220,
      facilities: ['Audio System', 'Projector'],
      status: 'Available',
      description: 'Auditorium for seminars.',
      permittedActivities: ['Seminar'],
    },
  ];

  const matched = filterSpaces(sampleSpaces, customFilters);
  assert.deepEqual(
    matched.map((s) => s.id),
    ['lab-1'],
  );
});
