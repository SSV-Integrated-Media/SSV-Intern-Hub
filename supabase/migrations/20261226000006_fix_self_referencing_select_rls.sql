-- =============================================================================
-- SSV Intern Hub — Migration 0006: Inline Self-Referencing RLS Predicates
-- =============================================================================
-- Fixes INSERT ... RETURNING on `tasks` and `bugs` where a STABLE SECURITY
-- DEFINER helper querying the same table cannot see the newly inserted row
-- under the statement snapshot. Also speeds up SELECT queries.
-- =============================================================================

DROP POLICY IF EXISTS tasks_select_scoped ON public.tasks;
CREATE POLICY tasks_select_scoped ON public.tasks
  FOR SELECT TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_cohort(cohort_id))
    OR created_by = (SELECT auth.uid())
    OR assigned_to = (SELECT auth.uid())
    OR reviewer_id = (SELECT auth.uid())
    OR (project_id IS NOT NULL AND (SELECT private.is_project_member(project_id)))
    OR (
      status = 'published'::public.task_status
      AND (
        (SELECT private.is_member_of_cohort(cohort_id))
        OR EXISTS (
          SELECT 1 FROM public.task_assignments ta
          WHERE ta.task_id = tasks.id AND ta.intern_id = (SELECT auth.uid())
        )
      )
    )
  );

DROP POLICY IF EXISTS bugs_select_scoped ON public.bugs;
CREATE POLICY bugs_select_scoped ON public.bugs
  FOR SELECT TO authenticated
  USING (
    (SELECT private.is_admin())
    OR reported_by = (SELECT auth.uid())
    OR assigned_to = (SELECT auth.uid())
    OR (SELECT private.is_project_member(project_id))
  );
