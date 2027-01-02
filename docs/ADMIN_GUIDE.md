# Admin Guide — SSV Intern Hub

## First-Time Setup
1. Sign up or create the primary management account.
2. Promote it once via SQL Editor (`UPDATE public.user_roles SET role = 'admin' WHERE user_id = (SELECT id FROM auth.users WHERE email = '...');`).

## Provisioning Team Accounts (`/interns`)
- Click **Add Intern / Member** to create Developer (3), Tester (2), or additional accounts securely via the `provision-user` Edge Function.
- Edit profiles, assign Intern IDs/departments/skills, change roles, activate/deactivate, or permanently delete accounts (via the `delete-user` Edge Function; members with created tasks, bugs, test cases, evaluations, or announcements should be deactivated instead to preserve history).

## Managing Delivery & QA
- **Projects (`/projects`):** Create projects, assign multiple developers & testers, manage milestones, monitor real task-derived progress.
- **Tasks (`/tasks`):** Create Dev/Testing/Other tasks, assign owners, review submitted deliverables, **Approve Task**, or **Return for Rework**.
- **Bug Tracker (`/bugs`):** Triage incoming bugs, assign developers, monitor `ready_for_retest`, or verify & close when needed.
- **Daily Reports (`/daily-reports`):** Review all intern reports, approve, or request revisions.

## HR, Analytics & System Administration
- **Attendance (`/attendance`):** Manually mark daily attendance (check-in/out auto-computes working hours).
- **Leave Requests (`/leave`):** Approve/reject pending requests; approved dates auto-sync to attendance without overwriting existing records.
- **Performance (`/performance`):** Score using Developer or Tester weighted templates (1–5 → /100). Publish evaluations when finalized.
- **Reports & Exports (`/reports`):** Export Project, Developer, Tester, Attendance, and Performance reports as **CSV** or **Print / Save PDF**.
- **Roles & Audit Log (`/admin/security`):** Manage roles and inspect immutable database-triggered audit events.
- **Settings (`/settings`):** Edit branding, schedule, holidays, task categories, bug configuration, evaluation templates, and notification prefs.
