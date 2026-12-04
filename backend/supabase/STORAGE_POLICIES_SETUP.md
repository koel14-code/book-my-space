# Supabase Storage Policy Setup — `permission-letters` (Stage 05E.5.1)

## Why Storage Policies Are Configured Outside the SQL Editor Migration

Confirmed against the live Supabase project:
- The SQL Editor role (`postgres`) can `INSERT` into `storage.buckets` and `SELECT` / `UPDATE` `storage.objects`.
- However, `storage.objects` is owned by `supabase_storage_admin`, and the SQL Editor role does **not** own `storage.objects` and is **not** a superuser (having `CREATEROLE` or missing `CREATE` on `storage` does not confer table ownership).
- In PostgreSQL, `CREATE POLICY` and `DROP POLICY` strictly require ownership of the target table (or superuser). Running `storage.objects` policy DDL inside `20261204210000_booking_attachments_storage.sql` would fail with `42501: must be owner of table objects` and roll back the entire migration.

**Safest Supported Deployment Order:**
1. Run [20261204210000_booking_attachments_storage.sql](migrations/20261204210000_booking_attachments_storage.sql) in the **Supabase SQL Editor**.
   - This creates/configures `permission-letters` with `public = false` (`5242880` bytes, `application/pdf`, `image/jpeg`, `image/png`), enables `SELECT`-only RLS on `public.booking_attachments`, and upgrades `public.create_booking`.
   - Because `storage.objects` has RLS enabled by default in Supabase, the private bucket remains **deny-by-default** until Step 2 adds the policies.
2. Add the **3 RLS policies** below to `permission-letters` in **Supabase Dashboard → Storage → Policies** (which executes through Supabase's managed `supabase_storage_admin` service) — or apply them using Supabase CLI / a superuser connection (`supabase_storage_admin`).

---

## Policy 1 — Authenticated Owner Upload (`INSERT`)

- **Bucket:** `permission-letters`
- **Policy Name:** `permission_letters_insert_own`
- **Allowed Operation:** `INSERT`
- **Target Roles:** `authenticated`
- **`WITH CHECK` Expression:**

```sql
(SELECT auth.uid()) IS NOT NULL
AND bucket_id = 'permission-letters'
AND pg_catalog.array_length(storage.foldername(name), 1) = 1
AND (storage.foldername(name))[1] = ((SELECT auth.uid())::text)
AND name ~ (
  '^'
  || ((SELECT auth.uid())::text)
  || '/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(pdf|jpg|jpeg|png)$'
)
```

---

## Policy 2 — Owner, Assigned Authority, Central Admin, or Unlinked Uploader Read (`SELECT`)

- **Bucket:** `permission-letters`
- **Policy Name:** `permission_letters_select_authorized`
- **Allowed Operation:** `SELECT`
- **Target Roles:** `authenticated`
- **`USING` Expression:**

```sql
(SELECT auth.uid()) IS NOT NULL
AND bucket_id = 'permission-letters'
AND (
  EXISTS (
    SELECT 1
    FROM public.booking_attachments AS ba
    JOIN public.bookings AS b ON b.id = ba.booking_id
    WHERE ba.storage_path = storage.objects.name
      AND (
        b.user_id = (SELECT auth.uid())
        OR (
          b.approval_authority IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.profiles AS p
            WHERE p.id = (SELECT auth.uid())
              AND (
                (
                  p.role = 'Admin'
                  AND (
                    b.status = 'Pending Approval'
                    OR b.reviewed_by = (SELECT auth.uid())
                  )
                )
                OR (
                  p.role IN (
                    'Faculty Coordinator',
                    'HOD',
                    'Librarian',
                    'Principal / Registrar'
                  )
                  AND p.role = b.approval_authority
                )
              )
          )
        )
      )
  )
  OR (
    pg_catalog.array_length(storage.foldername(name), 1) = 1
    AND (storage.foldername(name))[1] = ((SELECT auth.uid())::text)
    AND owner_id = ((SELECT auth.uid())::text)
    AND NOT EXISTS (
      SELECT 1
      FROM public.booking_attachments AS ba
      WHERE ba.storage_path = storage.objects.name
    )
  )
)
```

---

## Policy 3 — Rollback Cleanup for Own Unlinked Objects Only (`DELETE`)

- **Bucket:** `permission-letters`
- **Policy Name:** `permission_letters_delete_own_unlinked`
- **Allowed Operation:** `DELETE`
- **Target Roles:** `authenticated`
- **`USING` Expression:**

```sql
(SELECT auth.uid()) IS NOT NULL
AND bucket_id = 'permission-letters'
AND pg_catalog.array_length(storage.foldername(name), 1) = 1
AND (storage.foldername(name))[1] = ((SELECT auth.uid())::text)
AND owner_id = ((SELECT auth.uid())::text)
AND NOT EXISTS (
  SELECT 1
  FROM public.booking_attachments AS ba
  WHERE ba.storage_path = storage.objects.name
)
```

*(Note: No `UPDATE` policy is defined on `storage.objects` for `permission-letters`, keeping uploaded files immutable.)*

---

## Post-Setup Verification Query (Read-Only in SQL Editor)

```sql
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname LIKE 'permission_letters_%'
ORDER BY policyname;
```
