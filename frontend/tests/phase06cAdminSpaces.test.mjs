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
const { isAdminRole, isApprovalAuthorityRole } = await import(
  '@/utils/bookingEligibility'
);
const {
  createEmptyAdminSpaceFormValues,
  validateAdminSpaceForm,
  filterAdminSpaces,
  getBroadCategoryForDiscoveryCategory,
} = await import('@/utils/adminSpaceValidation');
const {
  AdminSpaceServiceError,
  fetchAdminSpaces,
  fetchAdminDashboardSummary,
  createAdminSpace,
  updateAdminSpace,
  setAdminSpaceActive,
  createAdminFacility,
} = await import('@/services/adminSpaceService');

const SPACE_UUID = '11111111-2222-4333-8444-555555555555';
const FAC_UUID_1 = 'aaaaaaaa-1111-4111-8111-111111111111';
const FAC_UUID_2 = 'bbbbbbbb-2222-4222-8222-222222222222';

function makeRpcSpaceRow(overrides = {}) {
  return {
    id: SPACE_UUID,
    slug: 'space-tech-405',
    name: 'Robotics Innovation Studio',
    code: 'TECH-405',
    category: 'Laboratories',
    broad_category: 'Technical',
    building: 'Technology Wing',
    floor: '4th Floor',
    capacity: 45,
    description: 'Robotics lab workspace.',
    availability_status: 'Available',
    permitted_activities: ['Robotics Lab', 'Hackathons'],
    booking_type: 'Approval Required',
    requires_permission_letter: true,
    responsible_authority: 'HOD',
    image_url: null,
    is_active: true,
    created_at: '2026-12-04T10:00:00Z',
    updated_at: '2026-12-04T10:00:00Z',
    facility_ids: [FAC_UUID_1, FAC_UUID_2],
    facility_names: ['Computers', 'Wi-Fi'],
    ...overrides,
  };
}

test('Phase 06C authorization strictly isolates Admin routes from Students, Faculty, and section authorities while preserving AuthorityRoute', () => {
  assert.equal(isAdminRole('Admin'), true);
  for (const nonAdmin of [
    'Student',
    'Faculty',
    'HOD',
    'Librarian',
    'Faculty Coordinator',
    'Principal / Registrar',
    null,
    undefined,
  ]) {
    assert.equal(isAdminRole(nonAdmin), false);
    assert.equal(
      isApprovalAuthorityRole(nonAdmin),
      ['HOD', 'Librarian', 'Faculty Coordinator', 'Principal / Registrar'].includes(
        String(nonAdmin),
      ),
    );
  }

  const appSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'App.tsx'),
    'utf8',
  );
  assert.match(appSource, /<Route element=\{<AdminRoute \/>\}>/);
  assert.match(appSource, /path="\/admin"/);
  assert.match(appSource, /path="\/admin\/spaces"/);
  assert.match(appSource, /<Route element=\{<AuthorityRoute \/>\}>/);

  const mainLayoutSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'layouts/MainLayout.tsx'),
    'utf8',
  );
  assert.match(mainLayoutSource, /isAdminRole\(profile\?\.role\)/);
  assert.match(mainLayoutSource, /\/admin\/spaces/);

  const spaceServiceSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'services/spaceService.ts'),
    'utf8',
  );
  // Existing student discovery continues fetching only active spaces
  assert.match(spaceServiceSource, /\.eq\('is_active', true\)/);
});

test('Phase 06C fetchAdminDashboardSummary calls admin_get_dashboard_summary RPC and AdminDashboardPage avoids direct booking table queries', async () => {
  const adminDashboardSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'pages/AdminDashboardPage.tsx'),
    'utf8',
  );
  assert.doesNotMatch(adminDashboardSource, /fetchMyBookings|fetchAuthorityBookings|\.from\('bookings'\)/);
  assert.match(adminDashboardSource, /fetchAdminDashboardSummary/);

  const rpcCalls = [];
  supabaseMockModule.__setMockSupabaseClient({
    rpc: async (fnName, params) => {
      rpcCalls.push({ fnName, params });
      return {
        data: {
          total_spaces: 17,
          active_spaces: 15,
          inactive_spaces: 2,
          available_spaces: 12,
          maintenance_spaces: 1,
          total_bookings: 42,
          pending_approvals: 4,
          confirmed_bookings: 30,
          rejected_bookings: 3,
          cancelled_bookings: 5,
          space_utilization: [
            {
              space_id: SPACE_UUID,
              slug: 'space-tech-405',
              space_name: 'Robotics Innovation Studio',
              space_code: 'TECH-405',
              category: 'Laboratories',
              building: 'Technology Wing',
              capacity: 45,
              availability_status: 'Available',
              is_active: true,
              total_bookings: 12,
              confirmed_bookings: 10,
              pending_bookings: 1,
              upcoming_active_bookings: 3,
              confirmed_hours: '24.5',
            },
          ],
        },
        error: null,
      };
    },
  });

  try {
    const summary = await fetchAdminDashboardSummary();
    assert.deepEqual(rpcCalls, [
      { fnName: 'admin_get_dashboard_summary', params: undefined },
    ]);
    assert.equal(summary.totalSpaces, 17);
    assert.equal(summary.activeSpaces, 15);
    assert.equal(summary.inactiveSpaces, 2);
    assert.equal(summary.totalBookings, 42);
    assert.equal(summary.pendingApprovals, 4);
    assert.equal(summary.confirmedBookings, 30);
    assert.equal(summary.rejectedBookings, 3);
    assert.equal(summary.cancelledBookings, 5);
    assert.equal(summary.spaceUtilization.length, 1);
    assert.equal(summary.spaceUtilization[0].confirmedHours, 24.5);
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 06C space creation, update, facility sync, activation toggle, and CAPACITY_REDUCTION_CONFLICT call exact deployed RPC signatures', async () => {
  const rpcCalls = [];
  let mode = 'success';

  supabaseMockModule.__setMockSupabaseClient({
    rpc: async (fnName, params) => {
      rpcCalls.push({ fnName, params });

      if (mode === 'capacity_conflict' && fnName === 'admin_update_space') {
        return {
          data: null,
          error: {
            code: '23514',
            message:
              'CAPACITY_REDUCTION_CONFLICT: Cannot reduce capacity to 20 because 2 active upcoming booking(s) require up to 35 participants.',
          },
        };
      }

      if (mode === 'duplicate_code' && fnName === 'admin_create_space') {
        return {
          data: null,
          error: {
            code: '23505',
            message: 'A space with this code (TECH-405) already exists.',
          },
        };
      }

      if (fnName === 'admin_create_facility') {
        return {
          data: [
            {
              id: FAC_UUID_2,
              name: 'Smart Podium',
              icon_key: null,
              created_at: '2026-12-04T11:00:00Z',
            },
          ],
          error: null,
        };
      }

      if (fnName === 'admin_set_space_active') {
        return {
          data: [makeRpcSpaceRow({ is_active: params.p_is_active })],
          error: null,
        };
      }

      return {
        data: [makeRpcSpaceRow()],
        error: null,
      };
    },
    from(tableName) {
      assert.equal(tableName, 'spaces');
      const eqCalls = [];
      const builder = {
        select() {
          return builder;
        },
        eq(col, val) {
          eqCalls.push([col, val]);
          return builder;
        },
        order() {
          return builder;
        },
        then(onFulfilled) {
          assert.equal(eqCalls.length, 0);
          return Promise.resolve({
            data: [
              {
                ...makeRpcSpaceRow({ is_active: false }),
                space_facilities: [
                  { facilities: { id: FAC_UUID_1, name: 'Computers' } },
                ],
              },
            ],
            error: null,
          }).then(onFulfilled);
        },
      };
      return builder;
    },
  });

  try {
    // 1. Admin space fetch returns inactive spaces too (no is_active filter)
    const allAdminSpaces = await fetchAdminSpaces();
    assert.equal(allAdminSpaces.length, 1);
    assert.equal(allAdminSpaces[0].isActive, false);
    assert.deepEqual(allAdminSpaces[0].facilityIds, [FAC_UUID_1]);

    // 2. Facility creation
    const facility = await createAdminFacility('  Smart Podium  ');
    assert.equal(facility.name, 'Smart Podium');

    // 3. Space creation deduplicates facility IDs & enforces exact parameter keys
    const created = await createAdminSpace({
      name: '  Robotics Innovation Studio  ',
      code: 'TECH-405',
      category: 'Laboratories',
      building: 'Technology Wing',
      floor: '4th Floor',
      capacity: 45,
      description: 'Robotics lab workspace.',
      availabilityStatus: 'Available',
      permittedActivities: ['Robotics Lab', 'Hackathons', 'Robotics Lab'],
      bookingType: 'Approval Required',
      requiresPermissionLetter: true,
      responsibleAuthority: 'HOD',
      facilityIds: [FAC_UUID_1, FAC_UUID_1, FAC_UUID_2, 'not-a-uuid'],
      slug: null,
      imageUrl: null,
      isActive: true,
    });
    assert.equal(created.dbId, SPACE_UUID);

    const createCall = rpcCalls.find(
      (call) => call.fnName === 'admin_create_space',
    );
    assert.deepEqual(createCall.params.p_facility_ids, [FAC_UUID_1, FAC_UUID_2]);
    assert.deepEqual(createCall.params.p_permitted_activities, [
      'Robotics Lab',
      'Hackathons',
    ]);

    // 4. Space update preserves existing slug when slug is omitted/null
    await updateAdminSpace(SPACE_UUID, {
      name: 'Robotics Innovation Studio',
      code: 'TECH-405',
      category: 'Classrooms',
      building: 'Technology Wing',
      floor: '4th Floor',
      capacity: 50,
      description: 'Updated room.',
      availabilityStatus: 'Available',
      permittedActivities: ['Lectures'],
      bookingType: 'Direct',
      requiresPermissionLetter: true, // Should normalize to false for Direct
      responsibleAuthority: 'HOD', // Should normalize to null for Direct
      facilityIds: [FAC_UUID_1],
      slug: null,
      imageUrl: null,
    });
    const updateCall = rpcCalls.find(
      (call) => call.fnName === 'admin_update_space',
    );
    assert.equal(updateCall.params.p_space_id, SPACE_UUID);
    assert.equal(updateCall.params.p_slug, null);
    assert.equal(updateCall.params.p_booking_type, 'Direct');
    assert.equal(updateCall.params.p_requires_permission_letter, false);
    assert.equal(updateCall.params.p_responsible_authority, null);

    // 5. Soft activation / deactivation
    const deactivated = await setAdminSpaceActive(SPACE_UUID, false);
    assert.equal(deactivated.isActive, false);

    // 6. Capacity reduction conflict mapping
    mode = 'capacity_conflict';
    await assert.rejects(
      () =>
        updateAdminSpace(SPACE_UUID, {
          name: 'Robotics Innovation Studio',
          code: 'TECH-405',
          category: 'Laboratories',
          building: 'Technology Wing',
          floor: '4th Floor',
          capacity: 20,
          description: '',
          availabilityStatus: 'Available',
          permittedActivities: [],
          bookingType: 'Approval Required',
          requiresPermissionLetter: true,
          responsibleAuthority: 'HOD',
          facilityIds: [],
          slug: null,
          imageUrl: null,
        }),
      (err) =>
        err instanceof AdminSpaceServiceError &&
        err.code === 'CAPACITY_REDUCTION_CONFLICT' &&
        /35 participants/.test(err.message),
    );

    // 7. Duplicate space code error mapping
    mode = 'duplicate_code';
    await assert.rejects(
      () =>
        createAdminSpace({
          name: 'Duplicate Room',
          code: 'TECH-405',
          category: 'Classrooms',
          building: 'Block A',
          floor: '1st Floor',
          capacity: 30,
          description: '',
          availabilityStatus: 'Available',
          permittedActivities: [],
          bookingType: 'Direct',
          requiresPermissionLetter: false,
          responsibleAuthority: null,
          facilityIds: [],
          slug: null,
          imageUrl: null,
          isActive: true,
        }),
      (err) =>
        err instanceof AdminSpaceServiceError && err.code === 'DUPLICATE_CODE',
    );
  } finally {
    supabaseMockModule.__setMockSupabaseClient(null);
  }
});

test('Phase 06C Admin form validation and space inventory filters enforce consistency and never use physical delete', () => {
  assert.equal(getBroadCategoryForDiscoveryCategory('Laboratories'), 'Technical');
  assert.equal(getBroadCategoryForDiscoveryCategory('Auditorium'), 'Events');

  const invalidForm = {
    ...createEmptyAdminSpaceFormValues(),
    name: '',
    code: '',
    capacity: '0',
    bookingType: 'Approval Required',
    responsibleAuthority: '',
    slug: 'INVALID SLUG!',
    imageUrl: 'javascript:alert(1)',
  };
  const errors = validateAdminSpaceForm(invalidForm);
  assert.ok(errors.name);
  assert.ok(errors.code);
  assert.ok(errors.capacity);
  assert.ok(errors.responsibleAuthority);
  assert.ok(errors.slug);
  assert.ok(errors.imageUrl);

  const inventory = [
    {
      ...makeRpcSpaceRow({ id: '1', name: 'Main Auditorium', code: 'CCC-001', category: 'Auditorium', is_active: true }),
      id: 'space-aud-01',
      dbId: '1',
      spaceCategory: 'Auditorium',
      broadCategory: 'Events',
      facilities: [],
      facilityIds: [],
      facilityNames: [],
      status: 'Available',
      permittedActivities: [],
      bookingType: 'Approval Required',
      requiresPermissionLetter: true,
      responsibleAuthority: 'Principal / Registrar',
      isActive: true,
    },
    {
      ...makeRpcSpaceRow({ id: '2', name: 'Old Annex Lab', code: 'TECH-099', category: 'Laboratories', is_active: false }),
      id: 'space-tech-099',
      dbId: '2',
      spaceCategory: 'Laboratories',
      broadCategory: 'Technical',
      facilities: [],
      facilityIds: [],
      facilityNames: [],
      status: 'Under Maintenance',
      permittedActivities: [],
      bookingType: 'Approval Required',
      requiresPermissionLetter: true,
      responsibleAuthority: 'HOD',
      isActive: false,
    },
  ];

  assert.equal(
    filterAdminSpaces(inventory, {
      query: 'ccc-001',
      category: 'All',
      activation: 'Active',
    }).length,
    1,
  );
  assert.equal(
    filterAdminSpaces(inventory, {
      query: '',
      category: 'Laboratories',
      activation: 'Inactive',
    }).length,
    1,
  );

  const adminServiceSource = fs.readFileSync(
    path.join(FRONTEND_SRC_DIR, 'services/adminSpaceService.ts'),
    'utf8',
  );
  assert.doesNotMatch(adminServiceSource, /\.delete\(|\.insert\(|\.update\(/);
});
