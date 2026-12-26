export const TASK_CATEGORIES = {
  development: [
    'Frontend Development',
    'Backend Development',
    'API Development',
    'Database Development',
    'Integration',
    'UI Fixing',
    'Debugging',
  ],
  testing: [
    'Functional Testing',
    'UI Testing',
    'API Testing',
    'Integration Testing',
    'Regression Testing',
    'Compatibility Testing',
    'Test Documentation',
  ],
  other: ['Documentation', 'Research', 'Learning'],
} as const

export const ALL_TASK_CATEGORIES = [
  ...TASK_CATEGORIES.development,
  ...TASK_CATEGORIES.testing,
  ...TASK_CATEGORIES.other,
]

export const WORK_TASK_STATUSES = [
  'todo',
  'in_progress',
  'submitted',
  'in_review',
  'approved',
  'rework',
  'cancelled',
] as const

export const BUG_SEVERITIES = ['critical', 'high', 'medium', 'low'] as const
export const BUG_STATUSES = [
  'open',
  'assigned',
  'in_progress',
  'ready_for_retest',
  'reopened',
  'closed',
  'rejected',
] as const

export const TEST_EXEC_STATUSES = ['not_run', 'passed', 'failed', 'blocked'] as const

export const PROJECT_STATUSES = ['planned', 'active', 'on_hold', 'completed', 'archived'] as const

export const ATTENDANCE_STATUSES = ['present', 'absent', 'leave', 'holiday', 'half_day'] as const

export const LEAVE_TYPES = ['casual', 'sick', 'academic', 'emergency', 'other'] as const

export interface EvalCriterion {
  key: string
  label: string
  weight: number
}

export const DEFAULT_EVAL_TEMPLATES: Record<'developer' | 'tester', EvalCriterion[]> = {
  developer: [
    { key: 'code_quality', label: 'Code quality', weight: 25 },
    { key: 'task_completion', label: 'Task completion', weight: 20 },
    { key: 'problem_solving', label: 'Technical problem solving', weight: 20 },
    { key: 'collaboration', label: 'Collaboration', weight: 15 },
    { key: 'documentation', label: 'Documentation', weight: 10 },
    { key: 'learning', label: 'Learning and improvement', weight: 10 },
  ],
  tester: [
    { key: 'test_coverage', label: 'Test coverage and accuracy', weight: 25 },
    { key: 'test_case_quality', label: 'Test case quality', weight: 20 },
    { key: 'bug_reporting', label: 'Bug reporting quality', weight: 20 },
    { key: 'retesting', label: 'Retesting and verification', weight: 15 },
    { key: 'collaboration', label: 'Collaboration', weight: 10 },
    { key: 'learning', label: 'Learning and improvement', weight: 10 },
  ],
}

export function computeWeightedScore(
  criteria: EvalCriterion[],
  scores: Record<string, number>
): number {
  let totalWeight = 0
  let weightedSum = 0
  for (const c of criteria) {
    const val = Number(scores[c.key] ?? 0)
    if (val >= 1 && val <= 5) {
      weightedSum += (val / 5) * c.weight
      totalWeight += c.weight
    }
  }
  if (totalWeight === 0) return 0
  return Math.round((weightedSum / totalWeight) * 1000) / 10
}

export function statusLabel(value: string | null | undefined): string {
  if (!value) return '—'
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function statusTone(
  value: string | null | undefined
): 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' {
  switch (value) {
    case 'approved':
    case 'completed':
    case 'passed':
    case 'closed':
    case 'present':
    case 'active':
    case 'issued':
      return 'success'
    case 'in_progress':
    case 'submitted':
    case 'in_review':
    case 'ready_for_retest':
    case 'assigned':
    case 'half_day':
      return 'info'
    case 'rework':
    case 'reopened':
    case 'failed':
    case 'critical':
    case 'urgent':
    case 'rejected':
    case 'absent':
    case 'suspended':
      return 'danger'
    case 'pending':
    case 'revision_required':
    case 'blocked':
    case 'on_hold':
    case 'high':
    case 'leave':
    case 'delayed':
      return 'warning'
    case 'planned':
    case 'holiday':
    case 'medium':
      return 'brand'
    default:
      return 'neutral'
  }
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val)
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
