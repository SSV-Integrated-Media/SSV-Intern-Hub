import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { NotebookPen, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { useAuth, isAdminRole } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type { DailyLogRow, ProjectRow, TaskRow, TeamMemberDirectoryRow } from '@/types/database'

interface DraftEntry {
  project_id: string
  task_id: string
  description: string
  hours_spent: string
}

export function DailyReportsPage() {
  const { user, role } = useAuth()
  const isStaff = isAdminRole(role)
  const [reports, setReports] = useState<DailyLogRow[]>([])
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10))
  const [summary, setSummary] = useState('')
  const [blockers, setBlockers] = useState('')
  const [tomorrowPlan, setTomorrowPlan] = useState('')
  const [remarks, setRemarks] = useState('')
  const [entries, setEntries] = useState<DraftEntry[]>([{ project_id: '', task_id: '', description: '', hours_spent: '2' }])

  const [reviewTarget, setReviewTarget] = useState<DailyLogRow | null>(null)
  const [adminFeedback, setAdminFeedback] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [rRes, pRes, tRes, dRes] = await Promise.all([
        supabase.from('daily_logs').select('*').order('log_date', { ascending: false }),
        supabase.from('projects').select('*').order('name'),
        supabase.from('tasks').select('*'),
        supabase.rpc('get_team_directory'),
      ])
      const err = rRes.error ?? pRes.error
      if (err) return setError(err.message)
      setReports(rRes.data ?? [])
      setProjects(pRes.data ?? [])
      setTasks(tRes.data ?? [])
      setDirectory(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const dirMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const d of directory) m.set(d.id, d.full_name)
    return m
  }, [directory])

  const submitReport = async (status: 'draft' | 'submitted') => {
    if (!user || !summary.trim()) return
    setSaving(true)
    setError(null)
    try {
      const total = entries.reduce((acc, e) => acc + (Number(e.hours_spent) || 0), 0)
      const { data: logRow, error: iErr } = await supabase
        .from('daily_logs')
        .insert({
          intern_id: user.id,
          log_date: reportDate,
          summary: summary.trim(),
          blockers: blockers.trim() || null,
          tomorrow_plan: tomorrowPlan.trim() || null,
          remarks: remarks.trim() || null,
          hours_worked: Math.min(total, 24),
          total_hours: Math.min(total, 24),
          status,
        })
        .select('*')
        .single()
      if (iErr || !logRow) {
        setError(iErr?.message ?? 'Could not save report (check duplicate date).')
        return
      }
      const validEntries = entries.filter((e) => e.description.trim())
      if (validEntries.length > 0) {
        await supabase.from('daily_log_entries').insert(
          validEntries.map((e) => ({
            daily_log_id: logRow.id,
            project_id: e.project_id || null,
            task_id: e.task_id || null,
            description: e.description.trim(),
            hours_spent: Number(e.hours_spent) || 0,
          }))
        )
      }
      setFeedback(`Daily report for ${reportDate} saved as ${statusLabel(status)}.`)
      setCreateOpen(false)
      setSummary('')
      setBlockers('')
      setTomorrowPlan('')
      setRemarks('')
      setEntries([{ project_id: '', task_id: '', description: '', hours_spent: '2' }])
      await load()
    } finally {
      setSaving(false)
    }
  }

  const handleReview = async (e: FormEvent, nextStatus: 'approved' | 'revision_required') => {
    e.preventDefault()
    if (!reviewTarget || !user) return
    setSaving(true)
    try {
      const { error: uErr } = await supabase
        .from('daily_logs')
        .update({
          status: nextStatus,
          admin_feedback: adminFeedback.trim() || null,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', reviewTarget.id)
      if (uErr) return setError(uErr.message)
      setFeedback(`Report marked ${statusLabel(nextStatus)}.`)
      setReviewTarget(null)
      setAdminFeedback('')
      await load()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Daily Work Reports</h1>
          <p className="mt-1 text-sm text-slate-500">Multi-entry standup logs with duplicate-date protection and admin review workflow.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>Submit Daily Report</Button>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {reports.length === 0 ? (
            <EmptyState icon={<NotebookPen className="h-6 w-6" />} title="No daily reports yet" description="Submit your daily work report with task entries and hours spent." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Intern</th>
                  <th className="px-4 py-3">Summary</th>
                  <th className="px-4 py-3">Hours</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium whitespace-nowrap tabular-nums">{formatDate(r.log_date)}</td>
                    <td className="px-4 py-3 text-slate-700">{dirMap.get(r.intern_id) ?? 'Member'}</td>
                    <td className="px-4 py-3 text-slate-700 max-w-md truncate">{r.summary}</td>
                    <td className="px-4 py-3 tabular-nums">{r.total_hours || r.hours_worked || 0}h</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(r.status)}>{statusLabel(r.status)}</Badge></td>
                    <td className="px-4 py-3 text-right">
                      {isStaff && (
                        <Button size="sm" variant="outline" onClick={() => { setReviewTarget(r); setAdminFeedback(r.admin_feedback ?? '') }}>
                          Review
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Daily Work Report" size="xl">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Working Date *" type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} />
          </div>
          <Input label="Work Summary *" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Summary of today's progress..." />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">Task Entries</p>
              <button
                type="button"
                onClick={() => setEntries([...entries, { project_id: '', task_id: '', description: '', hours_spent: '1' }])}
                className="text-xs font-medium text-brand-600 hover:underline cursor-pointer"
              >
                + Add entry
              </button>
            </div>
            {entries.map((entry, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <select value={entry.project_id} onChange={(e) => setEntries(entries.map((x, i) => (i === idx ? { ...x, project_id: e.target.value } : x)))} className="sm:col-span-3 h-8 rounded border border-slate-300 bg-white px-2 text-xs">
                  <option value="">Project...</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select value={entry.task_id} onChange={(e) => setEntries(entries.map((x, i) => (i === idx ? { ...x, task_id: e.target.value } : x)))} className="sm:col-span-3 h-8 rounded border border-slate-300 bg-white px-2 text-xs">
                  <option value="">Task...</option>
                  {tasks.map((t) => <option key={t.id} value={t.id}>{t.task_code} · {t.title}</option>)}
                </select>
                <input value={entry.description} onChange={(e) => setEntries(entries.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))} placeholder="Work completed..." className="sm:col-span-4 h-8 rounded border border-slate-300 bg-white px-2 text-xs" />
                <input type="number" step="0.5" min="0" max="24" value={entry.hours_spent} onChange={(e) => setEntries(entries.map((x, i) => (i === idx ? { ...x, hours_spent: e.target.value } : x)))} className="sm:col-span-1 h-8 rounded border border-slate-300 bg-white px-2 text-xs" />
                <button type="button" onClick={() => setEntries(entries.filter((_, i) => i !== idx))} className="sm:col-span-1 flex justify-center text-slate-400 hover:text-rose-600 cursor-pointer">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Challenges / Blockers" value={blockers} onChange={(e) => setBlockers(e.target.value)} />
            <Input label="Tomorrow's Plan" value={tomorrowPlan} onChange={(e) => setTomorrowPlan(e.target.value)} />
          </div>
          <Input label="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" isLoading={saving} onClick={() => void submitReport('draft')}>Save Draft</Button>
            <Button isLoading={saving} onClick={() => void submitReport('submitted')}>Submit Final Report</Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(reviewTarget)} onClose={() => setReviewTarget(null)} title={`Review Report (${reviewTarget?.log_date ?? ''})`}>
        {reviewTarget && (
          <div className="space-y-4 text-xs">
            <div className="bg-slate-50 rounded-lg border border-slate-200 p-3 space-y-1.5">
              <p><strong>Intern:</strong> {dirMap.get(reviewTarget.intern_id)}</p>
              <p><strong>Summary:</strong> {reviewTarget.summary}</p>
              <p><strong>Blockers:</strong> {reviewTarget.blockers ?? 'None'}</p>
              <p><strong>Tomorrow:</strong> {reviewTarget.tomorrow_plan ?? '—'}</p>
            </div>
            <Input label="Admin Feedback" value={adminFeedback} onChange={(e) => setAdminFeedback(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" isLoading={saving} onClick={(e) => void handleReview(e, 'revision_required')}>Request Revision</Button>
              <Button isLoading={saving} onClick={(e) => void handleReview(e, 'approved')}>Approve Report</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
