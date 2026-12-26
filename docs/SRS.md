# Software Requirements Specification (SRS) — SSV Intern Hub

## 1. Purpose
Centralized internal web application for Sai Shree Visionary Integrated Media (SSV) to manage software development and software testing interns across projects, tasks, QA, daily reporting, attendance, leave, evaluations, notifications, analytics, and auditability.

## 2. User Roles
- **Admin:** Full management, user provisioning, role assignment, project/task allocation, review approval, attendance/leave management, official evaluation publishing, reports/exports, audit logs, settings.
- **Developer:** View assigned projects & tasks, update progress, upload deliverables, submit tasks for review, fix assigned bugs, submit bugs for retesting (cannot approve own tasks or close QA bugs), submit daily reports, request leave, view own attendance & published evaluations.
- **Tester (QA):** View assigned projects, author & execute test cases, link failed cases to bugs, report bugs with evidence, retest fixes, close or reopen verified bugs, submit daily reports, request leave, view own attendance & published evaluations.
- **Mentor / Intern (Phase 1 compatibility):** Supported cleanly for cohort-based onboarding and reviews.

## 3. Core Functional Requirements
- All modules persist directly to Supabase PostgreSQL with zero hardcoded production metrics.
- Human-readable unique IDs generated automatically (`SSV-PRJ-001`, `SSV-TSK-001`, `SSV-BUG-001`, `SSV-TC-001`).
- Enforced server-side workflows via Postgres triggers & RLS:
  - Developers cannot self-approve tasks or close/reject QA bugs.
  - Duplicate final daily reports per user per date are rejected.
  - Overlapping approved leaves are rejected; approved leaves sync to attendance without overwriting existing records.
  - Attendance is manually marked by admin (never auto-marked by submissions).
  - Interns view only published evaluations.
- Private file uploads with signed URL downloads across 9 private buckets.
- Account provisioning executes solely inside the verified `provision-user` Edge Function.

## 4. Non-Functional Requirements
- Responsive desktop/tablet/mobile UI using the SSV Tailwind v4 design system.
- Strict TypeScript compilation and Vite production bundling.
- Zero `service_role` credentials exposed in frontend code.
- Immutable audit logs for administrative and security-critical actions.
