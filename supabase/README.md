# SSV Intern Hub — Supabase Database & Storage

## Migrations
1. `20261226000001_initial_schema.sql` — Enums, 16 normalized tables, FK/predicate indexes, `private` security helper schema, audit trigger, field-level guard triggers, and strict `anon` revocation.
2. `20261226000002_rls_and_storage.sql` — RLS policies across all 16 tables plus 5 private storage buckets (`intern-documents`, `task-submissions`, `task-resources`, `certificates`, `avatars`) with folder-isolated policies.
3. `20261226000003_seed_reference_data.sql` — Idempotent seed for standard departments.

## Bootstrapping the First Admin Account
Every new signup via Supabase Auth is automatically assigned the `intern` role by `private.handle_new_user()` (never from user-editable `raw_user_meta_data`).

To promote the initial administrator after they sign up (or are created in Auth > Users):
```sql
UPDATE public.user_roles
SET role = 'admin'
WHERE user_id = (
  SELECT id FROM auth.users WHERE email = 'admin@example.com'
);
```
Every role change is automatically logged to `public.audit_logs`.

## Security Notes
- Frontend uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`).
- Never place a `service_role` or `sb_secret_...` key in frontend code or `.env.local`.
- All 5 storage buckets are private (`public = false`). Use `createSignedUrl()` for temporary authenticated downloads.
