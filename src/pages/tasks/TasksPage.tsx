import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Kanban, List, Plus, RefreshCw, Search, Send, Upload } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { useAuth, isAdminRole } from '@/context/AuthContext'
import { formatDate, formatRelativeDateTime } from '@/lib/cn'
import {
  ALL_TASK_CATEGORIES,
  TASK_CATEGORIES,
  WORK_TASK_STATUSES,
  statusLabel,
  statusTone,
} from '@/lib/constants'
import { STORAGE_BUCKETS, getPrivateSignedUrl, supabase, uploadPrivateFile } from '@/lib/supabase'
import type {
  ProjectRow,
  TaskCommentRow,
  TaskHistoryRow,
  TaskPriority,
  TaskRow,
  TeamMemberDirectoryRow,
  WorkTaskStatus,
} from '@/types/database'

const KANBAN_COLS: WorkTaskStatus[] = ['todo', 'in_progress', 'submitted', 'in_review', 'approved', 'rework']

export function TasksPage() {
  const { user, role } = useAuth()
  const isStaff = isAdminRole(role)
  const [view, setView] = useState<'table' | 'kanban'>('kanban')
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [search, setSearch] = useState('')
  const [projectFilter, setProjectFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    project_id: '',
    title: '',
    description: '',
    category: ALL_TASK_CATEGORIES[0] as string,
    priority: 'medium' as TaskPriority,
    assigned_to: '',
    due_at: '',
    estimated_hours: '',
  })

  // Task detail modal state
  const [selectedTask, setSelectedTask] = useState<TaskRow | null>(null)
  const [comments, setComments] = useState<TaskCommentRow[]>([])
  const [history, setHistory] = useState<TaskHistoryRow[]>([])
  const [commentBody, setCommentBody] = useState('')
  const [progressInput, setProgressInput] = useState(0)
  const [deliverableUrl, setDeliverableUrl] = useState('')
  const [reviewFeedback, setReviewFeedback] = useState('')
  const [deliverableFile, setDeliverableFile] = useState<File | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [tRes, pRes, dRes] = await Promise.all([
        supabase.from('tasks').select('*').order('created_at', { ascending: false }),
        supabase.from('projects').select('*').order('name'),
        supabase.rpc('get_team_directory'),
      ])
      const err = tRes.error ?? pRes.error
      if (err) {
        setError(err.message)
        return
      }
      setTasks(tRes.data ?? [])
      setProjects(pRes.data ?? [])
      setDirectory(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const openDetail = async (task: TaskRow) => {
    setSelectedTask(task)
    setProgressInput(task.progress_pct ?? 0)
    setDeliverableUrl(task.deliverable_url ?? '')
    setReviewFeedback(task.review_feedback ?? '')
    setDeliverableFile(null)
    const [cRes, hRes] = await Promise.all([
      supabase.from('task_comments').select('*').eq('task_id', task.id).order('created_at'),
      supabase.from('task_history').select('*').eq('task_id', task.id).order('created_at', { ascending: false }),
    ])
    setComments(cRes.data ?? [])
    setHistory(hRes.data ?? [])
  }

  const dirMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const d of directory) m.set(d.id, d.full_name)
    return m
  }, [directory])

  const projMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of projects) m.set(p.id, p.name)
    return m
  }, [projects])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tasks.filter((t) => {
      if (projectFilter !== 'all' && t.project_id !== projectFilter) return false
      if (statusFilter !== 'all' && t.work_status !== statusFilter) return false
      if (!q) return true
      return (
        t.title.toLowerCase().includes(q) ||
        (t.task_code ?? '').toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      )
    })
  }, [tasks, search, projectFilter, statusFilter])

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    setError(null)
    try {
      const { error: iErr } = await supabase.from('tasks').insert({
        project_id: form.project_id || null,
        title: form.title.trim(),
        description: form.description.trim() || form.title.trim(),
        category: form.category,
        priority: form.priority,
        status: 'published',
        work_status: 'todo',
        assigned_to: form.assigned_to || null,
        reviewer_id: user.id,
        due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
        estimated_hours: form.estimated_hours ? Number(form.estimated_hours) : null,
        created_by: user.id,
      })
      if (iErr) return setError(iErr.message)
      setFeedback(`Task "${form.title}" created and assigned.`)
      setCreateOpen(false)
      setForm({ project_id: '', title: '', description: '', category: ALL_TASK_CATEGORIES[0], priority: 'medium', assigned_to: '', due_at: '', estimated_hours: '' })
      await load()
    } finally {
      setSaving(false)
    }
  }

  const updateTaskStatus = async (nextStatus: WorkTaskStatus, customFeedback?: string) => {
    if (!selectedTask || !user) return
    setSaving(true)
    setError(null)
    try {
      let uploadedPath = selectedTask.deliverable_path
      if (deliverableFile) {
        const safeName = deliverableFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const res = await uploadPrivateFile(STORAGE_BUCKETS.TASK_SUBMISSIONS, `${user.id}/${selectedTask.id}/${safeName}`, deliverableFile)
        if (res.error) return setError(res.error)
        uploadedPath = res.path
      }

      const payload: Partial<TaskRow> = {
        work_status: nextStatus,
        progress_pct: nextStatus === 'submitted' || nextStatus === 'approved' ? 100 : progressInput,
        deliverable_url: deliverableUrl.trim() || null,
        deliverable_path: uploadedPath,
      }
      if (isStaff && customFeedback !== undefined) {
        payload.review_feedback = customFeedback.trim() || null
        payload.reviewed_at = new Date().toISOString()
      }
      const { error: uErr } = await supabase.from('tasks').update(payload).eq('id', selectedTask.id)
      if (uErr) return setError(uErr.message)
      setFeedback(`Task moved to ${statusLabel(nextStatus)}.`)
      setSelectedTask(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedTask || !user || !commentBody.trim()) return
    const { error: cErr } = await supabase.from('task_comments').insert({
      task_id: selectedTask.id,
      author_id: user.id,
      body: commentBody.trim(),
    })
    if (cErr) return setError(cErr.message)
    setCommentBody('')
    const cRes = await supabase.from('task_comments').select('*').eq('task_id', selectedTask.id).order('created_at')
    setComments(cRes.data ?? [])
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Tasks</h1>
          <p className="mt-1 text-sm text-slate-500">
            Kanban &amp; table views with tracked deliverables, comments, history, and enforced reviewer approvals.
          </p>
        </div>
        <div className="flex gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
            <button type="button" onClick={() => setView('kanban')} className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1 cursor-pointer ${view === 'kanban' ? 'bg-brand-50 text-brand-700' : 'text-slate-600'}`}>
              <Kanban className="h-3.5 w-3.5" /> Kanban
            </button>
            <button type="button" onClick={() => setView('table')} className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1 cursor-pointer ${view === 'table' ? 'bg-brand-50 text-brand-700' : 'text-slate-600'}`}>
              <List className="h-3.5 w-3.5" /> Table
            </button>
          </div>
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          {isStaff && <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>Create Task</Button>}
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search task code, title, category..." className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs" />
        </div>
        <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs">
          <option value="all">All Projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs">
          <option value="all">All Statuses</option>
          {WORK_TASK_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
      </div>

      {view === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
          {KANBAN_COLS.map((col) => {
            const colTasks = filtered.filter((t) => t.work_status === col)
            return (
              <div key={col} className="rounded-xl bg-slate-100/80 border border-slate-200/80 p-2.5 space-y-2.5 min-h-60">
                <div className="flex items-center justify-between px-1">
                  <Badge tone={statusTone(col)}>{statusLabel(col)}</Badge>
                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums">{colTasks.length}</span>
                </div>
                <div className="space-y-2">
                  {colTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void openDetail(t)}
                      className="w-full text-left rounded-lg bg-white border border-slate-200 p-3 shadow-2xs hover:border-brand-400 transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-slate-500">{t.task_code}</span>
                        <Badge tone={statusTone(t.priority)}>{t.priority}</Badge>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 line-clamp-2">{t.title}</p>
                      <p className="text-[10px] text-slate-500 truncate">{t.category}</p>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                        <span className="truncate">{t.assigned_to ? dirMap.get(t.assigned_to) ?? 'Assigned' : 'Unassigned'}</span>
                        <span className="tabular-nums font-medium">{t.progress_pct}%</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => (
                  <tr key={t.id} onClick={() => void openDetail(t)} className="hover:bg-slate-50 cursor-pointer">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{t.title}</p>
                      <p className="text-[10px] font-mono text-slate-500">{t.task_code}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.project_id ? projMap.get(t.project_id) ?? '—' : '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{t.category}</td>
                    <td className="px-4 py-3 text-slate-600">{t.assigned_to ? dirMap.get(t.assigned_to) ?? '—' : 'Unassigned'}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(t.priority)}>{statusLabel(t.priority)}</Badge></td>
                    <td className="px-4 py-3"><Badge tone={statusTone(t.work_status)}>{statusLabel(t.work_status)}</Badge></td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDate(t.due_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Create Task Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create & Assign Task">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <Input label="Task Title *" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Description *</label>
            <textarea rows={3} required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Project</label>
              <select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">No project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Category</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <optgroup label="Development">{TASK_CATEGORIES.development.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
                <optgroup label="Testing">{TASK_CATEGORIES.testing.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
                <optgroup label="Other">{TASK_CATEGORIES.other.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Assign To</label>
              <select value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Unassigned</option>
                {directory.map((m) => <option key={m.id} value={m.id}>{m.full_name} ({m.role})</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Critical</option>
              </select>
            </div>
            <Input label="Due Date" type="date" value={form.due_at} onChange={(e) => setForm({ ...form, due_at: e.target.value })} />
            <Input label="Estimated Hours" type="number" step="0.5" min="0" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" isLoading={saving}>Create Task</Button>
          </div>
        </form>
      </Modal>

      {/* Task Detail & Workflow Modal */}
      <Modal
        open={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        title={selectedTask ? `${selectedTask.task_code ?? 'Task'} — ${selectedTask.title}` : ''}
        size="xl"
      >
        {selectedTask && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap gap-2">
              <Badge tone={statusTone(selectedTask.work_status)}>{statusLabel(selectedTask.work_status)}</Badge>
              <Badge tone={statusTone(selectedTask.priority)}>{statusLabel(selectedTask.priority)}</Badge>
              <Badge tone="neutral">{selectedTask.category}</Badge>
              {selectedTask.deliverable_path && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getPrivateSignedUrl(STORAGE_BUCKETS.TASK_SUBMISSIONS, selectedTask.deliverable_path!)
                    if (url) window.open(url, '_blank', 'noopener')
                  }}
                  className="text-brand-600 font-medium hover:underline cursor-pointer"
                >
                  Download Deliverable
                </button>
              )}
            </div>

            <p className="text-sm text-slate-700 whitespace-pre-wrap">{selectedTask.description}</p>

            {/* Progress & Deliverable controls */}
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label="Progress (%)" type="number" min="0" max="100" value={progressInput} onChange={(e) => setProgressInput(Number(e.target.value))} />
                <Input label="Deliverable URL (GitHub / Staging / Doc)" value={deliverableUrl} onChange={(e) => setDeliverableUrl(e.target.value)} placeholder="https://..." />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>{deliverableFile ? deliverableFile.name : 'Attach deliverable file (private storage)'}</span>
                <input type="file" className="sr-only" onChange={(e) => setDeliverableFile(e.target.files?.[0] ?? null)} />
              </label>
              {isStaff && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Reviewer Feedback</label>
                  <textarea rows={2} value={reviewFeedback} onChange={(e) => setReviewFeedback(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {selectedTask.work_status === 'todo' && (
                  <Button size="sm" variant="outline" isLoading={saving} onClick={() => void updateTaskStatus('in_progress')}>Start Work</Button>
                )}
                {['todo', 'in_progress', 'rework'].includes(selectedTask.work_status) && (
                  <Button size="sm" isLoading={saving} onClick={() => void updateTaskStatus('submitted')}>Submit for Review</Button>
                )}
                {isStaff && ['submitted', 'in_review'].includes(selectedTask.work_status) && (
                  <>
                    <Button size="sm" variant="outline" isLoading={saving} onClick={() => void updateTaskStatus('rework', reviewFeedback)}>Return for Rework</Button>
                    <Button size="sm" isLoading={saving} onClick={() => void updateTaskStatus('approved', reviewFeedback)}>Approve Task</Button>
                  </>
                )}
              </div>
            </div>

            {/* Comments + History */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900">Comments</h4>
                <div className="max-h-44 overflow-y-auto space-y-2 border border-slate-200 rounded-lg p-3">
                  {comments.length === 0 ? <p className="text-slate-400">No comments yet.</p> : comments.map((c) => (
                    <div key={c.id} className="bg-slate-50 rounded p-2">
                      <p className="font-semibold text-slate-800">{dirMap.get(c.author_id) ?? 'Member'}</p>
                      <p className="text-slate-700 mt-0.5">{c.body}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{formatRelativeDateTime(c.created_at)}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={(e) => void handleAddComment(e)} className="flex gap-2">
                  <input value={commentBody} onChange={(e) => setCommentBody(e.target.value)} placeholder="Add comment..." className="flex-1 h-8 rounded-lg border border-slate-300 px-2.5 text-xs" />
                  <Button type="submit" size="sm" leftIcon={<Send className="h-3 w-3" />}>Send</Button>
                </form>
              </div>
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900">Task History</h4>
                <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {history.length === 0 ? <p className="p-3 text-slate-400">No history entries.</p> : history.map((h) => (
                    <div key={h.id} className="p-2.5">
                      <p className="text-slate-800 font-medium">{h.field_name}: {h.old_value ?? '—'} → {h.new_value ?? '—'}</p>
                      {h.note && <p className="text-slate-500 mt-0.5">{h.note}</p>}
                      <p className="text-[10px] text-slate-400">{formatRelativeDateTime(h.created_at)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
