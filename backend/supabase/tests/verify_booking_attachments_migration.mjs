import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseDir = path.resolve(__dirname, '..');

const migrationSql = fs.readFileSync(
  path.join(
    supabaseDir,
    'migrations',
    '20261204210000_booking_attachments_storage.sql',
  ),
  'utf8',
);

const coreMigrationSql = fs.readFileSync(
  path.join(
    supabaseDir,
    'migrations',
    '20261204180000_bookings_core_access.sql',
  ),
  'utf8',
);

const storagePoliciesDoc = fs.readFileSync(
  path.join(supabaseDir, 'STORAGE_POLICIES_SETUP.md'),
  'utf8',
);

test('SQL Editor migration avoids storage.objects DDL that requires table ownership', () => {
  assert.doesNotMatch(
    migrationSql,
    /(?:CREATE|DROP)\s+POLICY[\s\S]*?ON\s+storage\.objects/i,
    'storage.objects policy DDL must be managed via Supabase Dashboard / supabase_storage_admin',
  );
  assert.match(migrationSql, /^\s*BEGIN;/m);
  assert.match(migrationSql, /^\s*COMMIT;/m);
});

test('Private permission-letters bucket configuration is idempotent and strict', () => {
  const bucketSection = migrationSql
    .split('INSERT INTO storage.buckets')[1]
    .split('ON CONFLICT (id) DO UPDATE')[1];

  assert.match(migrationSql, /'permission-letters'/);
  assert.match(bucketSection, /public\s*=\s*false/);
  assert.match(migrationSql, /5242880/);
  assert.match(
    migrationSql,
    /ARRAY\['application\/pdf',\s*'image\/jpeg',\s*'image\/png'\]/,
  );
});

test('public.booking_attachments allows SELECT only to authenticated owners and 4 authority roles', () => {
  assert.match(
    migrationSql,
    /REVOKE ALL ON public\.booking_attachments FROM PUBLIC, anon, authenticated;/,
  );
  assert.match(
    migrationSql,
    /GRANT SELECT ON public\.booking_attachments TO authenticated;/,
  );
  assert.doesNotMatch(
    migrationSql,
    /GRANT (?:INSERT|UPDATE|DELETE|ALL) ON public\.booking_attachments TO (?:PUBLIC|anon|authenticated)/i,
  );
  assert.match(
    migrationSql,
    /CREATE POLICY booking_attachments_select_authorized[\s\S]*?FOR SELECT[\s\S]*?TO authenticated/,
  );
  assert.doesNotMatch(migrationSql, /'Admin'|'Faculty'|'Student'/);
});

test('create_booking drops 8-arg overload and replaces with 12-arg metadata-hardened RPC', () => {
  assert.match(
    migrationSql,
    /DROP FUNCTION IF EXISTS public\.create_booking\(\s*uuid,\s*date,\s*time,\s*time,\s*integer,\s*text,\s*text,\s*text\s*\);/,
  );

  const fnSignature = migrationSql.match(
    /CREATE OR REPLACE FUNCTION public\.create_booking\(([\s\S]*?)\)\s*RETURNS TABLE/,
  )?.[1];
  assert.ok(fnSignature, 'Expected 12-arg create_booking definition');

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

  assert.match(
    migrationSql,
    /LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = ''/,
  );
  assert.match(
    migrationSql,
    /REVOKE ALL ON FUNCTION public\.create_booking\([\s\S]*?\) FROM PUBLIC, anon, authenticated;[\s\S]*?GRANT EXECUTE ON FUNCTION public\.create_booking\([\s\S]*?\) TO authenticated;/,
  );
});

test('create_booking derives MIME type and size from storage.objects.metadata and verifies owner_id', () => {
  assert.match(migrationSql, /so\.owner_id/);
  assert.match(migrationSql, /so\.metadata ->> 'mimetype'/);
  assert.match(migrationSql, /so\.metadata ->> 'size'/);
  assert.match(
    migrationSql,
    /v_stored_owner_id IS DISTINCT FROM \(v_user_id::text\)/,
  );
  assert.match(
    migrationSql,
    /IF v_stored_mime IS NULL OR v_stored_size IS NULL THEN/,
  );
  assert.match(
    migrationSql,
    /IF v_stored_mime <> v_attachment_type OR v_stored_size <> v_attachment_size THEN/,
  );
  assert.match(
    migrationSql,
    /INSERT INTO public\.booking_attachments[\s\S]*?VALUES \([\s\S]*?v_stored_mime,\s*v_stored_size\s*\)/,
  );
});

test('create_booking preserves all 05E.1 core checks and conflict handling', () => {
  for (const snippet of [
    "v_space.availability_status = 'Under Maintenance'",
    "pg_catalog.now() AT TIME ZONE 'Asia/Kolkata'",
    "time '24:00:00'",
    'v_slot_start <= v_campus_now',
    'v_slot_end <= v_campus_now',
    'pg_catalog.char_length(v_purpose) > 120',
    'pg_catalog.char_length(v_custom_purpose) > 200',
    'pg_catalog.char_length(v_notes) > 1000',
    "v_constraint_name = 'bookings_reference_code_key'",
    'WHEN exclusion_violation THEN',
  ]) {
    assert.ok(
      coreMigrationSql.includes(snippet) && migrationSql.includes(snippet),
      `Expected core parity check preserved: ${snippet}`,
    );
  }
});

test('Dashboard Storage policy guide enforces strict folder, owner_id, authority, and unlinked-delete rules', () => {
  assert.match(storagePoliciesDoc, /permission_letters_insert_own/);
  assert.match(storagePoliciesDoc, /permission_letters_select_authorized/);
  assert.match(storagePoliciesDoc, /permission_letters_delete_own_unlinked/);
  assert.match(
    storagePoliciesDoc,
    /pg_catalog\.array_length\(storage\.foldername\(name\), 1\) = 1/,
  );
  assert.match(storagePoliciesDoc, /owner_id = \(\(SELECT auth\.uid\(\)\)::text\)/);
  assert.match(
    storagePoliciesDoc,
    /NOT EXISTS \(\s*SELECT 1\s+FROM public\.booking_attachments AS ba/,
  );
  const sqlCodeBlocks = [...storagePoliciesDoc.matchAll(/```sql\n([\s\S]*?)```/g)].map(
    (m) => m[1],
  );
  assert.equal(sqlCodeBlocks.length, 4);
  for (const block of sqlCodeBlocks) {
    assert.doesNotMatch(block, /CREATE POLICY|DROP POLICY/i);
  }
});
