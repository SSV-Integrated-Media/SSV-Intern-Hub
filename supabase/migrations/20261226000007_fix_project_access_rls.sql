-- =============================================================================
-- SSV Intern Hub — Migration 0007: Include Project Managers & Task Assignees
-- in private.is_project_member()
-- =============================================================================
-- Fixes RLS denial when a project manager or assigned developer/tester tries
-- to report a bug, comment, or access test cases on a project before being
-- explicitly added to public.project_members.
-- Still blocks unrelated users who have no membership, manager, or task link.
-- =============================================================================

CREATE OR REPLACE FUNCTION private.is_project_member(target_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT target_project_id IS NOT NULL AND (
    EXISTS (
      SELECT 1
      FROM public.project_members pm
      WHERE pm.project_id = target_project_id
        AND pm.user_id = (SELECT auth.uid())
        AND pm.is_active = true
    )
    OR EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = target_project_id
        AND p.manager_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.tasks t
      WHERE t.project_id = target_project_id
        AND (t.assigned_to = (SELECT auth.uid()) OR t.reviewer_id = (SELECT auth.uid()))
    )
  );
$$;

-- Backfill existing project managers into project_members so team counts match
INSERT INTO public.project_members (project_id, user_id, project_role, is_active, assigned_by)
SELECT p.id, p.manager_id, 'manager'::public.project_member_role, true, p.created_by
FROM public.projects p
WHERE p.manager_id IS NOT NULL
ON CONFLICT (project_id, user_id) DO NOTHING;

-- Backfill existing task assignees into project_members so Team Workload / counts stay accurate
INSERT INTO public.project_members (project_id, user_id, project_role, is_active, assigned_by)
SELECT DISTINCT
  t.project_id,
  t.assigned_to,
  CASE WHEN ur.role = 'tester'::public.app_role THEN 'tester'::public.project_member_role ELSE 'developer'::public.project_member_role END,
  true,
  t.created_by
FROM public.tasks t
LEFT JOIN public.user_roles ur ON ur.user_id = t.assigned_to
WHERE t.project_id IS NOT NULL
  AND t.assigned_to IS NOT NULL
ON CONFLICT (project_id, user_id) DO NOTHING;
