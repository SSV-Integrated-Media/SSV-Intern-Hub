# Database Schema — SSV Intern Hub

Engine: **Supabase PostgreSQL 17** (`public` exposed schema + unexposed `private` security schema).

## Migrations
1. `20261226000001_initial_schema.sql` — Phase 1 core tables, indexes, triggers, `private` helpers.
2. `20261226000002_rls_and_storage.sql` — Phase 1 RLS & 5 private storage buckets.
3. `20261226000003_seed_reference_data.sql` — Seeded departments.
4. `20261226000004_enum_extensions.sql` — Added `developer`/`tester` roles and Phase 2–5 enums.
5. `20261226000005_phase2_to_5_schema.sql` — Projects, milestones, bug tracking, test cases/executions, multi-entry daily reports, attendance/leave enhancements, weighted evaluations, realtime notifications, audit trail, app settings, and 4 additional private buckets.
6. `20261226000006_fix_self_referencing_select_rls.sql` — Inlined `tasks` and `bugs` SELECT RLS policies for safe `INSERT ... RETURNING`.

## Tables (29 total in `public`)
- **Identity & RBAC:** `departments`, `profiles`, `user_roles`, `cohorts`, `cohort_memberships`
- **Projects & Tasks:** `projects`, `project_members`, `project_milestones`, `tasks`, `task_assignments`, `task_submissions`, `task_comments`, `task_history`
- **QA & Bugs:** `bugs`, `bug_comments`, `bug_history`, `test_cases`, `test_executions`
- **Daily Reporting:** `daily_logs`, `daily_log_entries`
- **HR & Growth:** `attendance_records`, `leave_requests`, `evaluations`, `announcements`, `intern_documents`, `certificates`
- **System:** `notifications` (Realtime enabled), `audit_logs` (append-only), `app_settings`

## Views
- `public.project_progress_summary` (`security_invoker = true`) — Dynamic progress % from approved vs non-cancelled tasks per project.

## Sequences
`seq_project_code`, `seq_task_code`, `seq_bug_code`, `seq_test_case_code`, `seq_intern_code`.

## Private Storage Buckets (All `public = false`)
`intern-documents` (10 MB), `task-submissions` (25 MB), `task-resources` (25 MB), `certificates` (10 MB), `avatars` (5 MB), `bug-evidence` (50 MB), `test-evidence` (25 MB), `leave-documents` (10 MB), `company-assets` (5 MB).
