import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Bug, Plus, RefreshCw, Search, Send, Upload } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/context/AuthContext'
import { formatRelativeDateTime } from '@/lib/cn'
import { BUG_SEVERITIES, BUG_STATUSES, statusLabel, statusTone } from '@/lib/constants'
import { STORAGE_BUCKETS, getPrivateSignedUrl, supabase, uploadPrivateFile } from '@/lib/supabase'
import type {
  BugCommentRow,
  BugHistoryRow,
  BugRow,
  BugSeverity,
  BugStatus,
  ProjectRow,
  TaskRow,
  TeamMemberDirectoryRow,
} from '@/types/database'

export function BugsPage() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const isTester = role === 'tester'
  const canCloseBug = isAdmin || isTester

  const [bugs, setBugs] = useState<BugRow[]>([])
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [severityFilter, setSeverityFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null)
  const [form, setForm] = useState({
    project_id: '',
    task_id: '',
    module: '',
    title: '',
    description: '',
    steps_to_reproduce: '',
    expected_result: '',
    actual_result: '',
    severity: 'medium' as BugSeverity,
    priority: 'medium' as BugSeverity,
    assigned_to: '',
    browser: '',
    device: '',
    operating_system: '',
  })

  const [selectedBug, setSelectedBug] = useState<BugRow | null>(null)
  const [comments, setComments] = useState<BugCommentRow[]>([])
  const [history, setHistory] = useState<BugHistoryRow[]>([])
  const [commentBody, setCommentBody] = useState('')
  const [resolutionNote, setResolutionNote] = useState('')
  const [assigneeId, setAssigneeId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [bRes, pRes, tRes, dRes] = await Promise.all([
        supabase.from('bugs').select('*').order('created_at', { ascending: false }),
        supabase.from('projects').select('*').order('name'),
        supabase.from('tasks').select('*').order('created_at', { ascending: false }),
        supabase.rpc('get_team_directory'),
      ])
      const err = bRes.error ?? pRes.error
      if (err) return setError(err.message)
      setBugs(bRes.data ?? [])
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

  const openDetail = async (bug: BugRow) => {
    setSelectedBug(bug)
    setResolutionNote(bug.resolution_note ?? '')
    setAssigneeId(bug.assigned_to ?? '')
    const [cRes, hRes] = await Promise.all([
      supabase.from('bug_comments').select('*').eq('bug_id', bug.id).order('created_at'),
      supabase.from('bug_history').select('*').eq('bug_id', bug.id).order('created_at', { ascending: false }),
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
    return bugs.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false
      if (severityFilter !== 'all' && b.severity !== severityFilter) return false
      if (!q) return true
      return b.title.toLowerCase().includes(q) || b.bug_code.toLowerCase().includes(q) || b.module.toLowerCase().includes(q)
    })
  }, [bugs, search, statusFilter, severityFilter])

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !form.project_id) {
      setModalError('Please select a project.')
      return
    }
    setSaving(true)
    setError(null)
    setModalError(null)
    try {
      let screenshotPath: string | null = null
      if (screenshotFile) {
        if (screenshotFile.size > 50 * 1024 * 1024) {
          setModalError('Attachment exceeds the 50 MB limit.')
          return
        }
        const safeName = screenshotFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const res = await uploadPrivateFile(
          STORAGE_BUCKETS.BUG_EVIDENCE,
          `${user.id}/${Date.now()}-${safeName}`,
          screenshotFile
        )
        if (res.error) {
          setModalError(res.error)
          return
        }
        screenshotPath = res.path
      }
      const { error: iErr } = await supabase.from('bugs').insert({
        project_id: form.project_id,
        task_id: form.task_id || null,
        module: form.module.trim() || 'General',
        title: form.title.trim(),
        description: form.description.trim(),
        steps_to_reproduce: form.steps_to_reproduce.trim(),
        expected_result: form.expected_result.trim(),
        actual_result: form.actual_result.trim(),
        severity: form.severity,
        priority: form.priority,
        status: form.assigned_to ? 'assigned' : 'open',
        reported_by: user.id,
        assigned_to: form.assigned_to || null,
        browser: form.browser.trim() || null,
        device: form.device.trim() || null,
        operating_system: form.operating_system.trim() || null,
        screenshot_path: screenshotPath,
      })
      if (iErr) {
        const msg = /failed to fetch/i.test(iErr.message)
          ? 'Could not reach Supabase to save the bug report. Check your connection and try again.'
          : iErr.message
        setModalError(msg)
        return
      }
      setFeedback(`Bug "${form.title}" reported successfully.`)
      setCreateOpen(false)
      setScreenshotFile(null)
      setModalError(null)
      setForm({ project_id: '', task_id: '', module: '', title: '', description: '', steps_to_reproduce: '', expected_result: '', actual_result: '', severity: 'medium', priority: 'medium', assigned_to: '', browser: '', device: '', operating_system: '' })
      await load()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unexpected error while submitting bug.')
    } finally {
      setSaving(false)
    }
  }

  const updateBug = async (nextStatus: BugStatus) => {
    if (!selectedBug) return
    setSaving(true)
    setError(null)
    try {
      const payload: Partial<BugRow> = {
        status: nextStatus,
        resolution_note: resolutionNote.trim() || null,
      }
      if (isAdmin && assigneeId) payload.assigned_to = assigneeId
      const { error: uErr } = await supabase.from('bugs').update(payload).eq('id', selectedBug.id)
      if (uErr) return setError(uErr.message)
      setFeedback(`Bug ${selectedBug.bug_code} updated to ${statusLabel(nextStatus)}.`)
      setSelectedBug(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const handleComment = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedBug || !user || !commentBody.trim()) return
    const { error: cErr } = await supabase.from('bug_comments').insert({ bug_id: selectedBug.id, author_id: user.id, body: commentBody.trim() })
    if (cErr) return setError(cErr.message)
    setCommentBody('')
    const cRes = await supabase.from('bug_comments').select('*').eq('bug_id', selectedBug.id).order('created_at')
    setComments(cRes.data ?? [])
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Bug Tracker</h1>
          <p className="mt-1 text-sm text-slate-500">
            Reproducible QA reports with private evidence. Database rules prevent developers from closing QA bugs directly.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => { setModalError(null); setCreateOpen(true) }}>Report Bug</Button>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bug code, title, module..." className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs">
          <option value="all">All Statuses</option>
          {BUG_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs">
          <option value="all">All Severities</option>
          {BUG_SEVERITIES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {filtered.length === 0 ? (
            <EmptyState icon={<Bug className="h-6 w-6" />} title="No bugs found" description="Report reproducible bugs linked to projects and tasks." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Bug</th>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Module</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Assigned To</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((b) => (
                  <tr key={b.id} onClick={() => void openDetail(b)} className="hover:bg-slate-50 cursor-pointer">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{b.title}</p>
                      <p className="text-[10px] font-mono text-slate-500">{b.bug_code}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{projMap.get(b.project_id) ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{b.module}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(b.severity)}>{statusLabel(b.severity)}</Badge></td>
                    <td className="px-4 py-3 text-slate-600">{b.assigned_to ? dirMap.get(b.assigned_to) ?? '—' : 'Unassigned'}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(b.status)}>{statusLabel(b.status)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Report Bug Modal */}
      <Modal open={createOpen} onClose={() => { setCreateOpen(false); setModalError(null) }} title="Report New Bug" size="xl">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          {modalError && <Alert tone="danger" title="Submission failed">{modalError}</Alert>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Project *</label>
              <select required value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Select project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Related Task (Optional)</label>
              <select value={form.task_id} onChange={(e) => setForm({ ...form, task_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">None</option>
                {tasks.filter((t) => !form.project_id || t.project_id === form.project_id).map((t) => (
                  <option key={t.id} value={t.id}>{t.task_code} · {t.title}</option>
                ))}
              </select>
            </div>
            <Input label="Module *" required value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })} placeholder="Login / Billing / Reports" />
            <Input label="Bug Title *" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Severity</label>
              <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as BugSeverity })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                {BUG_SEVERITIES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Assign Developer</label>
              <select value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Unassigned (Admin triages)</option>
                {directory.filter((m) => m.role === 'developer' || m.role === 'intern').map((m) => (
                  <option key={m.id} value={m.id}>{m.full_name} ({m.role})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Description *</label>
            <textarea rows={2} required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Steps to Reproduce *</label>
            <textarea rows={3} required value={form.steps_to_reproduce} onChange={(e) => setForm({ ...form, steps_to_reproduce: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Expected Result *" required value={form.expected_result} onChange={(e) => setForm({ ...form, expected_result: e.target.value })} />
            <Input label="Actual Result *" required value={form.actual_result} onChange={(e) => setForm({ ...form, actual_result: e.target.value })} />
            <Input label="Browser" placeholder="Chrome 131" value={form.browser} onChange={(e) => setForm({ ...form, browser: e.target.value })} />
            <Input label="OS / Device" placeholder="Windows 11 / Desktop" value={form.operating_system} onChange={(e) => setForm({ ...form, operating_system: e.target.value })} />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>{screenshotFile ? screenshotFile.name : 'Attach screenshot or screen recording (private bucket)'}</span>
            <input type="file" accept="image/*,video/mp4,video/webm,application/pdf" className="sr-only" onChange={(e) => setScreenshotFile(e.target.files?.[0] ?? null)} />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" isLoading={saving}>Submit Bug</Button>
          </div>
        </form>
      </Modal>

      {/* Bug Detail Modal */}
      <Modal open={Boolean(selectedBug)} onClose={() => setSelectedBug(null)} title={selectedBug ? `${selectedBug.bug_code} — ${selectedBug.title}` : ''} size="xl">
        {selectedBug && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2 items-center">
              <Badge tone={statusTone(selectedBug.status)}>{statusLabel(selectedBug.status)}</Badge>
              <Badge tone={statusTone(selectedBug.severity)}>Severity: {statusLabel(selectedBug.severity)}</Badge>
              <Badge tone="neutral">{selectedBug.module}</Badge>
              {selectedBug.screenshot_path && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getPrivateSignedUrl(STORAGE_BUCKETS.BUG_EVIDENCE, selectedBug.screenshot_path!)
                    if (url) window.open(url, '_blank', 'noopener')
                  }}
                  className="text-brand-600 font-medium hover:underline cursor-pointer"
                >
                  View Evidence
                </button>
              )}
            </div>

            <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-200 space-y-3">
              <div>
                <p className="font-semibold text-slate-800">Description</p>
                <p className="mt-1 whitespace-pre-wrap text-slate-700 leading-relaxed">
                  {selectedBug.description || '—'}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-200/80">
                <div>
                  <p className="font-semibold text-slate-800">Steps to Reproduce</p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-600">{selectedBug.steps_to_reproduce}</p>
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="font-semibold text-slate-800">Expected</p>
                    <p className="text-slate-600">{selectedBug.expected_result}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">Actual</p>
                    <p className="text-slate-600">{selectedBug.actual_result}</p>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 pt-2 border-t border-slate-200/80 text-[11px] text-slate-500">
                <span><strong className="text-slate-700">Reported by:</strong> {dirMap.get(selectedBug.reported_by) ?? 'Member'}</span>
                <span><strong className="text-slate-700">Reported:</strong> {formatRelativeDateTime(selectedBug.reported_at)}</span>
                {selectedBug.browser && <span><strong className="text-slate-700">Browser:</strong> {selectedBug.browser}</span>}
                {selectedBug.operating_system && <span><strong className="text-slate-700">OS / Device:</strong> {selectedBug.operating_system}</span>}
                {selectedBug.device && <span><strong className="text-slate-700">Device:</strong> {selectedBug.device}</span>}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 space-y-3">
              {isAdmin && (
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Assigned Developer</label>
                  <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs">
                    <option value="">Unassigned</option>
                    {directory.map((m) => <option key={m.id} value={m.id}>{m.full_name} ({m.role})</option>)}
                  </select>
                </div>
              )}
              <div className="space-y-1">
                <label className="font-medium text-slate-700">Resolution / Retest Note</label>
                <textarea rows={2} value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              </div>
              <div className="flex flex-wrap gap-2">
                {isAdmin && <Button size="sm" variant="outline" isLoading={saving} onClick={() => void updateBug('assigned')}>Save Assignment</Button>}
                <Button size="sm" variant="outline" isLoading={saving} onClick={() => void updateBug('in_progress')}>In Progress</Button>
                <Button size="sm" isLoading={saving} onClick={() => void updateBug('ready_for_retest')}>Ready for Retest</Button>
                {canCloseBug && (
                  <>
                    <Button size="sm" variant="danger" isLoading={saving} onClick={() => void updateBug('reopened')}>Reopen</Button>
                    <Button size="sm" variant="secondary" isLoading={saving} onClick={() => void updateBug('closed')}>Verify &amp; Close</Button>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900">Comments</h4>
                <div className="max-h-40 overflow-y-auto space-y-2 border border-slate-200 rounded-lg p-3">
                  {comments.length === 0 ? <p className="text-slate-400">No comments yet.</p> : comments.map((c) => (
                    <div key={c.id} className="bg-slate-50 rounded p-2">
                      <p className="font-semibold">{dirMap.get(c.author_id) ?? 'Member'}</p>
                      <p className="text-slate-700">{c.body}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={(e) => void handleComment(e)} className="flex gap-2">
                  <input value={commentBody} onChange={(e) => setCommentBody(e.target.value)} placeholder="Add comment..." className="flex-1 h-8 rounded-lg border border-slate-300 px-2.5 text-xs" />
                  <Button type="submit" size="sm" leftIcon={<Send className="h-3 w-3" />}>Send</Button>
                </form>
              </div>
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900">Status History</h4>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {history.map((h) => (
                    <div key={h.id} className="p-2.5">
                      <p className="font-medium">{h.old_status ?? '—'} → {h.new_status}</p>
                      {h.note && <p className="text-slate-500">{h.note}</p>}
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
