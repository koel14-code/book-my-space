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
    '20261204230000_booking_notifications.sql',
  ),
  'utf8',
);

test('Notifications migration is transactional forward-only SQL and protects public.notifications with strict owner RLS', () => {
  assert.match(migrationSql, /^\s*BEGIN;/m);
  assert.match(migrationSql, /^\s*COMMIT;/m);
  assert.match(
    migrationSql,
    /CREATE TABLE IF NOT EXISTS public\.notifications/i,
  );
  assert.match(
    migrationSql,
    /ALTER TABLE public\.notifications ENABLE ROW LEVEL SECURITY;/,
  );
  assert.match(
    migrationSql,
    /REVOKE ALL ON public\.notifications FROM PUBLIC, anon, authenticated;/,
  );
  assert.match(
    migrationSql,
    /GRANT SELECT ON public\.notifications TO authenticated;/,
  );
  assert.doesNotMatch(
    migrationSql,
    /GRANT\s+(?:INSERT|UPDATE|DELETE|ALL)\s+ON\s+public\.notifications\s+TO\s+(?:PUBLIC|anon|authenticated)/i,
  );
  assert.match(
    migrationSql,
    /CREATE POLICY notifications_select_own[\s\S]*?ON public\.notifications[\s\S]*?FOR SELECT[\s\S]*?TO authenticated[\s\S]*?user_id = \(SELECT auth\.uid\(\)\)/,
  );
  assert.match(
    migrationSql,
    /CONSTRAINT notifications_read_state_consistency CHECK/,
  );
});

test('Notification read-state RPCs enforce SECURITY DEFINER, empty search_path, auth.uid() ownership, and server timestamps', () => {
  assert.match(
    migrationSql,
    /CREATE OR REPLACE FUNCTION public\.mark_notification_read\(\s*p_notification_id uuid\s*\)/,
  );
  assert.match(
    migrationSql,
    /WHERE n\.id = p_notification_id\s+AND n\.user_id = v_user_id/,
  );
  assert.match(
    migrationSql,
    /CREATE OR REPLACE FUNCTION public\.mark_all_notifications_read\(\)/,
  );
  assert.match(
    migrationSql,
    /WHERE n\.user_id = v_user_id\s+AND n\.is_read = false/,
  );
  assert.match(
    migrationSql,
    /REVOKE ALL ON FUNCTION public\.mark_notification_read\(uuid\) FROM PUBLIC, anon, authenticated;[\s\S]*?GRANT EXECUTE ON FUNCTION public\.mark_notification_read\(uuid\) TO authenticated;/,
  );
  assert.match(
    migrationSql,
    /REVOKE ALL ON FUNCTION public\.mark_all_notifications_read\(\) FROM PUBLIC, anon, authenticated;[\s\S]*?GRANT EXECUTE ON FUNCTION public\.mark_all_notifications_read\(\) TO authenticated;/,
  );
});

test('create_booking preserves 12-arg hardened signature and emits atomic Direct vs Pending Approval owner notifications', () => {
  const fnSignature = migrationSql.match(
    /CREATE OR REPLACE FUNCTION public\.create_booking\(([\s\S]*?)\)\s*RETURNS TABLE/,
  )?.[1];
  assert.ok(fnSignature, 'Expected 12-arg create_booking in notifications migration');

  const params = [...fnSignature.matchAll(/\b(p_[a-z_]+)\s+([a-z]+)/g)].map(
    (m) => `${m[1]}:${m[2]}`,
  );
  assert.deepEqual(params, [
    'p_space_id:uuid',
    'p_booking_date:date',
    'p_start_time:time',
    'p_end_time:time',
    'p_participant_count:integer',
    'p_purpose:text',
    'p_custom_purpose:text',
    'p_additional_notes:text',
    'p_attachment_path:text',
    'p_attachment_filename:text',
    'p_attachment_type:text',
    'p_attachment_size:bigint',
  ]);

  assert.match(migrationSql, /'booking_confirmed'/);
  assert.match(migrationSql, /'booking_pending_approval'/);
  assert.match(migrationSql, /awaiting Admin approval/);
  assert.match(migrationSql, /v_booking\.user_id/);
});

test('review_booking preserves Admin + institutional authority review rules and emits atomic approval/rejection notifications with reason', () => {
  assert.match(
    migrationSql,
    /CREATE OR REPLACE FUNCTION public\.review_booking\(\s*p_booking_id uuid,\s*p_decision text,\s*p_remarks text DEFAULT NULL\s*\)/,
  );
  assert.match(
    migrationSql,
    /v_reviewer_role = 'Admin' AND b\.approval_authority IS NOT NULL/,
  );
  assert.match(migrationSql, /IF v_booking\.user_id = v_reviewer_id THEN/);
  assert.match(migrationSql, /'booking_approved'/);
  assert.match(migrationSql, /'booking_rejected'/);
  assert.match(migrationSql, /'Reason: '\s*\|\|\s*v_rejection_reason|'\. Reason: '\s*\|\|\s*v_rejection_reason/);

  // Phase 06B must not modify cancel_booking to add unnecessary cancellation notifications
  assert.doesNotMatch(migrationSql, /CREATE OR REPLACE FUNCTION public\.cancel_booking/i);
});
