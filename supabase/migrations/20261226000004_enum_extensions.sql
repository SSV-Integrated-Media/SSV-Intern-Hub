-- =============================================================================
-- SSV Intern Hub — Migration 0004: Enum Extensions for Phases 2–5
-- =============================================================================
-- Postgres requires newly added enum values to be committed before they can be
-- referenced in constraints, policies, functions, or seed rows.
-- =============================================================================

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'developer';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'tester';

ALTER TYPE public.attendance_status ADD VALUE IF NOT EXISTS 'leave';
ALTER TYPE public.attendance_status ADD VALUE IF NOT EXISTS 'half_day';

DO $$ BEGIN
  CREATE TYPE public.project_status AS ENUM ('planned', 'active', 'on_hold', 'completed', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.project_member_role AS ENUM ('developer', 'tester', 'lead', 'manager');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.milestone_status AS ENUM ('planned', 'in_progress', 'completed', 'delayed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.work_task_status AS ENUM (
    'todo', 'in_progress', 'submitted', 'in_review', 'approved', 'rework', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.bug_severity AS ENUM ('critical', 'high', 'medium', 'low');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.bug_status AS ENUM (
    'open', 'assigned', 'in_progress', 'ready_for_retest', 'reopened', 'closed', 'rejected'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.test_exec_status AS ENUM ('not_run', 'passed', 'failed', 'blocked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.daily_report_status AS ENUM ('draft', 'submitted', 'approved', 'revision_required');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.evaluation_type AS ENUM ('weekly', 'monthly', 'completion');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
