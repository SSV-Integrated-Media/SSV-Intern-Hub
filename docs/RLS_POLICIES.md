# Row-Level Security (RLS) & Guard Policies — SSV Intern Hub

## Core Principles
- RLS is **enabled on all 29 tables** in `public`.
- `anon` role privileges are revoked across all internal tables.
- All policies target `TO authenticated` (never deprecated `auth.role()`).
- All `auth.uid()` and helper calls are wrapped in `(SELECT ...)` for initplan caching.
- `UPDATE` policies always specify both `USING` and `WITH CHECK`.
- Sensitive `SECURITY DEFINER` helpers reside in the unexposed `private` schema with `SET search_path = ''`.
- `public.get_team_directory()` intentionally exposes only non-PII fields (`id`, `full_name`, `intern_code`, `role`, `status`, `department_id`) to authenticated users so peer dropdowns work while `public.profiles` (email, phone, education, bio) stays locked to `self | admin | mentor`.

## Key Access Rules
- **`user_roles`:** Users read own row only; only `admin` can insert/update/delete. Signup trigger ignores `raw_user_meta_data.role` and always inserts `'intern'`.
- **`projects` / `project_members` / `project_milestones`:** Visible to admins, manager, and active project members. Writable by admins only.
- **`tasks`:** Visible to admins, assigned user, reviewer, creator, or project members. Guard trigger `private.guard_task_write()` prevents self-approval and blocks non-staff from setting `approved`, `rework`, `cancelled`, `in_review`, or reassigning.
- **`bugs`:** Visible to admins, reporter, assignee, or project members. Guard trigger `private.guard_bug_write()` **blocks developers and assignees from closing or rejecting QA bugs**.
- **`test_cases` / `test_executions`:** Testers and admins author & execute within assigned projects.
- **`daily_logs` / `daily_log_entries`:** Interns manage drafts and submit once per date. Guard trigger locks `submitted` and `approved` reports until returned for revision.
- **`attendance_records`:** Admin/mentor mark manually; interns read own rows only.
- **`leave_requests`:** Interns create & cancel pending requests; admins approve/reject. Overlap trigger blocks conflicting approved dates and safely inserts `leave` rows without overwriting existing attendance.
- **`evaluations`:** Interns read only their own `is_published = true` rows. Admins manage & publish.
- **`notifications`:** Users read/update/delete only their own rows; inserts happen solely via trusted DB triggers.
- **`audit_logs` / `task_history` / `bug_history`:** Strictly read-only to clients (writes via DB triggers only).
- **`app_settings`:** Readable by authenticated users, writable by admins only.
