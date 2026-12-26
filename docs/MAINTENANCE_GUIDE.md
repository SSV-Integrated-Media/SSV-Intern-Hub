# Maintenance Guide — SSV Intern Hub

## Routine Checks
- **Monthly:** Run Supabase Database Advisors (`security` and `performance`) and inspect `public.audit_logs` for unexpected role/account events.
- **Quarterly:** Review active `user_roles`, deactivate completed interns (`status = 'completed'` or `'inactive'`), archive finished projects.
- **Dependencies:** Update packages via `npm audit` and test `npm run build` before deploying.

## Schema Changes
- Always add new versioned migration files under `supabase/migrations/YYYYMMDDHHMMSS_description.sql`.
- Never alter historical migration files that have already been applied.
- Always enable RLS on new tables, revoke `anon` grants, index all FK columns, and test with `admin`, `developer`, and `tester` roles.

## Storage Hygiene
- Monitor bucket usage across all 9 private buckets (`bug-evidence` 50 MB/file, `test-evidence` & `task-submissions` 25 MB/file).
- Remove orphaned uploads only via admin-authenticated workflows or verified server scripts.

## Incident Response
- If an account is compromised, immediately set `profiles.status = 'suspended'` in `/interns`, rotate password / revoke sessions in Supabase Auth, and inspect `public.audit_logs` for recent activity.
