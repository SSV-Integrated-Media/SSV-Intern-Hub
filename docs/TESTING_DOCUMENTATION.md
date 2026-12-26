# Testing Documentation — SSV Intern Hub

## Executed Verification Matrix

### 1. Build & Type Safety
- `npm run build` (`tsc && vite build`): **Passed** (0 errors, 743ms, 3025 modules transformed).

### 2. Phase 1 Live HTTPS E2E Test (via `@supabase/supabase-js` & `sb_publishable_` key)
- **20/20 Passed:** `anon` blocked (`42501`), invalid password rejected, intern sign-in + own-profile/role scoping + safe phone update + locked status block + role escalation block + private PDF upload/upsert + cross-folder upload block + certificate upload block, admin sign-in + all profiles/roles/audit_logs read + signed URL + delete. All QA records deleted afterward.

### 3. Complete 6-User, 25-Step Acceptance Suite (Admin, Dev 01–03, Tester 01–02)
Executed directly against live Postgres 17 with RLS active (`SET LOCAL ROLE authenticated`) and rolled back cleanly with zero leftover test data:
- Admin creates project (`SSV-PRJ-xxx`), assigns all 5 interns, creates dev & QA tasks (`SSV-TSK-xxx`).
- Developer 01 receives `task_assigned` notification.
- Developer 01 cannot read peer profile PII (`profiles` returns 1 row only).
- Developer 01 **blocked** from self-approving task (`42501`) and **blocked** from editing `app_settings`.
- Developer 01 submits task; Admin approves task; `project_progress_summary.progress_pct` updates accurately (`50.0%`).
- Tester 01 creates test case (`SSV-TC-xxx`), logs `failed` execution (auto-syncs `latest_status = 'failed'`), reports linked bug (`SSV-BUG-xxx`).
- Admin assigns bug to Developer 01.
- Developer 01 **blocked** from closing QA bug (`42501`), marks `ready_for_retest`.
- Tester 01 logs `passed` execution and closes bug.
- Developer 01 creates multi-entry daily report (`total_hours` auto-summed to `6.5`), submits final report.
- Duplicate daily report for same user/date **blocked** (`unique_violation`).
- Editing already-submitted daily report **blocked** (`42501`).
- Admin marks attendance (`working_hours` auto-calculated to `8.5`), approves leave request: existing `present` row preserved, day 2 synced as `leave`.
- Overlapping approved leave **blocked** (`23P01`).
- Draft evaluation hidden from Developer 01; visible after Admin publishes.
- `audit_logs` invisible to Developer 01; Admin verifies entries for project, task, bug, leave, and evaluation events.

### 4. Bug Found & Fixed During Testing
- **Issue:** `INSERT ... RETURNING` on `tasks` and `bugs` failed because `SELECT` RLS called a `STABLE SECURITY DEFINER` helper querying the same table before statement commit.
- **Fix:** Applied migration `20261226000006_fix_self_referencing_select_rls.sql` inlining both `SELECT` predicates. Re-ran complete 25-step suite → **100% Passed**.

### 5. Manual Visual QA Note
Automated Chrome browser click-through was unavailable because Chrome remote debugging (`DevToolsActivePort`) was not enabled on the host machine. Run `npm run dev` to visually click through every screen before production rollout.
