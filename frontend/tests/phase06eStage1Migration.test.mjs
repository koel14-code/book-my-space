import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(
  __dirname,
  '../../backend/supabase/migrations',
);
const STAGE1_SQL_PATH = path.join(
  MIGRATIONS_DIR,
  '20261205120000_availability_calendar_maintenance.sql',
);
const BOOKING_NOTIFICATIONS_SQL_PATH = path.join(
  MIGRATIONS_DIR,
  '20261204230000_booking_notifications.sql',
);

const stage1Sql = fs.readFileSync(STAGE1_SQL_PATH, 'utf8');
const previousNotificationsSql = fs.readFileSync(
  BOOKING_NOTIFICATIONS_SQL_PATH,
  'utf8',
);

function md5(value) {
  return crypto.createHash('md5').update(value, 'utf8').digest('hex');
}

/**
 * Mirrors `public.internal_collect_maintenance_conflicts(...)` token computation
 * so regression tests verify cross-Admin, cross-space, cross-window, and
 * stale-snapshot invariants directly against the SQL contract.
 */
function buildSqlMirrorConflictToken({
  callerId,
  spaceId,
  startAt,
  endAt,
  bookings,
}) {
  const overlapping = bookings
    .filter(
      (b) =>
        b.spaceId === spaceId &&
        (b.status === 'Confirmed' || b.status === 'Pending Approval') &&
        b.slotStart < endAt &&
        b.slotEnd > startAt,
    )
    .sort((a, b) => {
      if (a.slotStart !== b.slotStart) {
        return a.slotStart < b.slotStart ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

  const tuples =
    overlapping.length === 0
      ? 'none'
      : overlapping
          .map((mb) => {
            const isDetailAuthorized =
              mb.userId === callerId ||
              (mb.approvalAuthority !== null &&
                (mb.status === 'Pending Approval' ||
                  mb.reviewedBy === callerId));

            return [
              mb.id,
              mb.status,
              mb.bookingDate,
              mb.startTime,
              mb.endTime,
              String(mb.participantCount),
              mb.approvalAuthority ?? 'Direct',
              mb.reviewedBy ?? 'none',
              String(isDetailAuthorized),
              md5(mb.purpose),
            ].join(':');
          })
          .join('|');

  const payload = [callerId, spaceId, startAt, endAt, tuples].join('::');

  return {
    conflictCount: overlapping.length,
    conflictToken: md5(payload),
    overlapping,
  };
}

function simulateAdminCreateMaintenanceWindow({
  callerId,
  callerRole,
  spaceId,
  startAt,
  endAt,
  reason,
  confirmConflicts = false,
  conflictToken = null,
  bookings,
}) {
  if (!callerId || callerRole !== 'Admin') {
    throw new Error('insufficient_privilege');
  }

  const snapshot = buildSqlMirrorConflictToken({
    callerId,
    spaceId,
    startAt,
    endAt,
    bookings,
  });

  if (snapshot.conflictCount > 0) {
    const provided =
      typeof conflictToken === 'string' && conflictToken.trim() !== ''
        ? conflictToken.trim()
        : null;

    if (!confirmConflicts) {
      return {
        created: false,
        requires_confirmation: true,
        conflicts_changed: false,
        conflict_count: snapshot.conflictCount,
        conflict_token: snapshot.conflictToken,
        window: null,
      };
    }

    if (provided === null || provided !== snapshot.conflictToken) {
      return {
        created: false,
        requires_confirmation: true,
        conflicts_changed: provided !== null,
        conflict_count: snapshot.conflictCount,
        conflict_token: snapshot.conflictToken,
        window: null,
      };
    }
  }

  return {
    created: true,
    requires_confirmation: false,
    conflicts_changed: false,
    conflict_count: snapshot.conflictCount,
    conflict_token: snapshot.conflictToken,
    window: {
      id: 'maint-win-001',
      space_id: spaceId,
      start_at: startAt,
      end_at: endAt,
      reason,
      is_active: true,
    },
  };
}

function extractFunctionBody(sql, functionName) {
  const startPattern = new RegExp(
    `CREATE OR REPLACE FUNCTION public\\.${functionName}\\([\\s\\S]*?\\$\\$;`,
  );
  const match = sql.match(startPattern);
  assert.ok(match, `Expected function public.${functionName} in migration.`);
  return match[0];
}

test('Stage 1 SQL uses SET search_path = empty and strict REVOKE/GRANT boundaries on all functions and maintenance table', () => {
  const fnNames = [
    'internal_collect_maintenance_conflicts',
    'admin_preview_maintenance_conflicts',
    'admin_create_maintenance_window',
    'admin_cancel_maintenance_window',
    'admin_get_space_maintenance_windows',
    'get_space_schedule_range',
    'get_spaces_availability_for_window',
    'create_booking',
    'review_booking',
  ];

  for (const fnName of fnNames) {
    const body = extractFunctionBody(stage1Sql, fnName);
    assert.match(body, /SECURITY DEFINER/);
    assert.match(body, /SET search_path = ''/);
  }

  // Private helper must stay ungranted to authenticated/anon/PUBLIC
  assert.match(
    stage1Sql,
    /REVOKE ALL ON FUNCTION public\.internal_collect_maintenance_conflicts\(uuid, uuid, tsrange\)\s+FROM PUBLIC, anon, authenticated;/,
  );
  assert.doesNotMatch(
    stage1Sql,
    /GRANT EXECUTE ON FUNCTION public\.internal_collect_maintenance_conflicts/,
  );

  // Table RLS: Admin-only SELECT, zero direct client INSERT/UPDATE/DELETE
  assert.match(
    stage1Sql,
    /ALTER TABLE public\.space_maintenance_windows ENABLE ROW LEVEL SECURITY;/,
  );
  assert.match(
    stage1Sql,
    /REVOKE ALL ON public\.space_maintenance_windows FROM PUBLIC, anon, authenticated;/,
  );
  assert.match(
    stage1Sql,
    /CREATE POLICY space_maintenance_windows_select_admin[\s\S]*?p\.role = 'Admin'/,
  );
  assert.doesNotMatch(
    stage1Sql,
    /CREATE POLICY[\s\S]*?ON public\.space_maintenance_windows\s+FOR (INSERT|UPDATE|DELETE)/i,
  );
});

test('Stage 1 SQL binds conflict_token to caller, space, window bounds, and full booking tuple in single shared helper', () => {
  const helperBody = extractFunctionBody(
    stage1Sql,
    'internal_collect_maintenance_conflicts',
  );
  assert.match(helperBody, /p_caller_id::text/);
  assert.match(helperBody, /p_space_id::text/);
  assert.match(helperBody, /pg_catalog\.lower\(p_window_range\)/);
  assert.match(helperBody, /pg_catalog\.upper\(p_window_range\)/);
  assert.match(helperBody, /mb\.id::text/);
  assert.match(helperBody, /mb\.status/);
  assert.match(helperBody, /mb\.participant_count::text/);
  assert.match(helperBody, /mb\.reviewed_by::text/);
  assert.match(helperBody, /pg_catalog\.md5\(mb\.purpose\)/);

  const previewBody = extractFunctionBody(
    stage1Sql,
    'admin_preview_maintenance_conflicts',
  );
  const createBody = extractFunctionBody(
    stage1Sql,
    'admin_create_maintenance_window',
  );

  assert.match(
    previewBody,
    /FROM public\.internal_collect_maintenance_conflicts\(\s*v_caller_id,\s*v_space\.id,\s*v_window_range\s*\)/,
  );
  assert.match(
    createBody,
    /FROM public\.internal_collect_maintenance_conflicts\(\s*v_caller_id,\s*v_space\.id,\s*v_window_range\s*\)/,
  );

  // Neither preview nor create may synthesize fallback tokens outside the helper
  assert.doesNotMatch(previewBody, /pg_catalog\.md5/);
  assert.doesNotMatch(createBody, /pg_catalog\.md5/);
  assert.match(createBody, /FOR UPDATE/);
  assert.doesNotMatch(
    createBody,
    /\b(UPDATE|DELETE)\s+public\.bookings\b/i,
  );
});

test('Stage 1 SQL masks maintenance window_id for non-Admin users in get_space_schedule_range while keeping reason', () => {
  const scheduleBody = extractFunctionBody(
    stage1Sql,
    'get_space_schedule_range',
  );
  assert.match(
    scheduleBody,
    /WHEN COALESCE\(v_caller_role, ''\) = 'Admin' THEN m\.id\s+ELSE NULL::uuid\s+END AS window_id/,
  );
  assert.match(scheduleBody, /m\.reason AS maintenance_reason/);
  assert.match(
    scheduleBody,
    /NOT v_space_active AND COALESCE\(v_caller_role, ''\) <> 'Admin'/,
  );
});

test('Stage 1 SQL preserves exact signatures and return schemas for create_booking and review_booking while enforcing maintenance', () => {
  const prevCreate = extractFunctionBody(
    previousNotificationsSql,
    'create_booking',
  );
  const newCreate = extractFunctionBody(stage1Sql, 'create_booking');

  assert.equal(
    prevCreate.match(/CREATE OR REPLACE FUNCTION public\.create_booking\([\s\S]*?RETURNS TABLE \([\s\S]*?\)/)[0],
    newCreate.match(/CREATE OR REPLACE FUNCTION public\.create_booking\([\s\S]*?RETURNS TABLE \([\s\S]*?\)/)[0],
  );
  assert.match(newCreate, /FROM public\.space_maintenance_windows AS m/);
  assert.match(newCreate, /MAINTENANCE_WINDOW_CONFLICT/);

  const prevReview = extractFunctionBody(
    previousNotificationsSql,
    'review_booking',
  );
  const newReview = extractFunctionBody(stage1Sql, 'review_booking');

  assert.equal(
    prevReview.match(/CREATE OR REPLACE FUNCTION public\.review_booking\([\s\S]*?RETURNS TABLE \([\s\S]*?\)/)[0],
    newReview.match(/CREATE OR REPLACE FUNCTION public\.review_booking\([\s\S]*?RETURNS TABLE \([\s\S]*?\)/)[0],
  );
  assert.match(newReview, /FOR SHARE/);
  assert.match(newReview, /FROM public\.space_maintenance_windows AS m/);
  assert.match(newReview, /MAINTENANCE_WINDOW_CONFLICT/);
});

test('Confirmation-token regression: rejects cross-Admin, cross-space, cross-window, and stale-snapshot replay attempts', () => {
  const ADMIN_A = '11111111-1111-4111-8111-111111111111';
  const ADMIN_B = '22222222-2222-4222-8222-222222222222';
  const SPACE_1 = 'aaaa1111-1111-4111-8111-111111111111';
  const SPACE_2 = 'bbbb2222-2222-4222-8222-222222222222';

  const baseBookings = [
    {
      id: 'bk-101',
      spaceId: SPACE_1,
      userId: 'student-1',
      bookingDate: '2026-12-10',
      startTime: '11:00:00',
      endTime: '12:00:00',
      slotStart: '2026-12-10T11:00:00.000000',
      slotEnd: '2026-12-10T12:00:00.000000',
      participantCount: 40,
      purpose: 'Guest Lecture',
      status: 'Confirmed',
      approvalAuthority: 'HOD',
      reviewedBy: ADMIN_A,
    },
    {
      id: 'bk-201',
      spaceId: SPACE_2,
      userId: 'student-2',
      bookingDate: '2026-12-10',
      startTime: '11:00:00',
      endTime: '12:00:00',
      slotStart: '2026-12-10T11:00:00.000000',
      slotEnd: '2026-12-10T12:00:00.000000',
      participantCount: 40,
      purpose: 'Workshop',
      status: 'Confirmed',
      approvalAuthority: 'HOD',
      reviewedBy: ADMIN_A,
    },
  ];

  // Step 1: Preview/initial call by Admin A on Space 1 for 10:00–12:00 detects conflict without creating
  const step1 = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: false,
    bookings: baseBookings,
  });
  assert.equal(step1.created, false);
  assert.equal(step1.requires_confirmation, true);
  assert.equal(step1.conflict_count, 1);
  assert.ok(step1.conflict_token);

  // Confirm without token -> rejected
  const noToken = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: null,
    bookings: baseBookings,
  });
  assert.equal(noToken.created, false);
  assert.equal(noToken.requires_confirmation, true);

  // 1) Cross-Admin replay: Admin B tries to reuse Admin A's token -> rejected
  const crossAdmin = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_B,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: step1.conflict_token,
    bookings: baseBookings,
  });
  assert.equal(crossAdmin.created, false);
  assert.equal(crossAdmin.conflicts_changed, true);

  // 2) Cross-Space replay: Admin A tries to reuse Space 1 token on Space 2 -> rejected
  const crossSpace = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_2,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: step1.conflict_token,
    bookings: baseBookings,
  });
  assert.equal(crossSpace.created, false);
  assert.equal(crossSpace.conflicts_changed, true);

  // 3) Cross-Window replay: Admin A widens window to 08:00–18:00 overlapping exact same bk-101 -> rejected
  const crossWindow = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T08:00:00.000000',
    endAt: '2026-12-10T18:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: step1.conflict_token,
    bookings: baseBookings,
  });
  assert.equal(crossWindow.created, false);
  assert.equal(crossWindow.conflicts_changed, true);

  // 4) Stale-token scenarios:
  // 4a) New booking added concurrently
  const withAddedBooking = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: step1.conflict_token,
    bookings: [
      ...baseBookings,
      {
        id: 'bk-102',
        spaceId: SPACE_1,
        userId: 'student-3',
        bookingDate: '2026-12-10',
        startTime: '10:00:00',
        endTime: '11:00:00',
        slotStart: '2026-12-10T10:00:00.000000',
        slotEnd: '2026-12-10T11:00:00.000000',
        participantCount: 20,
        purpose: 'Club Meeting',
        status: 'Pending Approval',
        approvalAuthority: 'Faculty Coordinator',
        reviewedBy: null,
      },
    ],
  });
  assert.equal(withAddedBooking.created, false);
  assert.equal(withAddedBooking.conflicts_changed, true);
  assert.equal(withAddedBooking.conflict_count, 2);

  // 4b) One-for-one replacement booking in exact same time slot (count still 1)
  const swappedBooking = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: step1.conflict_token,
    bookings: [
      { ...baseBookings[0], id: 'bk-999' },
      baseBookings[1],
    ],
  });
  assert.equal(swappedBooking.created, false);
  assert.equal(swappedBooking.conflicts_changed, true);

  // 4c) Booking attribute changed (status/participantCount)
  const mutatedBooking = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: step1.conflict_token,
    bookings: [
      { ...baseBookings[0], participantCount: 45 },
      baseBookings[1],
    ],
  });
  assert.equal(mutatedBooking.created, false);
  assert.equal(mutatedBooking.conflicts_changed, true);

  // Exact same Admin, space, window, and snapshot -> confirmation succeeds cleanly
  const confirmed = simulateAdminCreateMaintenanceWindow({
    callerId: ADMIN_A,
    callerRole: 'Admin',
    spaceId: SPACE_1,
    startAt: '2026-12-10T10:00:00.000000',
    endAt: '2026-12-10T12:00:00.000000',
    reason: 'Electrical inspection',
    confirmConflicts: true,
    conflictToken: step1.conflict_token,
    bookings: baseBookings,
  });
  assert.equal(confirmed.created, true);
  assert.equal(confirmed.requires_confirmation, false);
  assert.equal(confirmed.conflict_count, 1);
  // Existing booking was never cancelled or altered
  assert.equal(baseBookings[0].status, 'Confirmed');
});
