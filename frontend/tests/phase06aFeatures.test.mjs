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
  getCampusDateString,
  getTimeIntervalMs,
  getBookedSlotsForSpaceOnDate,
  isBookingUpcoming,
} = await import('@/utils/bookingAvailability');
const { getLocalTodayDateString } = await import('@/utils/bookingValidation');
const { canCancelBooking, canReviewBooking } = await import(
  '@/utils/bookingEligibility'
);
const {
  DEFAULT_SPACE_FILTERS,
  parseSpaceFiltersFromSearchParams,
  buildSearchParamsFromSpaceFilters,
  buildSpacesSearchPath,
  getNextSpaceSearchParams,
} = await import('@/utils/spaceFilters');
const { updateOwnProfile, validateProfileUpdateInput } = await import(
  '@/services/profileService'
);

const USER_ID = '11111111-2222-4333-8444-555555555555';
const ADMIN_ID = '00000000-0000-4000-8000-000000000001';

test('Phase 06A IST alignment: campus date boundary rolls over at 18:30:00Z (00:00:00 IST)', () => {
  const beforeIstMidnight = new Date('2026-12-04T18:29:59.000Z'); // 23:59:59 IST on Dec 4
  const atIstMidnight = new Date('2026-12-04T18:30:00.000Z'); // 00:00:00 IST on Dec 5

  assert.equal(getCampusDateString(beforeIstMidnight), '2026-12-04');
  assert.equal(getLocalTodayDateString(beforeIstMidnight), '2026-12-04');
  assert.equal(getCampusDateString(atIstMidnight), '2026-12-05');
  assert.equal(getLocalTodayDateString(atIstMidnight), '2026-12-05');
});

test('Phase 06A IST alignment: daytime and overnight expiry comparisons match Asia/Kolkata cutoffs', () => {
  const daytimeBooking = {
    id: 'BMS-20261204-IST1',
    spaceId: 'space-cs-lab-03',
    spaceName: 'CS Lab',
    spaceCode: 'TECH-303',
    building: 'Tech Wing',
    floor: '3rd Floor',
    userId: USER_ID,
    bookingDate: '2026-12-04',
    startTime: '10:00',
    endTime: '12:00',
    participantCount: 20,
    purpose: 'Workshop',
    status: 'Pending Approval',
    approvalAuthority: 'HOD',
    createdAt: '2026-12-04T03:00:00Z',
  };

  // 12:00 IST on 2026-12-04 === 06:30:00.000Z
  const oneSecondBeforeEnd = new Date('2026-12-04T06:29:59.000Z');
  const exactEndIst = new Date('2026-12-04T06:30:00.000Z');

  assert.equal(isBookingUpcoming(daytimeBooking, oneSecondBeforeEnd), true);
  assert.equal(canCancelBooking(daytimeBooking, oneSecondBeforeEnd).allowed, true);
  assert.equal(
    canReviewBooking(daytimeBooking, 'Admin', ADMIN_ID, oneSecondBeforeEnd).canApprove,
    true,
  );

  assert.equal(isBookingUpcoming(daytimeBooking, exactEndIst), false);
  assert.equal(canCancelBooking(daytimeBooking, exactEndIst).allowed, false);
  const expiredReview = canReviewBooking(
    daytimeBooking,
    'Admin',
    ADMIN_ID,
    exactEndIst,
  );
  assert.equal(expiredReview.allowed, true);
  assert.equal(expiredReview.canApprove, false);
  assert.equal(expiredReview.canReject, true);

  // Overnight booking 22:00 -> 02:00 IST ends at 2026-12-05 02:00 IST === 2026-12-04T20:30:00Z
  const overnightBooking = {
    ...daytimeBooking,
    startTime: '22:00',
    endTime: '02:00',
  };
  const interval = getTimeIntervalMs('2026-12-04', '22:00', '02:00');
  assert.equal(interval?.spansMidnight, true);
  assert.equal(
    new Date(interval.endMs).toISOString(),
    '2026-12-04T20:30:00.000Z',
  );

  assert.equal(
    isBookingUpcoming(overnightBooking, new Date('2026-12-04T20:29:59.000Z')),
    true,
  );
  assert.equal(
    isBookingUpcoming(overnightBooking, new Date('2026-12-04T20:30:00.000Z')),
    false,
  );

  // Daily slot clamping across IST midnight
  const dec5Slots = getBookedSlotsForSpaceOnDate(
    'space-cs-lab-03',
    '2026-12-05',
    [overnightBooking],
  );
  assert.equal(dec5Slots.length, 1);
  assert.equal(dec5Slots[0].startTime, '00:00');
  assert.equal(dec5Slots[0].endTime, '02:00');
});

test('Phase 06A Spaces URL filter sync parses broad categories, discovery categories, search queries, and round-trips cleanly', () => {
  const broadParams = new URLSearchParams('q=Block%20A&category=Academic');
  const broadFilters = parseSpaceFiltersFromSearchParams(broadParams);
  assert.equal(broadFilters.query, 'Block A');
  assert.deepEqual(broadFilters.categories, ['Classrooms', 'Seminar Rooms']);

  const mixedParams = new URLSearchParams(
    'q=Lab&category=Laboratories&category=InvalidCat&availability=Available&minCapacity=50&facility=Computers&facility=Wi-Fi',
  );
  const mixedFilters = parseSpaceFiltersFromSearchParams(mixedParams);
  assert.equal(mixedFilters.query, 'Lab');
  assert.deepEqual(mixedFilters.categories, ['Laboratories']);
  assert.equal(mixedFilters.availability, 'Available');
  assert.equal(mixedFilters.minCapacity, 50);
  assert.deepEqual(mixedFilters.facilities, ['Computers', 'Wi-Fi']);

  const serialized = buildSearchParamsFromSpaceFilters(mixedFilters);
  const roundTripped = parseSpaceFiltersFromSearchParams(serialized);
  assert.deepEqual(roundTripped, mixedFilters);

  assert.equal(
    buildSpacesSearchPath({ broadCategory: 'Technical' }),
    '/spaces?category=Laboratories',
  );
  assert.equal(
    buildSpacesSearchPath({ query: '  Auditorium  ' }),
    '/spaces?q=Auditorium',
  );
  assert.equal(buildSpacesSearchPath({}), '/spaces');
});

test('Phase 06A profile update validates fields and never transmits role, email, or id in UPDATE payload', async () => {
  assert.throws(
    () =>
      validateProfileUpdateInput({
        fullName: '   ',
        department: 'CSE',
        institutionalId: '22CS014',
      }),
    /Full name is required/,
  );

  const updatePayloads = [];
  supabaseMockModule.__setMockSupabaseClient({
    from(tableName) {
      assert.equal(tableName, 'profiles');
      const builder = {
        update(payload) {
          updatePayloads.push(payload);
          return builder;
        },
        eq() {
          return builder;
        },
        select() {
          return builder;
        },
        single: async () => ({
          data: {
            id: USER_ID,
            full_name: 'Updated Student Name',
            email: 'student@campus.edu',
            department: 'Computer Science',
            institutional_id: '22CS014',
            role: 'Student',
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-04T16:00:00Z',
          },
          error: null,
        }),
      };
      return builder;
    },
  });

  try {
    const updated = await updateOwnProfile(USER_ID, {
      fullName: '  Updated Student Name  ',
      department: '  Computer Science ',
      institutionalId: ' 22CS014 ',
    });

    assert.equal(updatePayloads.length, 1);
    assert.deepEqual(Object.keys(updatePayloads[0]).sort(), [
      'department',
      'full_name',
      'institutional_id',
    ]);
    assert.equal('role' in updatePayloads[0], false);
    assert.equal('email' in updatePayloads[0], false);
    assert.equal('id' in updatePayloads[0], false);
    assert.equal(updated.fullName, 'Updated Student Name');
    assert.equal(updated.role, 'Student');
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 06A cleanup and security invariants: bookingStorage deleted, /components-preview dev-gated, HomePage live-backed', () => {
  assert.equal(
    fs.existsSync(path.join(FRONTEND_SRC_DIR, 'services/bookingStorage.ts')),
    false,
  );

  const appSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'App.tsx'),
    'utf8',
  );
  assert.match(appSource, /import\.meta\.env\.DEV/);
  assert.match(appSource, /path="\/profile"/);

  const homeSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/HomePage.tsx'),
    'utf8',
  );
  assert.doesNotMatch(homeSource, /mockSpaces/);
  assert.match(homeSource, /fetchSpaces/);
  assert.match(homeSource, /fetchMyBookings/);
  assert.match(homeSource, /fetchAuthorityBookings/);
  assert.match(homeSource, /buildSpacesSearchPath/);

  const spacesSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/SpacesPage.tsx'),
    'utf8',
  );
  assert.match(spacesSource, /useSearchParams/);
  assert.match(spacesSource, /parseSpaceFiltersFromSearchParams/);
  assert.match(spacesSource, /getNextSpaceSearchParams/);
  assert.match(spacesSource, /setSearchParams\(nextParams,\s*\{\s*replace:\s*false\s*\}\)/);
  assert.doesNotMatch(spacesSource, /replace:\s*true/);
  assert.doesNotMatch(spacesSource, /replaceHistory/);
});

test('Phase 06A Spaces URL filter history prevents duplicate entries and preserves Back/Forward state after refresh', () => {
  // Trailing/leading whitespace and no-op updates should not create duplicate history entries
  const trimmedParams = buildSearchParamsFromSpaceFilters({
    ...DEFAULT_SPACE_FILTERS,
    query: '  Lecture Hall  ',
  });
  assert.equal(trimmedParams.toString(), 'q=Lecture+Hall');

  const whitespaceOnlyParams = buildSearchParamsFromSpaceFilters({
    ...DEFAULT_SPACE_FILTERS,
    query: '   ',
  });
  assert.equal(whitespaceOnlyParams.toString(), '');

  assert.equal(
    getNextSpaceSearchParams(new URLSearchParams(''), DEFAULT_SPACE_FILTERS),
    null,
  );
  assert.equal(
    getNextSpaceSearchParams(new URLSearchParams('q=Hall'), {
      ...DEFAULT_SPACE_FILTERS,
      query: 'Hall ',
    }),
    null,
  );

  // Simulated browser history stack: Home -> /spaces -> search -> category -> refresh -> Back -> Forward
  const history = ['/', '/spaces'];
  let index = 1;

  const pushFilters = (nextFilters) => {
    const [, rawQuery = ''] = history[index].split('?');
    const currentParams = new URLSearchParams(rawQuery);
    const nextParams = getNextSpaceSearchParams(currentParams, nextFilters);
    if (!nextParams) return;
    const serialized = nextParams.toString();
    const nextUrl = serialized ? `/spaces?${serialized}` : '/spaces';
    history.splice(index + 1);
    history.push(nextUrl);
    index += 1;
  };

  // Meaningful search change pushes a new history entry instead of replacing /spaces
  pushFilters({ ...DEFAULT_SPACE_FILTERS, query: 'Hall' });
  assert.equal(history[index], '/spaces?q=Hall');

  // Repeating identical query with trailing space is a no-op
  pushFilters({ ...DEFAULT_SPACE_FILTERS, query: 'Hall ' });
  assert.equal(history.length, 3);

  // Adding a category filter pushes another history entry
  pushFilters({
    ...DEFAULT_SPACE_FILTERS,
    query: 'Hall',
    categories: ['Auditorium'],
  });
  assert.deepEqual(history, [
    '/',
    '/spaces',
    '/spaces?q=Hall',
    '/spaces?q=Hall&category=Auditorium',
  ]);

  // Simulate browser refresh on current URL: reloads parsed filters without altering stack
  const [, refreshedQuery = ''] = history[index].split('?');
  assert.deepEqual(
    parseSpaceFiltersFromSearchParams(new URLSearchParams(refreshedQuery)),
    {
      ...DEFAULT_SPACE_FILTERS,
      query: 'Hall',
      categories: ['Auditorium'],
    },
  );

  // Browser Back steps to previous filter state (/spaces?q=Hall), then /spaces, then Home (/)
  index -= 1;
  assert.equal(history[index], '/spaces?q=Hall');
  assert.deepEqual(
    parseSpaceFiltersFromSearchParams(new URLSearchParams('q=Hall')),
    { ...DEFAULT_SPACE_FILTERS, query: 'Hall' },
  );

  index -= 1;
  assert.equal(history[index], '/spaces');
  assert.deepEqual(
    parseSpaceFiltersFromSearchParams(new URLSearchParams('')),
    DEFAULT_SPACE_FILTERS,
  );

  index -= 1;
  assert.equal(history[index], '/');

  // Browser Forward restores /spaces -> ?q=Hall -> ?q=Hall&category=Auditorium
  index += 1;
  assert.equal(history[index], '/spaces');
  index += 1;
  assert.equal(history[index], '/spaces?q=Hall');
  index += 1;
  assert.equal(history[index], '/spaces?q=Hall&category=Auditorium');
});
