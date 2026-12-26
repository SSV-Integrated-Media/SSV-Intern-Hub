-- =============================================================================
-- SSV Intern Hub — Migration 0002: RLS Policies & Private Storage Buckets
-- =============================================================================
-- Security checklist:
--   * RLS enabled on ALL public tables.
--   * Policies target explicit Postgres roles (`TO authenticated`); never `auth.role()`.
--   * All auth.uid() / helper calls wrapped in `(select ...)` for query caching.
--   * UPDATE policies always specify both USING and WITH CHECK.
--   * All storage buckets are PRIVATE (`public = false`).
--   * Upsert-capable storage buckets grant SELECT + INSERT + UPDATE.
-- =============================================================================

-- 1. Enable RLS on every public table
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cohorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cohort_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intern_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 2. Table RLS Policies

-- 2.1 departments
CREATE POLICY departments_select_authenticated ON public.departments
  FOR SELECT TO authenticated
  USING (is_active = true OR (SELECT private.is_admin()));

CREATE POLICY departments_admin_insert ON public.departments
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY departments_admin_update ON public.departments
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY departments_admin_delete ON public.departments
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.2 profiles
CREATE POLICY profiles_select_scoped ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(id))
  );

CREATE POLICY profiles_insert_admin_only ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY profiles_update_self_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT private.is_admin()))
  WITH CHECK (id = (SELECT auth.uid()) OR (SELECT private.is_admin()));

CREATE POLICY profiles_delete_admin_only ON public.profiles
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.3 user_roles (users may read only their own role; only admins manage roles)
CREATE POLICY user_roles_select_self_or_admin ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));

CREATE POLICY user_roles_admin_insert ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY user_roles_admin_update ON public.user_roles
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY user_roles_admin_delete ON public.user_roles
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.4 cohorts
CREATE POLICY cohorts_select_scoped ON public.cohorts
  FOR SELECT TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (SELECT private.is_member_of_cohort(id))
  );

CREATE POLICY cohorts_admin_insert ON public.cohorts
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY cohorts_admin_update ON public.cohorts
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY cohorts_admin_delete ON public.cohorts
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.5 cohort_memberships
CREATE POLICY cohort_memberships_select_scoped ON public.cohort_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_cohort(cohort_id))
  );

CREATE POLICY cohort_memberships_admin_insert ON public.cohort_memberships
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY cohort_memberships_admin_update ON public.cohort_memberships
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY cohort_memberships_admin_delete ON public.cohort_memberships
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.6 tasks
CREATE POLICY tasks_select_scoped ON public.tasks
  FOR SELECT TO authenticated
  USING ((SELECT private.can_access_task(id)));

CREATE POLICY tasks_insert_staff ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (
      (SELECT private.is_admin())
      OR (SELECT private.is_mentor_of_cohort(cohort_id))
    )
  );

CREATE POLICY tasks_update_staff ON public.tasks
  FOR UPDATE TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_cohort(cohort_id))
  )
  WITH CHECK (
    (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_cohort(cohort_id))
  );

CREATE POLICY tasks_delete_admin_or_creator_mentor ON public.tasks
  FOR DELETE TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (created_by = (SELECT auth.uid()) AND (SELECT private.is_mentor_of_cohort(cohort_id)))
  );

-- 2.7 task_assignments
CREATE POLICY task_assignments_select_scoped ON public.task_assignments
  FOR SELECT TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY task_assignments_insert_staff ON public.task_assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY task_assignments_update_staff ON public.task_assignments
  FOR UPDATE TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  )
  WITH CHECK (
    (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY task_assignments_delete_staff ON public.task_assignments
  FOR DELETE TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

-- 2.8 task_submissions
CREATE POLICY task_submissions_select_scoped ON public.task_submissions
  FOR SELECT TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY task_submissions_insert_intern ON public.task_submissions
  FOR INSERT TO authenticated
  WITH CHECK (
    intern_id = (SELECT auth.uid())
    AND (SELECT private.can_access_task(task_id))
  );

CREATE POLICY task_submissions_update_scoped ON public.task_submissions
  FOR UPDATE TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  )
  WITH CHECK (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY task_submissions_delete_admin_only ON public.task_submissions
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.9 attendance_records
CREATE POLICY attendance_select_scoped ON public.attendance_records
  FOR SELECT TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY attendance_insert_scoped ON public.attendance_records
  FOR INSERT TO authenticated
  WITH CHECK (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY attendance_update_scoped ON public.attendance_records
  FOR UPDATE TO authenticated
  USING (
    (intern_id = (SELECT auth.uid()) AND attendance_date = CURRENT_DATE)
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  )
  WITH CHECK (
    (intern_id = (SELECT auth.uid()) AND attendance_date = CURRENT_DATE)
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY attendance_delete_admin_only ON public.attendance_records
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.10 daily_logs
CREATE POLICY daily_logs_select_scoped ON public.daily_logs
  FOR SELECT TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY daily_logs_insert_intern ON public.daily_logs
  FOR INSERT TO authenticated
  WITH CHECK (intern_id = (SELECT auth.uid()));

CREATE POLICY daily_logs_update_scoped ON public.daily_logs
  FOR UPDATE TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  )
  WITH CHECK (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY daily_logs_delete_admin_or_owner ON public.daily_logs
  FOR DELETE TO authenticated
  USING (intern_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));

-- 2.11 leave_requests
CREATE POLICY leave_requests_select_scoped ON public.leave_requests
  FOR SELECT TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY leave_requests_insert_intern ON public.leave_requests
  FOR INSERT TO authenticated
  WITH CHECK (intern_id = (SELECT auth.uid()));

CREATE POLICY leave_requests_update_scoped ON public.leave_requests
  FOR UPDATE TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  )
  WITH CHECK (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY leave_requests_delete_admin_only ON public.leave_requests
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.12 evaluations (interns can ONLY read published evaluations)
CREATE POLICY evaluations_select_scoped ON public.evaluations
  FOR SELECT TO authenticated
  USING (
    (intern_id = (SELECT auth.uid()) AND is_published = true)
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY evaluations_insert_staff ON public.evaluations
  FOR INSERT TO authenticated
  WITH CHECK (
    evaluator_id = (SELECT auth.uid())
    AND (
      (SELECT private.is_admin())
      OR (SELECT private.is_mentor_of_intern(intern_id))
    )
  );

CREATE POLICY evaluations_update_staff ON public.evaluations
  FOR UPDATE TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (evaluator_id = (SELECT auth.uid()) AND (SELECT private.is_mentor_of_intern(intern_id)))
  )
  WITH CHECK (
    (SELECT private.is_admin())
    OR (evaluator_id = (SELECT auth.uid()) AND (SELECT private.is_mentor_of_intern(intern_id)))
  );

CREATE POLICY evaluations_delete_admin_only ON public.evaluations
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.13 announcements
CREATE POLICY announcements_select_scoped ON public.announcements
  FOR SELECT TO authenticated
  USING (
    (SELECT private.is_admin())
    OR (
      published_at IS NOT NULL
      AND published_at <= now()
      AND (
        audience = 'all'::public.announcement_audience
        OR (audience = 'mentors'::public.announcement_audience AND (SELECT private.is_mentor()))
        OR (audience = 'interns'::public.announcement_audience AND (SELECT private.current_app_role()) = 'intern'::public.app_role)
        OR (audience = 'cohort'::public.announcement_audience AND (SELECT private.is_member_of_cohort(cohort_id)))
      )
    )
  );

CREATE POLICY announcements_insert_admin ON public.announcements
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()) AND created_by = (SELECT auth.uid()));

CREATE POLICY announcements_update_admin ON public.announcements
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY announcements_delete_admin ON public.announcements
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.14 intern_documents
CREATE POLICY intern_documents_select_scoped ON public.intern_documents
  FOR SELECT TO authenticated
  USING (
    intern_id = (SELECT auth.uid())
    OR (SELECT private.is_admin())
    OR (SELECT private.is_mentor_of_intern(intern_id))
  );

CREATE POLICY intern_documents_insert_scoped ON public.intern_documents
  FOR INSERT TO authenticated
  WITH CHECK (
    (intern_id = (SELECT auth.uid()) AND uploaded_by = (SELECT auth.uid()))
    OR (SELECT private.is_admin())
  );

CREATE POLICY intern_documents_update_scoped ON public.intern_documents
  FOR UPDATE TO authenticated
  USING (intern_id = (SELECT auth.uid()) OR (SELECT private.is_admin()))
  WITH CHECK (intern_id = (SELECT auth.uid()) OR (SELECT private.is_admin()));

CREATE POLICY intern_documents_delete_admin_only ON public.intern_documents
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.15 certificates (interns see only issued/revoked? Only issued certificates!)
CREATE POLICY certificates_select_scoped ON public.certificates
  FOR SELECT TO authenticated
  USING (
    (intern_id = (SELECT auth.uid()) AND status = 'issued'::public.certificate_status)
    OR (SELECT private.is_admin())
  );

CREATE POLICY certificates_insert_admin ON public.certificates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY certificates_update_admin ON public.certificates
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

CREATE POLICY certificates_delete_admin ON public.certificates
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 2.16 audit_logs (admin read-only; no client insert/update/delete)
CREATE POLICY audit_logs_select_admin_only ON public.audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.is_admin()));

-- 3. Private Storage Buckets (all buckets are private: public = false)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'intern-documents',
    'intern-documents',
    false,
    10485760, -- 10 MB
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  ),
  (
    'task-submissions',
    'task-submissions',
    false,
    26214400, -- 25 MB
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/zip', 'text/plain', 'text/csv', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  ),
  (
    'task-resources',
    'task-resources',
    false,
    26214400, -- 25 MB
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/zip', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
  ),
  (
    'certificates',
    'certificates',
    false,
    10485760, -- 10 MB
    ARRAY['application/pdf', 'image/png', 'image/jpeg']
  ),
  (
    'avatars',
    'avatars',
    false,
    5242880, -- 5 MB
    ARRAY['image/png', 'image/jpeg', 'image/webp']
  )
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 4. Storage Object RLS Policies
-- Folder convention:
--   intern-documents/<intern_user_id>/<filename>
--   task-submissions/<intern_user_id>/<task_id>/<filename>
--   task-resources/<cohort_id>/<task_id>/<filename>
--   certificates/<intern_user_id>/<certificate_id>.pdf
--   avatars/<user_id>/<filename>
-- Note: upsert requires SELECT + INSERT + UPDATE policies.

-- 4.1 intern-documents
CREATE POLICY stor_intern_docs_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'intern-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_intern_docs_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'intern-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_intern_docs_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'intern-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  )
  WITH CHECK (
    bucket_id = 'intern-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_intern_docs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'intern-documents'
    AND (SELECT private.is_admin())
  );

-- 4.2 task-submissions
CREATE POLICY stor_task_subs_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'task-submissions'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
      OR (
        CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (SELECT private.is_mentor_of_intern(((storage.foldername(name))[1])::uuid))
          ELSE false
        END
      )
    )
  );

CREATE POLICY stor_task_subs_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'task-submissions'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_task_subs_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'task-submissions'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  )
  WITH CHECK (
    bucket_id = 'task-submissions'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_task_subs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'task-submissions'
    AND (SELECT private.is_admin())
  );

-- 4.3 task-resources (folder 1 = cohort_id uuid)
CREATE POLICY stor_task_res_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'task-resources'
    AND (
      (SELECT private.is_admin())
      OR (
        CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (SELECT private.is_member_of_cohort(((storage.foldername(name))[1])::uuid))
          ELSE false
        END
      )
    )
  );

CREATE POLICY stor_task_res_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'task-resources'
    AND (
      (SELECT private.is_admin())
      OR (
        CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (SELECT private.is_mentor_of_cohort(((storage.foldername(name))[1])::uuid))
          ELSE false
        END
      )
    )
  );

CREATE POLICY stor_task_res_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'task-resources'
    AND (
      (SELECT private.is_admin())
      OR (
        CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (SELECT private.is_mentor_of_cohort(((storage.foldername(name))[1])::uuid))
          ELSE false
        END
      )
    )
  )
  WITH CHECK (
    bucket_id = 'task-resources'
    AND (
      (SELECT private.is_admin())
      OR (
        CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (SELECT private.is_mentor_of_cohort(((storage.foldername(name))[1])::uuid))
          ELSE false
        END
      )
    )
  );

CREATE POLICY stor_task_res_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'task-resources'
    AND (SELECT private.is_admin())
  );

-- 4.4 certificates
CREATE POLICY stor_certs_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'certificates'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_certs_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'certificates'
    AND (SELECT private.is_admin())
  );

CREATE POLICY stor_certs_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'certificates'
    AND (SELECT private.is_admin())
  )
  WITH CHECK (
    bucket_id = 'certificates'
    AND (SELECT private.is_admin())
  );

CREATE POLICY stor_certs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'certificates'
    AND (SELECT private.is_admin())
  );

-- 4.5 avatars
CREATE POLICY stor_avatars_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
      OR (
        CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (SELECT private.is_mentor_of_intern(((storage.foldername(name))[1])::uuid))
          ELSE false
        END
      )
    )
  );

CREATE POLICY stor_avatars_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_avatars_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );

CREATE POLICY stor_avatars_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT private.is_admin())
    )
  );
