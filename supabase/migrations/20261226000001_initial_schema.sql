-- =============================================================================
-- SSV Intern Hub — Migration 0001: Initial Schema, Enums, Indexes & Triggers
-- =============================================================================
-- Postgres 17 / Supabase
-- Security model:
--   * Authorization roles live in public.user_roles (never in user_metadata or profiles).
--   * SECURITY DEFINER helpers live in the unexposed `private` schema.
--   * Every public table has RLS enabled (configured in 0002) and anon revoked.
--   * Immutable audit log captures role and security-sensitive changes.
-- =============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Unexposed private schema for internal security & trigger functions
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- 3. Enum types
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'mentor', 'intern');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.profile_status AS ENUM ('active', 'inactive', 'suspended', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.cohort_status AS ENUM ('draft', 'active', 'completed', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.enrollment_status AS ENUM ('active', 'completed', 'withdrawn', 'deferred');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_priority AS ENUM ('low', 'medium', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_status AS ENUM ('draft', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.submission_status AS ENUM (
    'pending',
    'submitted',
    'in_review',
    'revision_requested',
    'approved',
    'rejected'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'late', 'excused', 'holiday');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.announcement_audience AS ENUM ('all', 'admins', 'mentors', 'interns', 'cohort');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.certificate_status AS ENUM ('draft', 'issued', 'revoked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.document_type AS ENUM (
    'offer_letter',
    'nda',
    'id_proof',
    'resume',
    'completion_letter',
    'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Core tables

-- 4.1 Departments / Tracks
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4.2 Profiles (1:1 with auth.users; intentionally holds NO role column)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 1),
  phone text,
  avatar_path text,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  intern_code text UNIQUE,
  institution text,
  degree text,
  bio text,
  skills text[] NOT NULL DEFAULT '{}',
  github_url text,
  linkedin_url text,
  portfolio_url text,
  status public.profile_status NOT NULL DEFAULT 'active',
  joined_at date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4.3 Dedicated RBAC role table (single authoritative source of role per user)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'intern',
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now()
);

-- 4.4 Cohorts / Batches
CREATE TABLE IF NOT EXISTS public.cohorts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) >= 2),
  description text,
  start_date date NOT NULL,
  end_date date,
  capacity integer CHECK (capacity IS NULL OR capacity > 0),
  status public.cohort_status NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cohorts_valid_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

-- 4.5 Cohort memberships (links interns & mentors to cohorts)
CREATE TABLE IF NOT EXISTS public.cohort_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_role public.app_role NOT NULL CHECK (member_role IN ('intern', 'mentor')),
  mentor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  enrollment_status public.enrollment_status NOT NULL DEFAULT 'active',
  enrolled_at date NOT NULL DEFAULT CURRENT_DATE,
  completed_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cohort_memberships_unique UNIQUE (cohort_id, user_id),
  CONSTRAINT cohort_memberships_no_self_mentor CHECK (mentor_id IS NULL OR mentor_id <> user_id)
);

-- 4.6 Tasks / Assignments
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE CASCADE,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  description text NOT NULL,
  instructions text,
  priority public.task_priority NOT NULL DEFAULT 'medium',
  status public.task_status NOT NULL DEFAULT 'draft',
  due_at timestamptz,
  max_score numeric(6,2) NOT NULL DEFAULT 100 CHECK (max_score >= 0),
  attachment_path text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4.7 Task assignments (targeted assignment to individual interns)
CREATE TABLE IF NOT EXISTS public.task_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  due_at_override timestamptz,
  CONSTRAINT task_assignments_unique UNIQUE (task_id, intern_id)
);

-- 4.8 Task submissions & reviews
CREATE TABLE IF NOT EXISTS public.task_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  submission_text text,
  submission_url text,
  file_path text,
  status public.submission_status NOT NULL DEFAULT 'submitted',
  score numeric(6,2) CHECK (score IS NULL OR score >= 0),
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_feedback text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT task_submissions_unique UNIQUE (task_id, intern_id)
);

-- 4.9 Attendance records
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE SET NULL,
  attendance_date date NOT NULL,
  check_in_at timestamptz,
  check_out_at timestamptz,
  status public.attendance_status NOT NULL DEFAULT 'present',
  notes text,
  marked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_records_unique UNIQUE (intern_id, attendance_date),
  CONSTRAINT attendance_valid_times CHECK (check_out_at IS NULL OR check_in_at IS NULL OR check_out_at >= check_in_at)
);

-- 4.10 Daily logs / standups
CREATE TABLE IF NOT EXISTS public.daily_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE SET NULL,
  log_date date NOT NULL,
  summary text NOT NULL CHECK (char_length(trim(summary)) >= 1),
  tasks_completed text,
  blockers text,
  hours_worked numeric(4,2) CHECK (hours_worked IS NULL OR (hours_worked >= 0 AND hours_worked <= 24)),
  mentor_comment text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_logs_unique UNIQUE (intern_id, log_date)
);

-- 4.11 Leave requests
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE SET NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) >= 3),
  status public.leave_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_requests_valid_dates CHECK (end_date >= start_date)
);

-- 4.12 Evaluations / performance reviews
CREATE TABLE IF NOT EXISTS public.evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE SET NULL,
  evaluator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  period_label text NOT NULL CHECK (char_length(trim(period_label)) >= 2),
  technical_score numeric(5,2) CHECK (technical_score IS NULL OR (technical_score BETWEEN 0 AND 100)),
  communication_score numeric(5,2) CHECK (communication_score IS NULL OR (communication_score BETWEEN 0 AND 100)),
  reliability_score numeric(5,2) CHECK (reliability_score IS NULL OR (reliability_score BETWEEN 0 AND 100)),
  overall_score numeric(5,2) CHECK (overall_score IS NULL OR (overall_score BETWEEN 0 AND 100)),
  strengths text,
  improvements text,
  comments text,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4.13 Announcements
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  body text NOT NULL CHECK (char_length(trim(body)) >= 1),
  audience public.announcement_audience NOT NULL DEFAULT 'all',
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE CASCADE,
  is_pinned boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT announcements_cohort_required CHECK (audience <> 'cohort' OR cohort_id IS NOT NULL)
);

-- 4.14 Intern documents (metadata for files in private `intern-documents` bucket)
CREATE TABLE IF NOT EXISTS public.intern_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_type public.document_type NOT NULL,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  file_path text NOT NULL UNIQUE,
  mime_type text,
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_verified boolean NOT NULL DEFAULT false,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4.15 Certificates (metadata for files in private `certificates` bucket)
CREATE TABLE IF NOT EXISTS public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intern_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE SET NULL,
  certificate_number text NOT NULL UNIQUE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  file_path text UNIQUE,
  status public.certificate_status NOT NULL DEFAULT 'draft',
  issued_at timestamptz,
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verification_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4.16 Audit logs (append-only, server/trigger managed)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Indexes on all foreign keys and RLS predicate columns
CREATE INDEX IF NOT EXISTS idx_profiles_department_id ON public.profiles(department_id);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON public.user_roles(role);
CREATE INDEX IF NOT EXISTS idx_user_roles_assigned_by ON public.user_roles(assigned_by);

CREATE INDEX IF NOT EXISTS idx_cohorts_department_id ON public.cohorts(department_id);
CREATE INDEX IF NOT EXISTS idx_cohorts_status ON public.cohorts(status);
CREATE INDEX IF NOT EXISTS idx_cohorts_created_by ON public.cohorts(created_by);

CREATE INDEX IF NOT EXISTS idx_cohort_memberships_cohort_id ON public.cohort_memberships(cohort_id);
CREATE INDEX IF NOT EXISTS idx_cohort_memberships_user_id ON public.cohort_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_cohort_memberships_mentor_id ON public.cohort_memberships(mentor_id);
CREATE INDEX IF NOT EXISTS idx_cohort_memberships_role_status ON public.cohort_memberships(member_role, enrollment_status);

CREATE INDEX IF NOT EXISTS idx_tasks_cohort_id ON public.tasks(cohort_id);
CREATE INDEX IF NOT EXISTS idx_tasks_department_id ON public.tasks(department_id);
CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON public.tasks(created_by);
CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON public.tasks(status, due_at);

CREATE INDEX IF NOT EXISTS idx_task_assignments_task_id ON public.task_assignments(task_id);
CREATE INDEX IF NOT EXISTS idx_task_assignments_intern_id ON public.task_assignments(intern_id);
CREATE INDEX IF NOT EXISTS idx_task_assignments_assigned_by ON public.task_assignments(assigned_by);

CREATE INDEX IF NOT EXISTS idx_task_submissions_task_id ON public.task_submissions(task_id);
CREATE INDEX IF NOT EXISTS idx_task_submissions_intern_id ON public.task_submissions(intern_id);
CREATE INDEX IF NOT EXISTS idx_task_submissions_reviewer_id ON public.task_submissions(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_task_submissions_status ON public.task_submissions(status);

CREATE INDEX IF NOT EXISTS idx_attendance_records_intern_id ON public.attendance_records(intern_id);
CREATE INDEX IF NOT EXISTS idx_attendance_records_cohort_id ON public.attendance_records(cohort_id);
CREATE INDEX IF NOT EXISTS idx_attendance_records_marked_by ON public.attendance_records(marked_by);
CREATE INDEX IF NOT EXISTS idx_attendance_records_date ON public.attendance_records(attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_daily_logs_intern_id ON public.daily_logs(intern_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_cohort_id ON public.daily_logs(cohort_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_reviewed_by ON public.daily_logs(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_daily_logs_date ON public.daily_logs(log_date DESC);

CREATE INDEX IF NOT EXISTS idx_leave_requests_intern_id ON public.leave_requests(intern_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_cohort_id ON public.leave_requests(cohort_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_reviewed_by ON public.leave_requests(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON public.leave_requests(status);

CREATE INDEX IF NOT EXISTS idx_evaluations_intern_id ON public.evaluations(intern_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_cohort_id ON public.evaluations(cohort_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_evaluator_id ON public.evaluations(evaluator_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_published ON public.evaluations(is_published);

CREATE INDEX IF NOT EXISTS idx_announcements_cohort_id ON public.announcements(cohort_id);
CREATE INDEX IF NOT EXISTS idx_announcements_created_by ON public.announcements(created_by);
CREATE INDEX IF NOT EXISTS idx_announcements_published ON public.announcements(published_at DESC);

CREATE INDEX IF NOT EXISTS idx_intern_documents_intern_id ON public.intern_documents(intern_id);
CREATE INDEX IF NOT EXISTS idx_intern_documents_uploaded_by ON public.intern_documents(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_intern_documents_verified_by ON public.intern_documents(verified_by);

CREATE INDEX IF NOT EXISTS idx_certificates_intern_id ON public.certificates(intern_id);
CREATE INDEX IF NOT EXISTS idx_certificates_cohort_id ON public.certificates(cohort_id);
CREATE INDEX IF NOT EXISTS idx_certificates_issued_by ON public.certificates(issued_by);
CREATE INDEX IF NOT EXISTS idx_certificates_status ON public.certificates(status);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- 6. Private helper functions (unexposed schema, pinned search_path)

CREATE OR REPLACE FUNCTION private.current_app_role()
RETURNS public.app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT ur.role
  FROM public.user_roles ur
  WHERE ur.user_id = (SELECT auth.uid())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.role = 'admin'::public.app_role
  );
$$;

CREATE OR REPLACE FUNCTION private.is_mentor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.role = 'mentor'::public.app_role
  );
$$;

CREATE OR REPLACE FUNCTION private.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.role IN ('admin'::public.app_role, 'mentor'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION private.is_member_of_cohort(target_cohort_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT target_cohort_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.cohort_memberships cm
    WHERE cm.cohort_id = target_cohort_id
      AND cm.user_id = (SELECT auth.uid())
      AND cm.enrollment_status IN ('active'::public.enrollment_status, 'completed'::public.enrollment_status)
  );
$$;

CREATE OR REPLACE FUNCTION private.is_mentor_of_cohort(target_cohort_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT target_cohort_id IS NOT NULL
    AND private.is_mentor()
    AND EXISTS (
      SELECT 1
      FROM public.cohort_memberships cm
      WHERE cm.cohort_id = target_cohort_id
        AND cm.user_id = (SELECT auth.uid())
        AND cm.member_role = 'mentor'::public.app_role
        AND cm.enrollment_status = 'active'::public.enrollment_status
    );
$$;

CREATE OR REPLACE FUNCTION private.is_mentor_of_intern(target_intern_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT target_intern_id IS NOT NULL
    AND private.is_mentor()
    AND EXISTS (
      SELECT 1
      FROM public.cohort_memberships intern_cm
      WHERE intern_cm.user_id = target_intern_id
        AND intern_cm.member_role = 'intern'::public.app_role
        AND (
          intern_cm.mentor_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1
            FROM public.cohort_memberships mentor_cm
            WHERE mentor_cm.cohort_id = intern_cm.cohort_id
              AND mentor_cm.user_id = (SELECT auth.uid())
              AND mentor_cm.member_role = 'mentor'::public.app_role
              AND mentor_cm.enrollment_status = 'active'::public.enrollment_status
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION private.can_access_task(target_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks t
    WHERE t.id = target_task_id
      AND (
        private.is_admin()
        OR private.is_mentor_of_cohort(t.cohort_id)
        OR t.created_by = (SELECT auth.uid())
        OR (
          t.status = 'published'::public.task_status
          AND (
            private.is_member_of_cohort(t.cohort_id)
            OR EXISTS (
              SELECT 1
              FROM public.task_assignments ta
              WHERE ta.task_id = t.id
                AND ta.intern_id = (SELECT auth.uid())
            )
          )
        )
      )
  );
$$;

-- Helper callable by authenticated users to fetch their own role cleanly from REST/RPC if needed
-- (No arbitrary user_id argument — always scoped to auth.uid())
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.app_role
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT ur.role
  FROM public.user_roles ur
  WHERE ur.user_id = (SELECT auth.uid())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

-- Grant RLS helper execution ONLY to authenticated (never PUBLIC or anon)
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_mentor() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_member_of_cohort(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_mentor_of_cohort(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_mentor_of_intern(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_task(uuid) TO authenticated;

-- 7. Trigger functions

CREATE OR REPLACE FUNCTION private.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Auto-provision profile + default 'intern' role on auth.users signup.
-- NEVER reads role from raw_user_meta_data (user-editable metadata).
CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_full_name text;
BEGIN
  v_full_name := coalesce(
    nullif(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    split_part(NEW.email, '@', 1)
  );

  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, v_full_name)
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'intern'::public.app_role)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Immutable audit log trigger for role changes
CREATE OR REPLACE FUNCTION private.log_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      (SELECT auth.uid()),
      'role.assigned',
      'user_roles',
      NEW.user_id,
      jsonb_build_object('new_role', NEW.role)
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' AND OLD.role IS DISTINCT FROM NEW.role THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      (SELECT auth.uid()),
      'role.updated',
      'user_roles',
      NEW.user_id,
      jsonb_build_object('old_role', OLD.role, 'new_role', NEW.role)
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      (SELECT auth.uid()),
      'role.removed',
      'user_roles',
      OLD.user_id,
      jsonb_build_object('old_role', OLD.role)
    );
    RETURN OLD;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION private.log_role_change() FROM PUBLIC, anon, authenticated;

-- Field-level guards preventing interns from tampering with privileged columns
CREATE OR REPLACE FUNCTION private.guard_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Allow privileged DB sessions / migrations / service role (no auth.uid) and admins
  IF (SELECT auth.uid()) IS NULL OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.email IS DISTINCT FROM OLD.email
    OR NEW.intern_code IS DISTINCT FROM OLD.intern_code
    OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.joined_at IS DISTINCT FROM OLD.joined_at
    OR NEW.department_id IS DISTINCT FROM OLD.department_id THEN
    RAISE EXCEPTION 'Only administrators can modify identity, email, intern code, department, or status fields.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_submission_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_staff() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('submitted'::public.submission_status)
      OR NEW.score IS NOT NULL
      OR NEW.reviewer_id IS NOT NULL
      OR NEW.review_feedback IS NOT NULL
      OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Interns cannot set review, grade, or approval fields on submission.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status IN ('approved'::public.submission_status, 'rejected'::public.submission_status) THEN
      RAISE EXCEPTION 'Finalized submissions cannot be modified by interns.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.intern_id IS DISTINCT FROM OLD.intern_id
      OR NEW.task_id IS DISTINCT FROM OLD.task_id
      OR NEW.score IS DISTINCT FROM OLD.score
      OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
      OR NEW.review_feedback IS DISTINCT FROM OLD.review_feedback
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
      OR NEW.status NOT IN ('submitted'::public.submission_status) THEN
      RAISE EXCEPTION 'Interns cannot modify review, grade, or ownership fields.'
        USING ERRCODE = '42501';
    END IF;
    NEW.submitted_at = now();
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_leave_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending'::public.leave_status
      OR NEW.reviewed_by IS NOT NULL
      OR NEW.review_note IS NOT NULL
      OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'New leave requests must start in pending status.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND private.is_mentor_of_intern(OLD.intern_id) THEN
    IF NEW.intern_id IS DISTINCT FROM OLD.intern_id
      OR NEW.cohort_id IS DISTINCT FROM OLD.cohort_id
      OR NEW.start_date IS DISTINCT FROM OLD.start_date
      OR NEW.end_date IS DISTINCT FROM OLD.end_date
      OR NEW.reason IS DISTINCT FROM OLD.reason THEN
      RAISE EXCEPTION 'Mentors can only update review decision fields on leave requests.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'pending'::public.leave_status
      OR NEW.status NOT IN ('pending'::public.leave_status, 'cancelled'::public.leave_status)
      OR NEW.intern_id IS DISTINCT FROM OLD.intern_id
      OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
      OR NEW.review_note IS DISTINCT FROM OLD.review_note
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
      RAISE EXCEPTION 'Interns can only update or cancel their own pending leave requests.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_daily_log_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_staff() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.mentor_comment IS NOT NULL OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Interns cannot set mentor review fields on daily logs.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.intern_id IS DISTINCT FROM OLD.intern_id
      OR NEW.mentor_comment IS DISTINCT FROM OLD.mentor_comment
      OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
      RAISE EXCEPTION 'Interns cannot modify mentor review fields on daily logs.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_document_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_verified OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL THEN
      RAISE EXCEPTION 'Only administrators can verify documents.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.is_verified THEN
      RAISE EXCEPTION 'Verified documents cannot be modified by interns.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.intern_id IS DISTINCT FROM OLD.intern_id
      OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
      OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
      OR NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
      RAISE EXCEPTION 'Only administrators can modify document verification or ownership.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_profile_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_submission_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_leave_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_daily_log_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_document_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.handle_updated_at() FROM PUBLIC, anon, authenticated;

-- 8. Attach triggers

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_new_user();

DROP TRIGGER IF EXISTS trg_user_roles_audit ON public.user_roles;
CREATE TRIGGER trg_user_roles_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION private.log_role_change();

DROP TRIGGER IF EXISTS trg_profiles_guard ON public.profiles;
CREATE TRIGGER trg_profiles_guard
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.guard_profile_update();

DROP TRIGGER IF EXISTS trg_submissions_guard ON public.task_submissions;
CREATE TRIGGER trg_submissions_guard
  BEFORE INSERT OR UPDATE ON public.task_submissions
  FOR EACH ROW EXECUTE FUNCTION private.guard_submission_write();

DROP TRIGGER IF EXISTS trg_leave_requests_guard ON public.leave_requests;
CREATE TRIGGER trg_leave_requests_guard
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION private.guard_leave_write();

DROP TRIGGER IF EXISTS trg_daily_logs_guard ON public.daily_logs;
CREATE TRIGGER trg_daily_logs_guard
  BEFORE INSERT OR UPDATE ON public.daily_logs
  FOR EACH ROW EXECUTE FUNCTION private.guard_daily_log_write();

DROP TRIGGER IF EXISTS trg_intern_documents_guard ON public.intern_documents;
CREATE TRIGGER trg_intern_documents_guard
  BEFORE INSERT OR UPDATE ON public.intern_documents
  FOR EACH ROW EXECUTE FUNCTION private.guard_document_write();

-- updated_at triggers
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'departments', 'profiles', 'cohorts', 'cohort_memberships',
    'tasks', 'task_submissions', 'attendance_records', 'daily_logs',
    'leave_requests', 'evaluations', 'announcements', 'intern_documents',
    'certificates'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.handle_updated_at();',
      t, t
    );
  END LOOP;
END $$;

-- 9. Lock down anon role across all internal tables (authenticated still bounded by RLS)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'departments', 'profiles', 'user_roles', 'cohorts', 'cohort_memberships',
    'tasks', 'task_assignments', 'task_submissions', 'attendance_records',
    'daily_logs', 'leave_requests', 'evaluations', 'announcements',
    'intern_documents', 'certificates', 'audit_logs'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', t);
  END LOOP;
END $$;

-- Audit logs are strictly read-only for clients (writes happen via triggers only)
REVOKE INSERT, UPDATE, DELETE ON TABLE public.audit_logs FROM authenticated;
