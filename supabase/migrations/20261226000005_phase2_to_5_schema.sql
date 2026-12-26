-- =============================================================================
-- SSV Intern Hub — Migration 0005: Complete Phase 2–5 Schema, Business Rules,
-- Triggers, Audit Logs, Notifications, Settings, RLS & Storage
-- =============================================================================

-- 1. Code sequences (race-free human-readable IDs)
CREATE SEQUENCE IF NOT EXISTS public.seq_project_code START 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_task_code START 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_bug_code START 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_test_case_code START 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_intern_code START 1;

-- 2. Extend existing Phase 1 tables (non-destructive)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS internship_end_date date;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS previous_values jsonb,
  ADD COLUMN IF NOT EXISTS new_values jsonb;

ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS working_hours numeric(5,2) CHECK (working_hours IS NULL OR (working_hours >= 0 AND working_hours <= 24));

ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS leave_type text NOT NULL DEFAULT 'casual',
  ADD COLUMN IF NOT EXISTS attachment_path text,
  ADD COLUMN IF NOT EXISTS requested_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.evaluations
  ADD COLUMN IF NOT EXISTS review_type public.evaluation_type NOT NULL DEFAULT 'weekly',
  ADD COLUMN IF NOT EXISTS role_at_review public.app_role,
  ADD COLUMN IF NOT EXISTS criteria_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS recommendations text,
  ADD COLUMN IF NOT EXISTS review_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS published_at timestamptz;

ALTER TABLE public.daily_logs
  ADD COLUMN IF NOT EXISTS status public.daily_report_status NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS tomorrow_plan text,
  ADD COLUMN IF NOT EXISTS remarks text,
  ADD COLUMN IF NOT EXISTS total_hours numeric(5,2) NOT NULL DEFAULT 0 CHECK (total_hours >= 0 AND total_hours <= 24),
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS admin_feedback text;

-- 3. Phase 2: Projects, Members & Milestones
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code text NOT NULL UNIQUE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  description text,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  target_date date,
  manager_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  priority public.bug_severity NOT NULL DEFAULT 'medium',
  status public.project_status NOT NULL DEFAULT 'planned',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_valid_dates CHECK (target_date IS NULL OR target_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_role public.project_member_role NOT NULL DEFAULT 'developer',
  is_active boolean NOT NULL DEFAULT true,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_members_unique UNIQUE (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.project_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  description text,
  due_date date,
  status public.milestone_status NOT NULL DEFAULT 'planned',
  completed_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Link tasks & daily_logs to projects
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS task_code text UNIQUE,
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Frontend Development',
  ADD COLUMN IF NOT EXISTS work_status public.work_task_status NOT NULL DEFAULT 'todo',
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS progress_pct integer NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS estimated_hours numeric(6,2) CHECK (estimated_hours IS NULL OR estimated_hours >= 0),
  ADD COLUMN IF NOT EXISTS actual_hours numeric(6,2) CHECK (actual_hours IS NULL OR actual_hours >= 0),
  ADD COLUMN IF NOT EXISTS deliverable_url text,
  ADD COLUMN IF NOT EXISTS deliverable_path text,
  ADD COLUMN IF NOT EXISTS review_feedback text,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE public.daily_logs
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL;

-- Backfill task_code if any existing tasks lacked one
UPDATE public.tasks
SET task_code = 'SSV-TSK-' || lpad(nextval('public.seq_task_code')::text, 3, '0')
WHERE task_code IS NULL;

CREATE TABLE IF NOT EXISTS public.task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.task_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  field_name text NOT NULL,
  old_value text,
  new_value text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Phase 3: Bugs, Test Cases, Test Executions & Daily Report Entries
CREATE TABLE IF NOT EXISTS public.bugs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bug_code text NOT NULL UNIQUE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  module text NOT NULL DEFAULT 'General',
  title text NOT NULL CHECK (char_length(trim(title)) >= 3),
  description text NOT NULL,
  steps_to_reproduce text NOT NULL,
  expected_result text NOT NULL,
  actual_result text NOT NULL,
  severity public.bug_severity NOT NULL DEFAULT 'medium',
  priority public.bug_severity NOT NULL DEFAULT 'medium',
  status public.bug_status NOT NULL DEFAULT 'open',
  reported_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  browser text,
  device text,
  operating_system text,
  screenshot_path text,
  recording_path text,
  resolution_note text,
  reported_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  closed_at timestamptz,
  closed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bug_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bug_id uuid NOT NULL REFERENCES public.bugs(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bug_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bug_id uuid NOT NULL REFERENCES public.bugs(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  old_status text,
  new_status text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.test_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tc_code text NOT NULL UNIQUE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  module text NOT NULL DEFAULT 'General',
  scenario text NOT NULL CHECK (char_length(trim(scenario)) >= 3),
  description text,
  preconditions text,
  test_steps text NOT NULL,
  expected_result text NOT NULL,
  priority public.bug_severity NOT NULL DEFAULT 'medium',
  latest_status public.test_exec_status NOT NULL DEFAULT 'not_run',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_tester_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.test_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_case_id uuid NOT NULL REFERENCES public.test_cases(id) ON DELETE CASCADE,
  tester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  executed_at timestamptz NOT NULL DEFAULT now(),
  actual_result text NOT NULL,
  status public.test_exec_status NOT NULL,
  comments text,
  evidence_path text,
  linked_bug_id uuid REFERENCES public.bugs(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.daily_log_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_log_id uuid NOT NULL REFERENCES public.daily_logs(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  description text NOT NULL CHECK (char_length(trim(description)) >= 1),
  hours_spent numeric(4,2) NOT NULL DEFAULT 0 CHECK (hours_spent >= 0 AND hours_spent <= 24),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Phase 4: Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  entity_type text,
  entity_id uuid,
  link_path text,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Phase 5: Application Settings
CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Indexes on all new FKs and predicate columns
CREATE INDEX IF NOT EXISTS idx_projects_manager_id ON public.projects(manager_id);
CREATE INDEX IF NOT EXISTS idx_projects_created_by ON public.projects(created_by);
CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);

CREATE INDEX IF NOT EXISTS idx_project_members_project_id ON public.project_members(project_id);
CREATE INDEX IF NOT EXISTS idx_project_members_user_id ON public.project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_project_members_assigned_by ON public.project_members(assigned_by);

CREATE INDEX IF NOT EXISTS idx_project_milestones_project_id ON public.project_milestones(project_id);
CREATE INDEX IF NOT EXISTS idx_project_milestones_created_by ON public.project_milestones(created_by);

CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON public.tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_reviewer_id ON public.tasks(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_tasks_work_status ON public.tasks(work_status);

CREATE INDEX IF NOT EXISTS idx_task_comments_task_id ON public.task_comments(task_id);
CREATE INDEX IF NOT EXISTS idx_task_comments_author_id ON public.task_comments(author_id);

CREATE INDEX IF NOT EXISTS idx_task_history_task_id ON public.task_history(task_id);
CREATE INDEX IF NOT EXISTS idx_task_history_actor_id ON public.task_history(actor_id);

CREATE INDEX IF NOT EXISTS idx_bugs_project_id ON public.bugs(project_id);
CREATE INDEX IF NOT EXISTS idx_bugs_task_id ON public.bugs(task_id);
CREATE INDEX IF NOT EXISTS idx_bugs_reported_by ON public.bugs(reported_by);
CREATE INDEX IF NOT EXISTS idx_bugs_assigned_to ON public.bugs(assigned_to);
CREATE INDEX IF NOT EXISTS idx_bugs_closed_by ON public.bugs(closed_by);
CREATE INDEX IF NOT EXISTS idx_bugs_status_severity ON public.bugs(status, severity);

CREATE INDEX IF NOT EXISTS idx_bug_comments_bug_id ON public.bug_comments(bug_id);
CREATE INDEX IF NOT EXISTS idx_bug_comments_author_id ON public.bug_comments(author_id);

CREATE INDEX IF NOT EXISTS idx_bug_history_bug_id ON public.bug_history(bug_id);
CREATE INDEX IF NOT EXISTS idx_bug_history_actor_id ON public.bug_history(actor_id);

CREATE INDEX IF NOT EXISTS idx_test_cases_project_id ON public.test_cases(project_id);
CREATE INDEX IF NOT EXISTS idx_test_cases_created_by ON public.test_cases(created_by);
CREATE INDEX IF NOT EXISTS idx_test_cases_assigned_tester ON public.test_cases(assigned_tester_id);
CREATE INDEX IF NOT EXISTS idx_test_cases_status ON public.test_cases(latest_status);

CREATE INDEX IF NOT EXISTS idx_test_executions_test_case_id ON public.test_executions(test_case_id);
CREATE INDEX IF NOT EXISTS idx_test_executions_tester_id ON public.test_executions(tester_id);
CREATE INDEX IF NOT EXISTS idx_test_executions_linked_bug_id ON public.test_executions(linked_bug_id);

CREATE INDEX IF NOT EXISTS idx_daily_logs_project_id ON public.daily_logs(project_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_status ON public.daily_logs(status);

CREATE INDEX IF NOT EXISTS idx_daily_log_entries_daily_log_id ON public.daily_log_entries(daily_log_id);
CREATE INDEX IF NOT EXISTS idx_daily_log_entries_project_id ON public.daily_log_entries(project_id);
CREATE INDEX IF NOT EXISTS idx_daily_log_entries_task_id ON public.daily_log_entries(task_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_settings_updated_by ON public.app_settings(updated_by);

-- 8. Private security helpers
CREATE OR REPLACE FUNCTION private.is_developer()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = (SELECT auth.uid()) AND ur.role = 'developer'::public.app_role
  );
$$;

CREATE OR REPLACE FUNCTION private.is_tester()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = (SELECT auth.uid()) AND ur.role = 'tester'::public.app_role
  );
$$;

CREATE OR REPLACE FUNCTION private.is_project_member(target_project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT target_project_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.project_members pm
    WHERE pm.project_id = target_project_id
      AND pm.user_id = (SELECT auth.uid())
      AND pm.is_active = true
  );
$$;

-- Override private.can_access_task to understand projects & assigned_to
CREATE OR REPLACE FUNCTION private.can_access_task(target_task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks t
    WHERE t.id = target_task_id
      AND (
        private.is_admin()
        OR private.is_mentor_of_cohort(t.cohort_id)
        OR t.created_by = (SELECT auth.uid())
        OR t.assigned_to = (SELECT auth.uid())
        OR t.reviewer_id = (SELECT auth.uid())
        OR (t.project_id IS NOT NULL AND private.is_project_member(t.project_id))
        OR (
          t.status = 'published'::public.task_status
          AND (
            private.is_member_of_cohort(t.cohort_id)
            OR EXISTS (
              SELECT 1 FROM public.task_assignments ta
              WHERE ta.task_id = t.id AND ta.intern_id = (SELECT auth.uid())
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.can_access_bug(target_bug_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.bugs b
    WHERE b.id = target_bug_id
      AND (
        private.is_admin()
        OR b.reported_by = (SELECT auth.uid())
        OR b.assigned_to = (SELECT auth.uid())
        OR private.is_project_member(b.project_id)
      )
  );
$$;

-- Non-PII team directory RPC (never exposes email, phone, education, bio)
CREATE OR REPLACE FUNCTION public.get_team_directory()
RETURNS TABLE (
  id uuid,
  full_name text,
  intern_code text,
  role public.app_role,
  status public.profile_status,
  department_id uuid
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id, p.full_name, p.intern_code, ur.role, p.status, p.department_id
  FROM public.profiles p
  LEFT JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE (SELECT auth.uid()) IS NOT NULL
  ORDER BY p.full_name;
$$;

REVOKE ALL ON FUNCTION public.get_team_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_team_directory() TO authenticated;

-- Helper for notifications (internal only)
CREATE OR REPLACE FUNCTION private.notify_user(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_message text,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL,
  p_link_path text DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, type, title, message, entity_type, entity_id, link_path)
  VALUES (p_user_id, p_type, p_title, p_message, p_entity_type, p_entity_id, p_link_path);
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_admins(
  p_type text,
  p_title text,
  p_message text,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL,
  p_link_path text DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_admin uuid;
BEGIN
  FOR v_admin IN
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'::public.app_role
  LOOP
    IF v_admin IS DISTINCT FROM (SELECT auth.uid()) THEN
      PERFORM private.notify_user(v_admin, p_type, p_title, p_message, p_entity_type, p_entity_id, p_link_path);
    END IF;
  END LOOP;
END;
$$;

-- Helper for audit trail (internal only)
CREATE OR REPLACE FUNCTION private.write_audit(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_prev jsonb DEFAULT NULL,
  p_new jsonb DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata, previous_values, new_values)
  VALUES (
    (SELECT auth.uid()),
    p_action,
    p_entity_type,
    p_entity_id,
    coalesce(p_new, '{}'::jsonb),
    p_prev,
    p_new
  );
END;
$$;

REVOKE ALL ON FUNCTION private.is_developer() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_tester() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_project_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_access_bug(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.notify_user(uuid, text, text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_admins(text, text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.write_audit(text, text, uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.is_developer() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_tester() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_project_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_bug(uuid) TO authenticated;

-- 9. Auto-code triggers
CREATE OR REPLACE FUNCTION private.set_project_code() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.project_code IS NULL OR trim(NEW.project_code) = '' THEN
    NEW.project_code := 'SSV-PRJ-' || lpad(nextval('public.seq_project_code')::text, 3, '0');
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION private.set_task_code() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.task_code IS NULL OR trim(NEW.task_code) = '' THEN
    NEW.task_code := 'SSV-TSK-' || lpad(nextval('public.seq_task_code')::text, 3, '0');
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION private.set_bug_code() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.bug_code IS NULL OR trim(NEW.bug_code) = '' THEN
    NEW.bug_code := 'SSV-BUG-' || lpad(nextval('public.seq_bug_code')::text, 3, '0');
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION private.set_tc_code() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.tc_code IS NULL OR trim(NEW.tc_code) = '' THEN
    NEW.tc_code := 'SSV-TC-' || lpad(nextval('public.seq_test_case_code')::text, 3, '0');
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_projects_code ON public.projects;
CREATE TRIGGER trg_projects_code BEFORE INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION private.set_project_code();

DROP TRIGGER IF EXISTS trg_tasks_code ON public.tasks;
CREATE TRIGGER trg_tasks_code BEFORE INSERT ON public.tasks FOR EACH ROW EXECUTE FUNCTION private.set_task_code();

DROP TRIGGER IF EXISTS trg_bugs_code ON public.bugs;
CREATE TRIGGER trg_bugs_code BEFORE INSERT ON public.bugs FOR EACH ROW EXECUTE FUNCTION private.set_bug_code();

DROP TRIGGER IF EXISTS trg_test_cases_code ON public.test_cases;
CREATE TRIGGER trg_test_cases_code BEFORE INSERT ON public.test_cases FOR EACH ROW EXECUTE FUNCTION private.set_tc_code();

-- 10. Business Rule Guards

-- 10.1 Task write guard: interns/devs/testers cannot approve/rework/cancel or reassign
CREATE OR REPLACE FUNCTION private.guard_task_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_admin() THEN
    IF TG_OP = 'UPDATE' AND NEW.work_status = 'approved'::public.work_task_status AND OLD.work_status IS DISTINCT FROM NEW.work_status THEN
      NEW.completed_at := coalesce(NEW.completed_at, now());
      NEW.reviewed_at := coalesce(NEW.reviewed_at, now());
      NEW.progress_pct := 100;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Prevent self-approval even if user is reviewer
    IF NEW.work_status = 'approved'::public.work_task_status AND OLD.assigned_to = (SELECT auth.uid()) THEN
      RAISE EXCEPTION 'You cannot approve your own task submission.' USING ERRCODE = '42501';
    END IF;

    IF NOT private.is_staff() THEN
      IF NEW.project_id IS DISTINCT FROM OLD.project_id
        OR NEW.title IS DISTINCT FROM OLD.title
        OR NEW.description IS DISTINCT FROM OLD.description
        OR NEW.category IS DISTINCT FROM OLD.category
        OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
        OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
        OR NEW.review_feedback IS DISTINCT FROM OLD.review_feedback
        OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
        OR (NEW.work_status IN ('approved'::public.work_task_status, 'rework'::public.work_task_status, 'cancelled'::public.work_task_status, 'in_review'::public.work_task_status)
            AND NEW.work_status IS DISTINCT FROM OLD.work_status) THEN
        RAISE EXCEPTION 'Only administrators or authorized reviewers can modify assignment, approval, or review fields.' USING ERRCODE = '42501';
      END IF;
    END IF;

    IF NEW.work_status = 'submitted'::public.work_task_status AND OLD.work_status IS DISTINCT FROM NEW.work_status THEN
      NEW.submitted_at := now();
      NEW.progress_pct := 100;
    END IF;
  END IF;

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_tasks_guard ON public.tasks;
CREATE TRIGGER trg_tasks_guard BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION private.guard_task_write();

-- 10.2 Bug write guard: developers CANNOT close or reject QA bugs!
CREATE OR REPLACE FUNCTION private.guard_bug_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_admin() THEN
    IF TG_OP = 'UPDATE' AND NEW.status = 'closed'::public.bug_status AND OLD.status IS DISTINCT FROM NEW.status THEN
      NEW.closed_at := coalesce(NEW.closed_at, now());
      NEW.closed_by := coalesce(NEW.closed_by, (SELECT auth.uid()));
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IN ('closed'::public.bug_status, 'rejected'::public.bug_status)
      AND OLD.status IS DISTINCT FROM NEW.status THEN
      IF private.is_developer() OR OLD.assigned_to = (SELECT auth.uid()) THEN
        RAISE EXCEPTION 'Developers cannot close or reject QA bugs. Submit the fix as Ready for Retest instead.' USING ERRCODE = '42501';
      END IF;
      IF NOT private.is_tester() THEN
        RAISE EXCEPTION 'Only testers or administrators can close or reject bugs.' USING ERRCODE = '42501';
      END IF;
      NEW.closed_at := now();
      NEW.closed_by := (SELECT auth.uid());
    END IF;

    IF NEW.status = 'ready_for_retest'::public.bug_status AND OLD.status IS DISTINCT FROM NEW.status THEN
      NEW.resolved_at := now();
    END IF;
  END IF;

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_bugs_guard ON public.bugs;
CREATE TRIGGER trg_bugs_guard BEFORE UPDATE ON public.bugs FOR EACH ROW EXECUTE FUNCTION private.guard_bug_write();

-- 10.3 Daily report write guard: lock approved/submitted reports from intern mutation
CREATE OR REPLACE FUNCTION private.guard_daily_log_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft'::public.daily_report_status, 'submitted'::public.daily_report_status)
      OR NEW.admin_feedback IS NOT NULL OR NEW.mentor_comment IS NOT NULL OR NEW.reviewed_by IS NOT NULL THEN
      RAISE EXCEPTION 'Interns cannot approve or review daily reports.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status = 'submitted'::public.daily_report_status THEN
      NEW.submitted_at := coalesce(NEW.submitted_at, now());
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'approved'::public.daily_report_status THEN
      RAISE EXCEPTION 'Approved daily reports cannot be edited.' USING ERRCODE = '42501';
    END IF;
    IF OLD.status = 'submitted'::public.daily_report_status AND NEW.status = 'submitted'::public.daily_report_status THEN
      RAISE EXCEPTION 'Submitted daily reports cannot be overwritten until returned for revision.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IN ('approved'::public.daily_report_status, 'revision_required'::public.daily_report_status)
      OR NEW.admin_feedback IS DISTINCT FROM OLD.admin_feedback
      OR NEW.mentor_comment IS DISTINCT FROM OLD.mentor_comment
      OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
      RAISE EXCEPTION 'Only administrators can review or approve daily reports.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status = 'submitted'::public.daily_report_status THEN
      NEW.submitted_at := now();
    END IF;
  END IF;

  RETURN NEW;
END; $$;

-- 10.4 Sync daily_log.total_hours from entries
CREATE OR REPLACE FUNCTION private.sync_daily_log_hours() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_log_id uuid := COALESCE(NEW.daily_log_id, OLD.daily_log_id);
  v_sum numeric(5,2);
BEGIN
  SELECT least(coalesce(sum(hours_spent), 0), 24) INTO v_sum
  FROM public.daily_log_entries WHERE daily_log_id = v_log_id;
  UPDATE public.daily_logs SET total_hours = v_sum WHERE id = v_log_id;
  RETURN COALESCE(NEW, OLD);
END; $$;

DROP TRIGGER IF EXISTS trg_daily_log_entries_sum ON public.daily_log_entries;
CREATE TRIGGER trg_daily_log_entries_sum
  AFTER INSERT OR UPDATE OR DELETE ON public.daily_log_entries
  FOR EACH ROW EXECUTE FUNCTION private.sync_daily_log_hours();

-- 10.5 Test execution auto-updates test_cases.latest_status
CREATE OR REPLACE FUNCTION private.sync_test_case_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.test_cases SET latest_status = NEW.status, updated_at = now()
  WHERE id = NEW.test_case_id;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_test_exec_sync ON public.test_executions;
CREATE TRIGGER trg_test_exec_sync
  AFTER INSERT ON public.test_executions
  FOR EACH ROW EXECUTE FUNCTION private.sync_test_case_status();

-- 10.6 Attendance working_hours auto-calc
CREATE OR REPLACE FUNCTION private.calc_attendance_hours() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.check_in_at IS NOT NULL AND NEW.check_out_at IS NOT NULL THEN
    NEW.working_hours := least(round((extract(epoch FROM (NEW.check_out_at - NEW.check_in_at)) / 3600.0)::numeric, 2), 24);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_attendance_hours ON public.attendance_records;
CREATE TRIGGER trg_attendance_hours
  BEFORE INSERT OR UPDATE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION private.calc_attendance_hours();

-- 10.7 Leave overlap check + safe sync to attendance_records (never overwrites present/half_day/absent!)
CREATE OR REPLACE FUNCTION private.check_and_sync_leave() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  d date;
BEGIN
  IF NEW.status = 'approved'::public.leave_status THEN
    IF EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.intern_id = NEW.intern_id
        AND lr.id <> NEW.id
        AND lr.status = 'approved'::public.leave_status
        AND daterange(lr.start_date, lr.end_date, '[]') && daterange(NEW.start_date, NEW.end_date, '[]')
    ) THEN
      RAISE EXCEPTION 'Overlapping approved leave already exists for this intern.' USING ERRCODE = '23P01';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status = 'approved'::public.leave_status AND OLD.status IS DISTINCT FROM 'approved'::public.leave_status THEN
    d := NEW.start_date;
    WHILE d <= NEW.end_date LOOP
      INSERT INTO public.attendance_records (intern_id, attendance_date, status, notes, marked_by)
      VALUES (NEW.intern_id, d, 'leave'::public.attendance_status, 'Approved leave (' || NEW.leave_type || ')', coalesce(NEW.reviewed_by, (SELECT auth.uid())))
      ON CONFLICT (intern_id, attendance_date) DO NOTHING;
      d := d + 1;
    END LOOP;
  END IF;

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_leave_sync ON public.leave_requests;
CREATE TRIGGER trg_leave_sync
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION private.check_and_sync_leave();

-- 10.8 Task & Bug history + Audit + Notifications triggers
CREATE OR REPLACE FUNCTION private.track_task_events() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.task_history (task_id, actor_id, field_name, new_value, note)
    VALUES (NEW.id, (SELECT auth.uid()), 'created', NEW.work_status::text, 'Task created: ' || NEW.title);
    PERFORM private.write_audit('task.created', 'tasks', NEW.id, NULL, jsonb_build_object('task_code', NEW.task_code, 'title', NEW.title, 'assigned_to', NEW.assigned_to));
    IF NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM (SELECT auth.uid()) THEN
      PERFORM private.notify_user(NEW.assigned_to, 'task_assigned', 'New Task Assigned', NEW.task_code || ': ' || NEW.title, 'tasks', NEW.id, '/tasks/' || NEW.id);
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.work_status IS DISTINCT FROM NEW.work_status THEN
    INSERT INTO public.task_history (task_id, actor_id, field_name, old_value, new_value, note)
    VALUES (NEW.id, (SELECT auth.uid()), 'work_status', OLD.work_status::text, NEW.work_status::text, NEW.review_feedback);

    IF NEW.work_status = 'submitted'::public.work_task_status THEN
      PERFORM private.notify_admins('task_submitted', 'Task Submitted for Review', NEW.task_code || ': ' || NEW.title, 'tasks', NEW.id, '/tasks/' || NEW.id);
    ELSIF NEW.work_status = 'approved'::public.work_task_status THEN
      PERFORM private.write_audit('task.approved', 'tasks', NEW.id, jsonb_build_object('work_status', OLD.work_status), jsonb_build_object('work_status', NEW.work_status, 'task_code', NEW.task_code));
      PERFORM private.notify_user(NEW.assigned_to, 'task_approved', 'Task Approved', NEW.task_code || ': ' || NEW.title || ' was approved.', 'tasks', NEW.id, '/tasks/' || NEW.id);
    ELSIF NEW.work_status = 'rework'::public.work_task_status THEN
      PERFORM private.notify_user(NEW.assigned_to, 'task_rework', 'Task Returned for Rework', NEW.task_code || ': ' || coalesce(NEW.review_feedback, NEW.title), 'tasks', NEW.id, '/tasks/' || NEW.id);
    END IF;
  END IF;

  IF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to AND NEW.assigned_to IS NOT NULL THEN
    INSERT INTO public.task_history (task_id, actor_id, field_name, old_value, new_value)
    VALUES (NEW.id, (SELECT auth.uid()), 'assigned_to', OLD.assigned_to::text, NEW.assigned_to::text);
    PERFORM private.write_audit('task.assigned', 'tasks', NEW.id, jsonb_build_object('assigned_to', OLD.assigned_to), jsonb_build_object('assigned_to', NEW.assigned_to, 'task_code', NEW.task_code));
    IF NEW.assigned_to IS DISTINCT FROM (SELECT auth.uid()) THEN
      PERFORM private.notify_user(NEW.assigned_to, 'task_assigned', 'Task Assigned to You', NEW.task_code || ': ' || NEW.title, 'tasks', NEW.id, '/tasks/' || NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_tasks_events ON public.tasks;
CREATE TRIGGER trg_tasks_events AFTER INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION private.track_task_events();

CREATE OR REPLACE FUNCTION private.track_bug_events() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.bug_history (bug_id, actor_id, new_status, note)
    VALUES (NEW.id, (SELECT auth.uid()), NEW.status::text, 'Bug reported: ' || NEW.title);
    PERFORM private.write_audit('bug.created', 'bugs', NEW.id, NULL, jsonb_build_object('bug_code', NEW.bug_code, 'severity', NEW.severity, 'title', NEW.title));
    PERFORM private.notify_admins('bug_created', 'New Bug Reported', NEW.bug_code || ' (' || NEW.severity || '): ' || NEW.title, 'bugs', NEW.id, '/bugs/' || NEW.id);
    IF NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM (SELECT auth.uid()) THEN
      PERFORM private.notify_user(NEW.assigned_to, 'bug_assigned', 'Bug Assigned to You', NEW.bug_code || ': ' || NEW.title, 'bugs', NEW.id, '/bugs/' || NEW.id);
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.bug_history (bug_id, actor_id, old_status, new_status, note)
    VALUES (NEW.id, (SELECT auth.uid()), OLD.status::text, NEW.status::text, NEW.resolution_note);

    IF NEW.status = 'ready_for_retest'::public.bug_status THEN
      PERFORM private.notify_user(NEW.reported_by, 'bug_ready_for_retest', 'Bug Ready for Retest', NEW.bug_code || ': ' || NEW.title, 'bugs', NEW.id, '/bugs/' || NEW.id);
      PERFORM private.notify_admins('bug_ready_for_retest', 'Bug Ready for Retest', NEW.bug_code || ': ' || NEW.title, 'bugs', NEW.id, '/bugs/' || NEW.id);
    ELSIF NEW.status = 'reopened'::public.bug_status THEN
      PERFORM private.notify_user(NEW.assigned_to, 'bug_reopened', 'Bug Reopened', NEW.bug_code || ': ' || NEW.title, 'bugs', NEW.id, '/bugs/' || NEW.id);
    ELSIF NEW.status = 'closed'::public.bug_status THEN
      PERFORM private.write_audit('bug.closed', 'bugs', NEW.id, jsonb_build_object('status', OLD.status), jsonb_build_object('status', NEW.status, 'bug_code', NEW.bug_code));
      PERFORM private.notify_user(NEW.assigned_to, 'bug_closed', 'Bug Verified & Closed', NEW.bug_code || ': ' || NEW.title, 'bugs', NEW.id, '/bugs/' || NEW.id);
    END IF;
  END IF;

  IF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to AND NEW.assigned_to IS NOT NULL THEN
    PERFORM private.write_audit('bug.assigned', 'bugs', NEW.id, jsonb_build_object('assigned_to', OLD.assigned_to), jsonb_build_object('assigned_to', NEW.assigned_to, 'bug_code', NEW.bug_code));
    IF NEW.assigned_to IS DISTINCT FROM (SELECT auth.uid()) THEN
      PERFORM private.notify_user(NEW.assigned_to, 'bug_assigned', 'Bug Assigned to You', NEW.bug_code || ': ' || NEW.title, 'bugs', NEW.id, '/bugs/' || NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_bugs_events ON public.bugs;
CREATE TRIGGER trg_bugs_events AFTER INSERT OR UPDATE ON public.bugs FOR EACH ROW EXECUTE FUNCTION private.track_bug_events();

-- Audit + notifications for projects, daily_logs, leave_requests, evaluations, attendance, profiles
CREATE OR REPLACE FUNCTION private.track_project_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.write_audit('project.created', 'projects', NEW.id, NULL, jsonb_build_object('project_code', NEW.project_code, 'name', NEW.name, 'status', NEW.status));
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM private.write_audit('project.updated', 'projects', NEW.id, jsonb_build_object('name', OLD.name, 'status', OLD.status), jsonb_build_object('name', NEW.name, 'status', NEW.status));
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_projects_audit ON public.projects;
CREATE TRIGGER trg_projects_audit AFTER INSERT OR UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION private.track_project_audit();

CREATE OR REPLACE FUNCTION private.track_project_member_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.write_audit('project.member_added', 'project_members', NEW.project_id, NULL, jsonb_build_object('user_id', NEW.user_id, 'project_role', NEW.project_role));
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM private.write_audit('project.member_removed', 'project_members', OLD.project_id, jsonb_build_object('user_id', OLD.user_id), NULL);
  END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;

DROP TRIGGER IF EXISTS trg_project_members_audit ON public.project_members;
CREATE TRIGGER trg_project_members_audit AFTER INSERT OR DELETE ON public.project_members FOR EACH ROW EXECUTE FUNCTION private.track_project_member_audit();

CREATE OR REPLACE FUNCTION private.track_daily_log_events() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'submitted'::public.daily_report_status AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM private.notify_admins('daily_report_submitted', 'Daily Report Submitted', 'Report for ' || NEW.log_date::text, 'daily_logs', NEW.id, '/reports/daily');
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'approved'::public.daily_report_status AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM private.notify_user(NEW.intern_id, 'daily_report_approved', 'Daily Report Approved', 'Your report for ' || NEW.log_date::text || ' was approved.', 'daily_logs', NEW.id, '/reports/daily');
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'revision_required'::public.daily_report_status AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM private.notify_user(NEW.intern_id, 'daily_report_revision', 'Daily Report Needs Revision', coalesce(NEW.admin_feedback, 'Please update report for ' || NEW.log_date::text), 'daily_logs', NEW.id, '/reports/daily');
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_daily_logs_events ON public.daily_logs;
CREATE TRIGGER trg_daily_logs_events AFTER INSERT OR UPDATE ON public.daily_logs FOR EACH ROW EXECUTE FUNCTION private.track_daily_log_events();

CREATE OR REPLACE FUNCTION private.track_leave_events() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.notify_admins('leave_submitted', 'Leave Request Submitted', NEW.start_date::text || ' to ' || NEW.end_date::text, 'leave_requests', NEW.id, '/leave');
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('approved'::public.leave_status, 'rejected'::public.leave_status) THEN
    PERFORM private.write_audit('leave.' || NEW.status::text, 'leave_requests', NEW.id, jsonb_build_object('status', OLD.status), jsonb_build_object('status', NEW.status, 'note', NEW.review_note));
    PERFORM private.notify_user(NEW.intern_id, 'leave_' || NEW.status::text, 'Leave Request ' || initcap(NEW.status::text), NEW.start_date::text || ' to ' || NEW.end_date::text, 'leave_requests', NEW.id, '/leave');
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_leave_events ON public.leave_requests;
CREATE TRIGGER trg_leave_events AFTER INSERT OR UPDATE ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION private.track_leave_events();

CREATE OR REPLACE FUNCTION private.track_eval_events() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.write_audit('evaluation.created', 'evaluations', NEW.id, NULL, jsonb_build_object('intern_id', NEW.intern_id, 'period', NEW.period_label, 'overall_score', NEW.overall_score));
  END IF;
  IF NEW.is_published = true AND (TG_OP = 'INSERT' OR OLD.is_published IS DISTINCT FROM true) THEN
    PERFORM private.write_audit('evaluation.published', 'evaluations', NEW.id, NULL, jsonb_build_object('intern_id', NEW.intern_id, 'period', NEW.period_label, 'overall_score', NEW.overall_score));
    PERFORM private.notify_user(NEW.intern_id, 'evaluation_published', 'Performance Evaluation Published', NEW.period_label || ' evaluation is now available.', 'evaluations', NEW.id, '/performance');
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_evaluations_events ON public.evaluations;
CREATE TRIGGER trg_evaluations_events AFTER INSERT OR UPDATE ON public.evaluations FOR EACH ROW EXECUTE FUNCTION private.track_eval_events();

CREATE OR REPLACE FUNCTION private.track_attendance_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.check_in_at IS DISTINCT FROM NEW.check_in_at OR OLD.check_out_at IS DISTINCT FROM NEW.check_out_at) THEN
    PERFORM private.write_audit('attendance.updated', 'attendance_records', NEW.id, jsonb_build_object('status', OLD.status, 'date', OLD.attendance_date), jsonb_build_object('status', NEW.status, 'date', NEW.attendance_date));
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_attendance_audit ON public.attendance_records;
CREATE TRIGGER trg_attendance_audit AFTER UPDATE ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION private.track_attendance_audit();

CREATE OR REPLACE FUNCTION private.track_profile_status_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM private.write_audit(
      CASE WHEN NEW.status = 'suspended'::public.profile_status OR NEW.status = 'inactive'::public.profile_status THEN 'account.deactivated' ELSE 'account.activated' END,
      'profiles', NEW.id,
      jsonb_build_object('status', OLD.status),
      jsonb_build_object('status', NEW.status)
    );
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_profiles_status_audit ON public.profiles;
CREATE TRIGGER trg_profiles_status_audit AFTER UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.track_profile_status_audit();

-- Updated_at triggers for new tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['projects', 'project_milestones', 'task_comments', 'bugs', 'test_cases', 'app_settings']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.handle_updated_at();', t, t);
  END LOOP;
END $$;

-- 11. Safe Views (security_invoker = true so RLS ALWAYS applies!)
CREATE OR REPLACE VIEW public.project_progress_summary
WITH (security_invoker = true) AS
SELECT
  p.id AS project_id,
  p.project_code,
  p.name,
  p.status,
  count(t.id) FILTER (WHERE t.work_status <> 'cancelled'::public.work_task_status) AS total_tasks,
  count(t.id) FILTER (WHERE t.work_status = 'approved'::public.work_task_status) AS approved_tasks,
  count(t.id) FILTER (WHERE t.work_status = 'in_progress'::public.work_task_status) AS in_progress_tasks,
  count(t.id) FILTER (WHERE t.work_status IN ('submitted'::public.work_task_status, 'in_review'::public.work_task_status)) AS review_tasks,
  count(t.id) FILTER (WHERE t.due_at < now() AND t.work_status NOT IN ('approved'::public.work_task_status, 'cancelled'::public.work_task_status)) AS overdue_tasks,
  CASE
    WHEN count(t.id) FILTER (WHERE t.work_status <> 'cancelled'::public.work_task_status) = 0 THEN 0
    ELSE round((count(t.id) FILTER (WHERE t.work_status = 'approved'::public.work_task_status)::numeric / count(t.id) FILTER (WHERE t.work_status <> 'cancelled'::public.work_task_status)::numeric) * 100, 1)
  END AS progress_pct
FROM public.projects p
LEFT JOIN public.tasks t ON t.project_id = p.id
GROUP BY p.id, p.project_code, p.name, p.status;

GRANT SELECT ON public.project_progress_summary TO authenticated;

-- 12. Grants & RLS on all new tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'projects', 'project_members', 'project_milestones',
    'task_comments', 'task_history',
    'bugs', 'bug_comments', 'bug_history',
    'test_cases', 'test_executions',
    'daily_log_entries', 'notifications', 'app_settings'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

-- History tables are strictly read-only for clients
REVOKE INSERT, UPDATE, DELETE ON TABLE public.task_history FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.bug_history FROM authenticated;

-- 13. RLS Policies

-- projects
CREATE POLICY projects_select_scoped ON public.projects FOR SELECT TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_project_member(id)) OR manager_id = (SELECT auth.uid()));
CREATE POLICY projects_insert_admin ON public.projects FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY projects_update_admin ON public.projects FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY projects_delete_admin ON public.projects FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- project_members
CREATE POLICY project_members_select_scoped ON public.project_members FOR SELECT TO authenticated
  USING ((SELECT private.is_admin()) OR user_id = (SELECT auth.uid()) OR (SELECT private.is_project_member(project_id)));
CREATE POLICY project_members_insert_admin ON public.project_members FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY project_members_update_admin ON public.project_members FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY project_members_delete_admin ON public.project_members FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- project_milestones
CREATE POLICY milestones_select_scoped ON public.project_milestones FOR SELECT TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_project_member(project_id)));
CREATE POLICY milestones_insert_admin ON public.project_milestones FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY milestones_update_admin ON public.project_milestones FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY milestones_delete_admin ON public.project_milestones FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- Add update policy check for assigned tasks (replace existing tasks_update_staff so assigned devs/testers can submit progress)
DROP POLICY IF EXISTS tasks_update_staff ON public.tasks;
CREATE POLICY tasks_update_scoped ON public.tasks FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_mentor_of_cohort(cohort_id)) OR assigned_to = (SELECT auth.uid()) OR reviewer_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT private.is_admin()) OR (SELECT private.is_mentor_of_cohort(cohort_id)) OR assigned_to = (SELECT auth.uid()) OR reviewer_id = (SELECT auth.uid()));

-- task_comments
CREATE POLICY task_comments_select ON public.task_comments FOR SELECT TO authenticated
  USING ((SELECT private.can_access_task(task_id)));
CREATE POLICY task_comments_insert ON public.task_comments FOR INSERT TO authenticated
  WITH CHECK (author_id = (SELECT auth.uid()) AND (SELECT private.can_access_task(task_id)));
CREATE POLICY task_comments_delete ON public.task_comments FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()) OR author_id = (SELECT auth.uid()));

-- task_history
CREATE POLICY task_history_select ON public.task_history FOR SELECT TO authenticated
  USING ((SELECT private.can_access_task(task_id)));

-- bugs
CREATE POLICY bugs_select_scoped ON public.bugs FOR SELECT TO authenticated
  USING ((SELECT private.can_access_bug(id)));
CREATE POLICY bugs_insert_scoped ON public.bugs FOR INSERT TO authenticated
  WITH CHECK (
    reported_by = (SELECT auth.uid())
    AND ((SELECT private.is_admin()) OR (SELECT private.is_project_member(project_id)))
  );
CREATE POLICY bugs_update_scoped ON public.bugs FOR UPDATE TO authenticated
  USING (
    (SELECT private.is_admin())
    OR assigned_to = (SELECT auth.uid())
    OR ((SELECT private.is_tester()) AND (SELECT private.is_project_member(project_id)))
  )
  WITH CHECK (
    (SELECT private.is_admin())
    OR assigned_to = (SELECT auth.uid())
    OR ((SELECT private.is_tester()) AND (SELECT private.is_project_member(project_id)))
  );
CREATE POLICY bugs_delete_admin ON public.bugs FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- bug_comments
CREATE POLICY bug_comments_select ON public.bug_comments FOR SELECT TO authenticated
  USING ((SELECT private.can_access_bug(bug_id)));
CREATE POLICY bug_comments_insert ON public.bug_comments FOR INSERT TO authenticated
  WITH CHECK (author_id = (SELECT auth.uid()) AND (SELECT private.can_access_bug(bug_id)));
CREATE POLICY bug_comments_delete ON public.bug_comments FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()) OR author_id = (SELECT auth.uid()));

-- bug_history
CREATE POLICY bug_history_select ON public.bug_history FOR SELECT TO authenticated
  USING ((SELECT private.can_access_bug(bug_id)));

-- test_cases
CREATE POLICY test_cases_select_scoped ON public.test_cases FOR SELECT TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_project_member(project_id)) OR assigned_tester_id = (SELECT auth.uid()));
CREATE POLICY test_cases_insert_scoped ON public.test_cases FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND ((SELECT private.is_admin()) OR ((SELECT private.is_tester()) AND (SELECT private.is_project_member(project_id))))
  );
CREATE POLICY test_cases_update_scoped ON public.test_cases FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()) OR ((SELECT private.is_tester()) AND (SELECT private.is_project_member(project_id))))
  WITH CHECK ((SELECT private.is_admin()) OR ((SELECT private.is_tester()) AND (SELECT private.is_project_member(project_id))));
CREATE POLICY test_cases_delete_admin ON public.test_cases FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- test_executions
CREATE POLICY test_exec_select_scoped ON public.test_executions FOR SELECT TO authenticated
  USING (
    (SELECT private.is_admin())
    OR tester_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.test_cases tc
      WHERE tc.id = test_case_id AND (SELECT private.is_project_member(tc.project_id))
    )
  );
CREATE POLICY test_exec_insert_scoped ON public.test_executions FOR INSERT TO authenticated
  WITH CHECK (
    tester_id = (SELECT auth.uid())
    AND (
      (SELECT private.is_admin())
      OR ((SELECT private.is_tester()) AND EXISTS (
        SELECT 1 FROM public.test_cases tc WHERE tc.id = test_case_id AND (SELECT private.is_project_member(tc.project_id))
      ))
    )
  );
CREATE POLICY test_exec_delete_admin ON public.test_executions FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- daily_log_entries
CREATE POLICY daily_log_entries_select ON public.daily_log_entries FOR SELECT TO authenticated
  USING (
    (SELECT private.is_admin())
    OR EXISTS (SELECT 1 FROM public.daily_logs dl WHERE dl.id = daily_log_id AND dl.intern_id = (SELECT auth.uid()))
  );
CREATE POLICY daily_log_entries_insert ON public.daily_log_entries FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.daily_logs dl
      WHERE dl.id = daily_log_id
        AND (
          (SELECT private.is_admin())
          OR (dl.intern_id = (SELECT auth.uid()) AND dl.status IN ('draft'::public.daily_report_status, 'revision_required'::public.daily_report_status))
        )
    )
  );
CREATE POLICY daily_log_entries_update ON public.daily_log_entries FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_logs dl
      WHERE dl.id = daily_log_id
        AND ((SELECT private.is_admin()) OR (dl.intern_id = (SELECT auth.uid()) AND dl.status IN ('draft'::public.daily_report_status, 'revision_required'::public.daily_report_status)))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.daily_logs dl
      WHERE dl.id = daily_log_id
        AND ((SELECT private.is_admin()) OR (dl.intern_id = (SELECT auth.uid()) AND dl.status IN ('draft'::public.daily_report_status, 'revision_required'::public.daily_report_status)))
    )
  );
CREATE POLICY daily_log_entries_delete ON public.daily_log_entries FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_logs dl
      WHERE dl.id = daily_log_id
        AND ((SELECT private.is_admin()) OR (dl.intern_id = (SELECT auth.uid()) AND dl.status IN ('draft'::public.daily_report_status, 'revision_required'::public.daily_report_status)))
    )
  );

-- notifications (users read/update only their own notifications)
CREATE POLICY notifications_select_own ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY notifications_delete_own ON public.notifications FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));

-- app_settings (authenticated read, admin write)
CREATE POLICY app_settings_select_auth ON public.app_settings FOR SELECT TO authenticated
  USING (true);
CREATE POLICY app_settings_insert_admin ON public.app_settings FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY app_settings_update_admin ON public.app_settings FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin())) WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY app_settings_delete_admin ON public.app_settings FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- Ensure attendance can only be marked by admin/mentor (per spec: manual admin marking)
DROP POLICY IF EXISTS attendance_insert_scoped ON public.attendance_records;
DROP POLICY IF EXISTS attendance_update_scoped ON public.attendance_records;
CREATE POLICY attendance_insert_admin_only ON public.attendance_records FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()) OR (SELECT private.is_mentor_of_intern(intern_id)));
CREATE POLICY attendance_update_admin_only ON public.attendance_records FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()) OR (SELECT private.is_mentor_of_intern(intern_id)))
  WITH CHECK ((SELECT private.is_admin()) OR (SELECT private.is_mentor_of_intern(intern_id)));

-- 14. Additional Private Storage Buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('bug-evidence', 'bug-evidence', false, 52428800, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'application/pdf']),
  ('test-evidence', 'test-evidence', false, 26214400, ARRAY['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm', 'application/pdf', 'text/plain', 'text/csv']),
  ('leave-documents', 'leave-documents', false, 10485760, ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
  ('company-assets', 'company-assets', false, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS for new buckets
CREATE POLICY stor_bug_ev_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'bug-evidence');
CREATE POLICY stor_bug_ev_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bug-evidence' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())));
CREATE POLICY stor_bug_ev_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'bug-evidence' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())))
  WITH CHECK (bucket_id = 'bug-evidence' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())));
CREATE POLICY stor_bug_ev_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bug-evidence' AND (SELECT private.is_admin()));

CREATE POLICY stor_test_ev_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'test-evidence');
CREATE POLICY stor_test_ev_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'test-evidence' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())));
CREATE POLICY stor_test_ev_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'test-evidence' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())))
  WITH CHECK (bucket_id = 'test-evidence' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())));
CREATE POLICY stor_test_ev_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'test-evidence' AND (SELECT private.is_admin()));

CREATE POLICY stor_leave_docs_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'leave-documents' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())));
CREATE POLICY stor_leave_docs_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'leave-documents' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())));
CREATE POLICY stor_leave_docs_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'leave-documents' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())))
  WITH CHECK (bucket_id = 'leave-documents' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT private.is_admin())));
CREATE POLICY stor_leave_docs_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'leave-documents' AND (SELECT private.is_admin()));

CREATE POLICY stor_company_assets_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'company-assets');
CREATE POLICY stor_company_assets_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'company-assets' AND (SELECT private.is_admin()));
CREATE POLICY stor_company_assets_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'company-assets' AND (SELECT private.is_admin()))
  WITH CHECK (bucket_id = 'company-assets' AND (SELECT private.is_admin()));
CREATE POLICY stor_company_assets_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'company-assets' AND (SELECT private.is_admin()));

-- 15. Enable Supabase Realtime for notifications
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 16. Default editable Application Settings
INSERT INTO public.app_settings (key, value, description) VALUES
  ('branding', '{"company_name":"Sai Shree Visionary Integrated Media","app_name":"SSV Intern Hub","short_name":"SSV","primary_color":"#4f46e5","secondary_color":"#1e1b4b"}'::jsonb, 'Organization and branding configuration'),
  ('work_schedule', '{"start_time":"09:30","end_time":"18:30","hours_per_day":8,"working_days":["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]}'::jsonb, 'Standard working hours and days'),
  ('holidays', '[{"date":"2026-01-26","name":"Republic Day"},{"date":"2026-08-15","name":"Independence Day"},{"date":"2026-10-02","name":"Gandhi Jayanti"}]'::jsonb, 'Company holiday calendar'),
  ('task_categories', '{"development":["Frontend Development","Backend Development","API Development","Database Development","Integration","UI Fixing","Debugging"],"testing":["Functional Testing","UI Testing","API Testing","Integration Testing","Regression Testing","Compatibility Testing","Test Documentation"],"other":["Documentation","Research","Learning"]}'::jsonb, 'Task categories grouped by track'),
  ('bug_config', '{"severities":["critical","high","medium","low"],"priorities":["critical","high","medium","low"]}'::jsonb, 'Bug severity and priority options'),
  ('evaluation_templates', '{"developer":[{"key":"code_quality","label":"Code quality","weight":25},{"key":"task_completion","label":"Task completion","weight":20},{"key":"problem_solving","label":"Technical problem solving","weight":20},{"key":"collaboration","label":"Collaboration","weight":15},{"key":"documentation","label":"Documentation","weight":10},{"key":"learning","label":"Learning and improvement","weight":10}],"tester":[{"key":"test_coverage","label":"Test coverage and accuracy","weight":25},{"key":"test_case_quality","label":"Test case quality","weight":20},{"key":"bug_reporting","label":"Bug reporting quality","weight":20},{"key":"retesting","label":"Retesting and verification","weight":15},{"key":"collaboration","label":"Collaboration","weight":10},{"key":"learning","label":"Learning and improvement","weight":10}]}'::jsonb, 'Role-specific weighted evaluation criteria (1-5 scale)'),
  ('notification_prefs', '{"realtime_enabled":true,"email_digest":false,"deadline_reminder_hours":24}'::jsonb, 'Notification centre preferences')
ON CONFLICT (key) DO NOTHING;
