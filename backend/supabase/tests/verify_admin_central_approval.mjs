import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SUPABASE_DIR = path.resolve(__dirname, '..');

const adminMigrationSql = fs.readFileSync(
  path.join(
    SUPABASE_DIR,
    'migrations/20261204220000_admin_central_approval_workflow.sql',
  ),
  'utf8',
);
const storagePoliciesDoc = fs.readFileSync(
  path.join(SUPABASE_DIR, 'STORAGE_POLICIES_SETUP.md'),
  'utf8',
);

test('Admin migration expands reviewed_by_authority and approval_history.authority CHECK constraints while retaining all 4 future roles', () => {
  assert.match(adminMigrationSql, /ALTER TABLE public\.bookings\s+ADD CONSTRAINT bookings_reviewed_by_authority_check/i);
  assert.match(adminMigrationSql, /ALTER TABLE public\.approval_history\s+ADD CONSTRAINT approval_history_authority_check/i);

  for (const role of [
    "'Admin'",
    "'Faculty Coordinator'",
    "'HOD'",
    "'Principal / Registrar'",
    "'Librarian'",
  ]) {
    assert.ok(
      adminMigrationSql.includes(role),
      `Expected role ${role} preserved in migration`,
    );
  }
});

test('Admin SELECT RLS policies cover Pending Approval across all categories while excluding Direct bookings, Students, and Faculty', () => {
  for (const policyName of [
    'bookings_select_assigned_authority',
    'approval_history_select_authorized',
    'spaces_select_for_authorized_bookings',
    'booking_attachments_select_authorized',
  ]) {
    assert.match(adminMigrationSql, new RegExp(`CREATE POLICY ${policyName}\\b`));
  }

  // Ensures Direct bookings (approval_authority IS NULL) are excluded from Admin authority access
  assert.equal(
    (adminMigrationSql.match(/approval_authority IS NOT NULL/g) ?? []).length >= 5,
    true,
  );
  assert.match(adminMigrationSql, /p\.role = 'Admin'/);
  assert.match(adminMigrationSql, /status = 'Pending Approval'/);
});

test('review_booking preserves SECURITY DEFINER, empty search_path, self-review block, IST cutoff, and Admin + future roles', () => {
  assert.match(adminMigrationSql, /CREATE OR REPLACE FUNCTION public\.review_booking\(/);
  assert.match(adminMigrationSql, /SECURITY DEFINER\s+SET search_path = ''/);
  assert.match(adminMigrationSql, /IF v_booking\.user_id = v_reviewer_id THEN/);
  assert.match(adminMigrationSql, /AT TIME ZONE 'Asia\/Kolkata'/);
  assert.match(adminMigrationSql, /v_reviewer_role = 'Admin' AND b\.approval_authority IS NOT NULL/);
  assert.match(adminMigrationSql, /REVOKE ALL ON FUNCTION public\.review_booking\(uuid, text, text\) FROM PUBLIC, anon, authenticated;/);
  assert.match(adminMigrationSql, /GRANT EXECUTE ON FUNCTION public\.review_booking\(uuid, text, text\) TO authenticated;/);
});

test('STORAGE_POLICIES_SETUP.md permits Admin signed-URL SELECT on pending/reviewed attachments without exposing Direct bookings', () => {
  assert.match(storagePoliciesDoc, /p\.role = 'Admin'/);
  assert.match(storagePoliciesDoc, /b\.status = 'Pending Approval'/);
  assert.match(storagePoliciesDoc, /b\.reviewed_by = \(\s*SELECT auth\.uid\(\)\s*\)|b\.reviewed_by = \(SELECT auth\.uid\(\)\)/);
  assert.match(storagePoliciesDoc, /b\.approval_authority IS NOT NULL/);
});
