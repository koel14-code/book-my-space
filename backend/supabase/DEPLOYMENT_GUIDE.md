# Supabase Deployment Guide — BOOK MY SPACE (Phase 05B.1)

> **Target Migration File:** `backend/supabase/migrations/20261204151500_initial_schema.sql`  
> **Scope:** Schema creation, booking conflict exclusion constraint, participant-capacity trigger, and deny-by-default RLS + least-privilege baseline.  
> **Important:** Do **not** weaken RLS policies, grant `anon`/`authenticated` access early, or seed mock/test users during this deployment.

---

## 1. Supabase Dashboard Navigation

1. Sign in to [Supabase Dashboard](https://supabase.com/dashboard) and select your **BOOK MY SPACE** project.
2. In the left sidebar, click **SQL Editor**.
3. Click **+ New query** (or **New snippet**) to open an empty query tab.

---

## 2. Pre-Deployment Safety Checks (Read-Only)

Before executing the migration, run this read-only check in the **SQL Editor** to ensure the project does not already contain conflicting tables or functions in `public`:

```sql
-- 1. Check whether any of the 7 target tables already exist
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles',
    'spaces',
    'facilities',
    'space_facilities',
    'bookings',
    'approval_history',
    'booking_attachments'
  )
ORDER BY tablename;

-- 2. Check whether target functions already exist
SELECT proname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND proname IN ('set_updated_at', 'validate_booking_capacity');

-- 3. Check currently installed extensions
SELECT e.extname, n.nspname AS schema_name
FROM pg_extension e
JOIN pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname IN ('pgcrypto', 'btree_gist');
```

**Expected on a fresh Supabase project:**
- Query 1 returns **0 rows**.
- Query 2 returns **0 rows**.
- Query 3 typically shows `pgcrypto` in `extensions` (and `btree_gist` either absent or in `extensions`).

> [!WARNING]
> If Query 1 returns existing tables with a different schema, **stop** and inspect them before running the migration. `CREATE TABLE IF NOT EXISTS` will not overwrite existing tables, which could cause index or trigger creation errors if columns differ.

---

## 3. Executing the Migration

1. Open `backend/supabase/migrations/20261204151500_initial_schema.sql` locally and copy its **entire** contents.
2. Paste the SQL into a new **SQL Editor** query tab in Supabase.
3. Verify the query target is your intended project (check project name in the top bar).
4. Click **Run** (or press `Ctrl+Enter` / `Cmd+Enter`).
5. Confirm the SQL Editor reports success with zero errors.

---

## 4. Post-Deployment Verification Queries

Run each verification query below in a new **SQL Editor** tab. None of these queries modify data or weaken security.

### 4.1 Verify All 7 Tables & Deny-by-Default RLS Status

```sql
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced,
  COUNT(p.policyname) AS policy_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_policies p
  ON p.schemaname = n.nspname
 AND p.tablename = c.relname
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'profiles',
    'spaces',
    'facilities',
    'space_facilities',
    'bookings',
    'approval_history',
    'booking_attachments'
  )
GROUP BY c.relname, c.relrowsecurity, c.relforcerowsecurity
ORDER BY c.relname;
```

**Expected:** All **7 rows** appear with `rls_enabled = true` and `policy_count = 0` (deny-by-default).

### 4.2 Verify Client Privileges Are Revoked & `service_role` Is Preserved

```sql
SELECT
  table_name,
  grantee,
  string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN (
    'profiles',
    'spaces',
    'facilities',
    'space_facilities',
    'bookings',
    'approval_history',
    'booking_attachments'
  )
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
GROUP BY table_name, grantee
ORDER BY table_name, grantee;
```

**Expected:** Only `service_role` appears with table privileges (`DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE`). `PUBLIC`, `anon`, and `authenticated` must have **no rows**.

### 4.3 Verify the Booking Exclusion Constraint & Generated `slot_range`

```sql
-- Check exclusion constraint
SELECT
  conname AS constraint_name,
  contype AS constraint_type,
  pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.bookings'::regclass
  AND conname = 'bookings_no_overlapping_active_slots';

-- Check generated slot_range column
SELECT
  column_name,
  data_type,
  is_generated,
  generation_expression
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'bookings'
  AND column_name = 'slot_range';
```

**Expected:**
- `constraint_type = 'x'` (`EXCLUDE USING gist (space_id WITH =, slot_range WITH &&) WHERE ((status = ANY (ARRAY['Confirmed'::text, 'Pending Approval'::text])))`).
- `slot_range` shows `data_type = 'tsrange'`, `is_generated = 'ALWAYS'`.

### 4.4 Verify the Capacity-Validation Trigger

```sql
SELECT
  t.tgname AS trigger_name,
  pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t
WHERE t.tgrelid = 'public.bookings'::regclass
  AND NOT t.tgisinternal
ORDER BY t.tgname;
```

**Expected:** Both `trg_bookings_set_updated_at` and `trg_bookings_validate_capacity` (`BEFORE INSERT OR UPDATE OF space_id, participant_count ON public.bookings`) appear.

### 4.5 Verify Function Security & Revoked `EXECUTE` Privileges

```sql
SELECT
  p.proname AS function_name,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  has_function_privilege('public', p.oid, 'EXECUTE') AS public_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('set_updated_at', 'validate_booking_capacity')
ORDER BY p.proname;
```

**Expected:**
- `set_updated_at`: `is_security_definer = false`, `function_config = {search_path=}`
- `validate_booking_capacity`: `is_security_definer = true`, `function_config = {search_path=}`
- Both functions show `anon_can_execute = false`, `authenticated_can_execute = false`, and `public_can_execute = false`.

---

## 5. What to Do If Execution Fails

1. **Read the exact PostgreSQL error message and line number** in the SQL Editor output before re-running anything.
2. **Do not drop tables blindly or disable RLS / add `USING (true)` policies** to work around an error.
3. **Check common causes:**
   - **Pre-existing table collision:** If a table with the same name already existed, inspect its columns (`\d` or `information_schema.columns`) to determine whether it is a leftover test table that can be safely archived/removed manually.
   - **Extension / operator class resolution:** Confirm `btree_gist` is enabled (`SELECT * FROM pg_extension WHERE extname = 'btree_gist';`) and verify its schema (`extensions` vs `public`).
   - **Partial execution:** If the SQL Editor executed statements individually rather than in a single transaction and failed partway through, run the Section 2 inspection queries to see which tables/functions were already created, resolve the specific cause, and re-run cleanly (since all DDL statements use `IF NOT EXISTS` / `CREATE OR REPLACE`).
4. **Reset `search_path` if a failure occurred mid-script:** Run `RESET search_path;` in the SQL Editor if an aborted script ran `SET search_path = public, extensions;` before reaching `RESET search_path;`.
