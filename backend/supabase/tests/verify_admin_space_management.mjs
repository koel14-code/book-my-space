import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SUPABASE_DIR = path.resolve(__dirname, '..');

const migrationSql = fs.readFileSync(
  path.join(
    SUPABASE_DIR,
    'migrations',
    '20261204240000_admin_space_management.sql',
  ),
  'utf8',
);

function extractFunctionBlock(signaturePrefix) {
  const start = migrationSql.indexOf(signaturePrefix);
  assert.notEqual(start, -1, `Expected function ${signaturePrefix}`);
  const end = migrationSql.indexOf('$$;', start);
  assert.notEqual(end, -1, `Expected closing delimiter for ${signaturePrefix}`);
  return migrationSql.slice(start, end + 3);
}

test('Admin space management migration is transactional forward-only SQL and preserves bookings RLS & existing student SELECT policies', () => {
  assert.match(migrationSql, /^\s*BEGIN;/m);
  assert.match(migrationSql, /^\s*COMMIT;/m);

  // Must NOT alter bookings, approval_history, booking_attachments, profiles, or notifications RLS
  assert.doesNotMatch(
    migrationSql,
    /POLICY[\s\S]*?ON\s+public\.(?:bookings|approval_history|booking_attachments|profiles|notifications)\b/i,
  );

  // Must NOT drop or modify existing student/authority SELECT policies
  for (const preservedPolicy of [
    'spaces_select_active',
    'facilities_select_authenticated',
    'space_facilities_select_active_spaces',
    'spaces_select_for_authorized_bookings',
  ]) {
    assert.doesNotMatch(
      migrationSql,
      new RegExp(`DROP POLICY[^;]*${preservedPolicy}\\b`, 'i'),
    );
  }

  // Must add Admin-only SELECT policies for inactive spaces & their facilities
  assert.match(
    migrationSql,
    /CREATE POLICY spaces_select_admin\s+ON public\.spaces\s+FOR SELECT\s+TO authenticated[\s\S]*?p\.role = 'Admin'/i,
  );
  assert.match(
    migrationSql,
    /CREATE POLICY space_facilities_select_admin\s+ON public\.space_facilities\s+FOR SELECT\s+TO authenticated[\s\S]*?p\.role = 'Admin'/i,
  );
});

test('No direct client INSERT, UPDATE, or DELETE privileges are granted on spaces, facilities, or space_facilities', () => {
  assert.doesNotMatch(
    migrationSql,
    /GRANT\s+(?:INSERT|UPDATE|DELETE|ALL)\s+ON\s+public\.(?:spaces|facilities|space_facilities)\s+TO\s+(?:PUBLIC|anon|authenticated)/i,
  );
  assert.doesNotMatch(
    migrationSql,
    /FOR\s+(?:INSERT|UPDATE|DELETE|ALL)\s+TO\s+(?:PUBLIC|anon|authenticated)/i,
  );
});

test('All 5 Admin RPCs enforce SECURITY DEFINER, empty search_path, auth.uid() non-null, exact Admin role, and execute restrictions', () => {
  const rpcs = [
    {
      prefix: 'CREATE OR REPLACE FUNCTION public.admin_get_dashboard_summary()',
      revokeGrant:
        /REVOKE ALL ON FUNCTION public\.admin_get_dashboard_summary\(\) FROM PUBLIC, anon, authenticated;\s*GRANT EXECUTE ON FUNCTION public\.admin_get_dashboard_summary\(\) TO authenticated;/,
    },
    {
      prefix: 'CREATE OR REPLACE FUNCTION public.admin_create_facility(',
      revokeGrant:
        /REVOKE ALL ON FUNCTION public\.admin_create_facility\(text, text\) FROM PUBLIC, anon, authenticated;\s*GRANT EXECUTE ON FUNCTION public\.admin_create_facility\(text, text\) TO authenticated;/,
    },
    {
      prefix: 'CREATE OR REPLACE FUNCTION public.admin_create_space(',
      revokeGrant:
        /REVOKE ALL ON FUNCTION public\.admin_create_space\([\s\S]*?\) FROM PUBLIC, anon, authenticated;\s*GRANT EXECUTE ON FUNCTION public\.admin_create_space\([\s\S]*?\) TO authenticated;/,
    },
    {
      prefix: 'CREATE OR REPLACE FUNCTION public.admin_update_space(',
      revokeGrant:
        /REVOKE ALL ON FUNCTION public\.admin_update_space\([\s\S]*?\) FROM PUBLIC, anon, authenticated;\s*GRANT EXECUTE ON FUNCTION public\.admin_update_space\([\s\S]*?\) TO authenticated;/,
    },
    {
      prefix: 'CREATE OR REPLACE FUNCTION public.admin_set_space_active(',
      revokeGrant:
        /REVOKE ALL ON FUNCTION public\.admin_set_space_active\(uuid, boolean\) FROM PUBLIC, anon, authenticated;\s*GRANT EXECUTE ON FUNCTION public\.admin_set_space_active\(uuid, boolean\) TO authenticated;/,
    },
  ];

  for (const { prefix, revokeGrant } of rpcs) {
    const block = extractFunctionBlock(prefix);
    assert.match(block, /LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = ''/);
    assert.match(block, /v_caller_id := auth\.uid\(\);\s+IF v_caller_id IS NULL THEN/);
    assert.match(block, /IF NOT FOUND OR v_caller_role <> 'Admin' THEN/);
    assert.match(migrationSql, revokeGrant);
  }
});

test('admin_get_dashboard_summary returns aggregate space & utilization metrics without leaking student PII, notes, or attachment metadata', () => {
  const block = extractFunctionBlock(
    'CREATE OR REPLACE FUNCTION public.admin_get_dashboard_summary()',
  );

  for (const expectedMetric of [
    "'total_spaces'",
    "'active_spaces'",
    "'inactive_spaces'",
    "'total_bookings'",
    "'pending_approvals'",
    "'confirmed_bookings'",
    "'space_utilization'",
    "'confirmed_hours'",
  ]) {
    assert.ok(
      block.includes(expectedMetric),
      `Expected aggregate metric ${expectedMetric}`,
    );
  }

  for (const forbiddenField of [
    'user_id',
    'additional_notes',
    'custom_purpose',
    'booking_attachments',
    'storage_path',
    'email',
    'institutional_id',
  ]) {
    assert.doesNotMatch(
      block,
      new RegExp(`\\b${forbiddenField}\\b`, 'i'),
      `Dashboard summary must not expose sensitive field ${forbiddenField}`,
    );
  }
});

test('admin_create_space and admin_update_space enforce category consistency, Direct vs Approval Required rules, slug stability, and facility integrity', () => {
  const createBlock = extractFunctionBlock(
    'CREATE OR REPLACE FUNCTION public.admin_create_space(',
  );
  const updateBlock = extractFunctionBlock(
    'CREATE OR REPLACE FUNCTION public.admin_update_space(',
  );

  for (const block of [createBlock, updateBlock]) {
    assert.match(block, /Direct spaces cannot assign a responsible approval authority/);
    assert.match(block, /Direct spaces cannot require a permission letter upload/);
    assert.match(block, /Approval Required spaces must assign a valid institutional authority/);
    assert.match(block, /One or more selected facilities do not exist/);
    assert.match(block, /INSERT INTO public\.space_facilities/);
  }

  // Slug stability on update unless explicitly changed
  assert.match(
    updateBlock,
    /IF v_requested_slug IS NULL OR v_requested_slug = v_existing\.slug THEN\s+v_final_slug := v_existing\.slug;/,
  );

  // Atomic facility removal + insertion on update
  assert.match(
    updateBlock,
    /DELETE FROM public\.space_facilities AS sf[\s\S]*?WHERE sf\.space_id = v_updated\.id/,
  );
});

test('Capacity reduction protection blocks unsafe shrinking against future Confirmed/Pending bookings and deactivation never deletes spaces or cancels bookings', () => {
  const updateBlock = extractFunctionBlock(
    'CREATE OR REPLACE FUNCTION public.admin_update_space(',
  );
  const activeBlock = extractFunctionBlock(
    'CREATE OR REPLACE FUNCTION public.admin_set_space_active(',
  );

  assert.match(updateBlock, /FOR UPDATE/);
  assert.match(updateBlock, /IF p_capacity < v_existing\.capacity THEN/);
  assert.match(
    updateBlock,
    /b\.status IN \('Confirmed', 'Pending Approval'\)[\s\S]*?pg_catalog\.upper\(b\.slot_range\) > v_campus_now[\s\S]*?b\.participant_count > p_capacity/,
  );
  assert.match(updateBlock, /CAPACITY_REDUCTION_CONFLICT/);

  // Must NEVER physically delete spaces or silently mutate/cancel bookings
  assert.doesNotMatch(migrationSql, /DELETE FROM public\.spaces/i);
  assert.doesNotMatch(migrationSql, /UPDATE public\.bookings/i);
  assert.match(activeBlock, /SET is_active = p_is_active/);
  assert.doesNotMatch(migrationSql, /CREATE OR REPLACE FUNCTION public\.(?:create_booking|cancel_booking|review_booking)/i);
});
