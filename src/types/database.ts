export type AppRole = 'admin' | 'mentor' | 'developer' | 'tester' | 'intern'
export type ProfileStatus = 'active' | 'inactive' | 'suspended' | 'completed'
export type CohortStatus = 'draft' | 'active' | 'completed' | 'archived'
export type EnrollmentStatus = 'active' | 'completed' | 'withdrawn' | 'deferred'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
export type TaskStatus = 'draft' | 'published' | 'archived'
export type WorkTaskStatus = 'todo' | 'in_progress' | 'submitted' | 'in_review' | 'approved' | 'rework' | 'cancelled'
export type SubmissionStatus = 'pending' | 'submitted' | 'in_review' | 'revision_requested' | 'approved' | 'rejected'
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused' | 'holiday' | 'leave' | 'half_day'
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'
export type AnnouncementAudience = 'all' | 'admins' | 'mentors' | 'interns' | 'cohort'
export type CertificateStatus = 'draft' | 'issued' | 'revoked'
export type DocumentType = 'offer_letter' | 'nda' | 'id_proof' | 'resume' | 'completion_letter' | 'other'
export type ProjectStatus = 'planned' | 'active' | 'on_hold' | 'completed' | 'archived'
export type ProjectMemberRole = 'developer' | 'tester' | 'lead' | 'manager'
export type MilestoneStatus = 'planned' | 'in_progress' | 'completed' | 'delayed'
export type BugSeverity = 'critical' | 'high' | 'medium' | 'low'
export type BugStatus = 'open' | 'assigned' | 'in_progress' | 'ready_for_retest' | 'reopened' | 'closed' | 'rejected'
export type TestExecStatus = 'not_run' | 'passed' | 'failed' | 'blocked'
export type DailyReportStatus = 'draft' | 'submitted' | 'approved' | 'revision_required'
export type EvaluationType = 'weekly' | 'monthly' | 'completion'

export type DepartmentRow = {
  id: string
  name: string
  slug: string
  description: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type ProfileRow = {
  id: string
  email: string
  full_name: string
  phone: string | null
  avatar_path: string | null
  department_id: string | null
  intern_code: string | null
  institution: string | null
  degree: string | null
  bio: string | null
  skills: string[]
  github_url: string | null
  linkedin_url: string | null
  portfolio_url: string | null
  status: ProfileStatus
  joined_at: string
  internship_end_date: string | null
  created_at: string
  updated_at: string
}

export type TeamMemberDirectoryRow = {
  id: string
  full_name: string
  intern_code: string | null
  role: AppRole | null
  status: ProfileStatus
  department_id: string | null
}

export type UserRoleRow = {
  id: string
  user_id: string
  role: AppRole
  assigned_by: string | null
  assigned_at: string
}

export type ProjectRow = {
  id: string
  project_code: string
  name: string
  description: string | null
  start_date: string
  target_date: string | null
  manager_id: string | null
  priority: BugSeverity
  status: ProjectStatus
  created_by: string | null
  created_at: string
  updated_at: string
}

export type ProjectMemberRow = {
  id: string
  project_id: string
  user_id: string
  project_role: ProjectMemberRole
  is_active: boolean
  assigned_by: string | null
  assigned_at: string
}

export type ProjectMilestoneRow = {
  id: string
  project_id: string
  title: string
  description: string | null
  due_date: string | null
  status: MilestoneStatus
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type ProjectProgressSummaryRow = {
  project_id: string
  project_code: string
  name: string
  status: ProjectStatus
  total_tasks: number
  approved_tasks: number
  in_progress_tasks: number
  review_tasks: number
  overdue_tasks: number
  progress_pct: number
}

export type CohortRow = {
  id: string
  department_id: string | null
  name: string
  code: string
  description: string | null
  start_date: string
  end_date: string | null
  capacity: number | null
  status: CohortStatus
  created_by: string | null
  created_at: string
  updated_at: string
}

export type CohortMembershipRow = {
  id: string
  cohort_id: string
  user_id: string
  member_role: AppRole
  mentor_id: string | null
  enrollment_status: EnrollmentStatus
  enrolled_at: string
  completed_at: string | null
  created_at: string
  updated_at: string
}

export type TaskRow = {
  id: string
  task_code: string | null
  project_id: string | null
  cohort_id: string | null
  department_id: string | null
  title: string
  description: string
  instructions: string | null
  category: string
  priority: TaskPriority
  status: TaskStatus
  work_status: WorkTaskStatus
  assigned_to: string | null
  reviewer_id: string | null
  progress_pct: number
  estimated_hours: number | null
  actual_hours: number | null
  deliverable_url: string | null
  deliverable_path: string | null
  review_feedback: string | null
  due_at: string | null
  max_score: number
  attachment_path: string | null
  submitted_at: string | null
  reviewed_at: string | null
  completed_at: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type TaskCommentRow = {
  id: string
  task_id: string
  author_id: string
  body: string
  created_at: string
  updated_at: string
}

export type TaskHistoryRow = {
  id: string
  task_id: string
  actor_id: string | null
  field_name: string
  old_value: string | null
  new_value: string | null
  note: string | null
  created_at: string
}

export type TaskSubmissionRow = {
  id: string
  task_id: string
  intern_id: string
  submission_text: string | null
  submission_url: string | null
  file_path: string | null
  status: SubmissionStatus
  score: number | null
  reviewer_id: string | null
  review_feedback: string | null
  submitted_at: string
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export type BugRow = {
  id: string
  bug_code: string
  project_id: string
  task_id: string | null
  module: string
  title: string
  description: string
  steps_to_reproduce: string
  expected_result: string
  actual_result: string
  severity: BugSeverity
  priority: BugSeverity
  status: BugStatus
  reported_by: string
  assigned_to: string | null
  browser: string | null
  device: string | null
  operating_system: string | null
  screenshot_path: string | null
  recording_path: string | null
  resolution_note: string | null
  reported_at: string
  resolved_at: string | null
  closed_at: string | null
  closed_by: string | null
  created_at: string
  updated_at: string
}

export type BugCommentRow = {
  id: string
  bug_id: string
  author_id: string
  body: string
  created_at: string
}

export type BugHistoryRow = {
  id: string
  bug_id: string
  actor_id: string | null
  old_status: string | null
  new_status: string | null
  note: string | null
  created_at: string
}

export type TestCaseRow = {
  id: string
  tc_code: string
  project_id: string
  module: string
  scenario: string
  description: string | null
  preconditions: string | null
  test_steps: string
  expected_result: string
  priority: BugSeverity
  latest_status: TestExecStatus
  created_by: string
  assigned_tester_id: string | null
  created_at: string
  updated_at: string
}

export type TestExecutionRow = {
  id: string
  test_case_id: string
  tester_id: string
  executed_at: string
  actual_result: string
  status: TestExecStatus
  comments: string | null
  evidence_path: string | null
  linked_bug_id: string | null
  created_at: string
}

export type AttendanceRow = {
  id: string
  intern_id: string
  cohort_id: string | null
  attendance_date: string
  check_in_at: string | null
  check_out_at: string | null
  working_hours: number | null
  status: AttendanceStatus
  notes: string | null
  marked_by: string | null
  created_at: string
  updated_at: string
}

export type DailyLogRow = {
  id: string
  intern_id: string
  cohort_id: string | null
  project_id: string | null
  log_date: string
  summary: string
  tasks_completed: string | null
  blockers: string | null
  tomorrow_plan: string | null
  remarks: string | null
  hours_worked: number | null
  total_hours: number
  status: DailyReportStatus
  submitted_at: string | null
  admin_feedback: string | null
  mentor_comment: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export type DailyLogEntryRow = {
  id: string
  daily_log_id: string
  project_id: string | null
  task_id: string | null
  description: string
  hours_spent: number
  created_at: string
}

export type LeaveRequestRow = {
  id: string
  intern_id: string
  cohort_id: string | null
  leave_type: string
  start_date: string
  end_date: string
  reason: string
  attachment_path: string | null
  status: LeaveStatus
  requested_at: string
  reviewed_by: string | null
  review_note: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export type EvaluationRow = {
  id: string
  intern_id: string
  cohort_id: string | null
  evaluator_id: string
  review_type: EvaluationType
  role_at_review: AppRole | null
  period_label: string
  criteria_scores: Record<string, number>
  technical_score: number | null
  communication_score: number | null
  reliability_score: number | null
  overall_score: number | null
  strengths: string | null
  improvements: string | null
  comments: string | null
  recommendations: string | null
  review_date: string
  is_published: boolean
  published_at: string | null
  created_at: string
  updated_at: string
}

export type NotificationRow = {
  id: string
  user_id: string
  type: string
  title: string
  message: string
  entity_type: string | null
  entity_id: string | null
  link_path: string | null
  is_read: boolean
  read_at: string | null
  created_at: string
}

export type AnnouncementRow = {
  id: string
  title: string
  body: string
  audience: AnnouncementAudience
  cohort_id: string | null
  is_pinned: boolean
  published_at: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type InternDocumentRow = {
  id: string
  intern_id: string
  document_type: DocumentType
  title: string
  file_path: string
  mime_type: string | null
  file_size_bytes: number | null
  uploaded_by: string | null
  is_verified: boolean
  verified_by: string | null
  verified_at: string | null
  created_at: string
  updated_at: string
}

export type CertificateRow = {
  id: string
  intern_id: string
  cohort_id: string | null
  certificate_number: string
  title: string
  file_path: string | null
  status: CertificateStatus
  issued_at: string | null
  issued_by: string | null
  verification_code: string
  created_at: string
  updated_at: string
}

export type AuditLogRow = {
  id: string
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  metadata: Record<string, unknown>
  previous_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  created_at: string
}

export type AppSettingRow = {
  key: string
  value: unknown
  description: string | null
  updated_by: string | null
  updated_at: string
}

type TableDef<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export interface Database {
  public: {
    Tables: {
      departments: TableDef<DepartmentRow, Omit<DepartmentRow, 'id' | 'created_at' | 'updated_at'> & Partial<Pick<DepartmentRow, 'id' | 'is_active'>>>
      profiles: TableDef<ProfileRow, Partial<ProfileRow> & Pick<ProfileRow, 'id' | 'email' | 'full_name'>>
      user_roles: TableDef<UserRoleRow, Pick<UserRoleRow, 'user_id' | 'role'> & Partial<Pick<UserRoleRow, 'assigned_by'>>>
      projects: TableDef<ProjectRow, Pick<ProjectRow, 'name'> & Partial<ProjectRow>>
      project_members: TableDef<ProjectMemberRow, Pick<ProjectMemberRow, 'project_id' | 'user_id'> & Partial<ProjectMemberRow>>
      project_milestones: TableDef<ProjectMilestoneRow, Pick<ProjectMilestoneRow, 'project_id' | 'title'> & Partial<ProjectMilestoneRow>>
      cohorts: TableDef<CohortRow, Pick<CohortRow, 'name' | 'code' | 'start_date'> & Partial<CohortRow>>
      cohort_memberships: TableDef<CohortMembershipRow, Pick<CohortMembershipRow, 'cohort_id' | 'user_id' | 'member_role'> & Partial<CohortMembershipRow>>
      tasks: TableDef<TaskRow, Pick<TaskRow, 'title' | 'description' | 'created_by'> & Partial<TaskRow>>
      task_assignments: TableDef<{ id: string; task_id: string; intern_id: string; assigned_by: string | null; assigned_at: string; due_at_override: string | null }>
      task_comments: TableDef<TaskCommentRow, Pick<TaskCommentRow, 'task_id' | 'author_id' | 'body'>>
      task_history: TableDef<TaskHistoryRow, never, never>
      task_submissions: TableDef<TaskSubmissionRow, Pick<TaskSubmissionRow, 'task_id' | 'intern_id'> & Partial<TaskSubmissionRow>>
      bugs: TableDef<BugRow, Pick<BugRow, 'project_id' | 'title' | 'description' | 'steps_to_reproduce' | 'expected_result' | 'actual_result' | 'reported_by'> & Partial<BugRow>>
      bug_comments: TableDef<BugCommentRow, Pick<BugCommentRow, 'bug_id' | 'author_id' | 'body'>>
      bug_history: TableDef<BugHistoryRow, never, never>
      test_cases: TableDef<TestCaseRow, Pick<TestCaseRow, 'project_id' | 'scenario' | 'test_steps' | 'expected_result' | 'created_by'> & Partial<TestCaseRow>>
      test_executions: TableDef<TestExecutionRow, Pick<TestExecutionRow, 'test_case_id' | 'tester_id' | 'actual_result' | 'status'> & Partial<TestExecutionRow>>
      attendance_records: TableDef<AttendanceRow, Pick<AttendanceRow, 'intern_id' | 'attendance_date'> & Partial<AttendanceRow>>
      daily_logs: TableDef<DailyLogRow, Pick<DailyLogRow, 'intern_id' | 'log_date' | 'summary'> & Partial<DailyLogRow>>
      daily_log_entries: TableDef<DailyLogEntryRow, Pick<DailyLogEntryRow, 'daily_log_id' | 'description' | 'hours_spent'> & Partial<DailyLogEntryRow>>
      leave_requests: TableDef<LeaveRequestRow, Pick<LeaveRequestRow, 'intern_id' | 'start_date' | 'end_date' | 'reason'> & Partial<LeaveRequestRow>>
      evaluations: TableDef<EvaluationRow, Pick<EvaluationRow, 'intern_id' | 'evaluator_id' | 'period_label'> & Partial<EvaluationRow>>
      notifications: TableDef<NotificationRow, never, Partial<Pick<NotificationRow, 'is_read' | 'read_at'>>>
      announcements: TableDef<AnnouncementRow, Pick<AnnouncementRow, 'title' | 'body' | 'created_by'> & Partial<AnnouncementRow>>
      intern_documents: TableDef<InternDocumentRow, Pick<InternDocumentRow, 'intern_id' | 'document_type' | 'title' | 'file_path'> & Partial<InternDocumentRow>>
      certificates: TableDef<CertificateRow, Pick<CertificateRow, 'intern_id' | 'certificate_number' | 'title' | 'verification_code'> & Partial<CertificateRow>>
      audit_logs: TableDef<AuditLogRow, never, never>
      app_settings: TableDef<AppSettingRow, Pick<AppSettingRow, 'key' | 'value'> & Partial<AppSettingRow>>
    }
    Views: {
      project_progress_summary: {
        Row: ProjectProgressSummaryRow
        Relationships: []
      }
    }
    Functions: {
      get_my_role: {
        Args: Record<PropertyKey, never>
        Returns: AppRole | null
      }
      get_team_directory: {
        Args: Record<PropertyKey, never>
        Returns: TeamMemberDirectoryRow[]
      }
    }
    Enums: {
      app_role: AppRole
      profile_status: ProfileStatus
      cohort_status: CohortStatus
      enrollment_status: EnrollmentStatus
      task_priority: TaskPriority
      task_status: TaskStatus
      work_task_status: WorkTaskStatus
      submission_status: SubmissionStatus
      attendance_status: AttendanceStatus
      leave_status: LeaveStatus
      announcement_audience: AnnouncementAudience
      certificate_status: CertificateStatus
      document_type: DocumentType
      project_status: ProjectStatus
      project_member_role: ProjectMemberRole
      milestone_status: MilestoneStatus
      bug_severity: BugSeverity
      bug_status: BugStatus
      test_exec_status: TestExecStatus
      daily_report_status: DailyReportStatus
      evaluation_type: EvaluationType
    }
    CompositeTypes: Record<string, never>
  }
}
