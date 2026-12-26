import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { FolderKanban, Plus, RefreshCw, Search } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { BUG_SEVERITIES, PROJECT_STATUSES, statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type { BugSeverity, ProjectProgressSummaryRow, ProjectRow, ProjectStatus, TeamMemberDirectoryRow } from '@/types/database'

export function ProjectsPage() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [summaries, setSummaries] = useState<ProjectProgressSummaryRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const [form, setForm] = useState({
    name: '',
    description: '',
    start_date: new Date().toISOString().slice(0, 10),
    target_date: '',
    manager_id: '',
    priority: 'medium' as BugSeverity,
    status: 'planned' as ProjectStatus,
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [pRes, sRes, dRes] = await Promise.all([
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('project_progress_summary').select('*'),
        supabase.rpc('get_team_directory'),
      ])
      const err = pRes.error ?? sRes.error
      if (err) {
        setError(err.message)
        return
      }
      setProjects(pRes.data ?? [])
      setSummaries(sRes.data ?? [])
      setDirectory(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const summaryMap = useMemo(() => {
    const m = new Map<string, ProjectProgressSummaryRow>()
    for (const s of summaries) m.set(s.project_id, s)
    return m
  }, [summaries])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (!q) return true
      return p.name.toLowerCase().includes(q) || p.project_code.toLowerCase().includes(q)
    })
  }, [projects, search, statusFilter])

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    setError(null)
    try {
      const { error: iErr } = await supabase.from('projects').insert({
        name: form.name.trim(),
        description: form.description.trim() || null,
        start_date: form.start_date,
        target_date: form.target_date || null,
        manager_id: form.manager_id || user.id,
        priority: form.priority,
        status: form.status,
        created_by: user.id,
      })
      if (iErr) {
        setError(iErr.message)
        return
      }
      setFeedback(`Project "${form.name}" created.`)
      setModalOpen(false)
      setForm({
        name: '',
        description: '',
        start_date: new Date().toISOString().slice(0, 10),
        target_date: '',
        manager_id: '',
        priority: 'medium',
        status: 'planned',
      })
      await load()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Projects</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage delivery projects, milestones, team allocations, and live task-derived progress.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>
            Refresh
          </Button>
          {isAdmin && (
            <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setModalOpen(true)}>
              New Project
            </Button>
          )}
        </div>
      </div>

      {error && <Alert tone="danger" title="Error">{error}</Alert>}
      {feedback && <Alert tone="success" title="Saved">{feedback}</Alert>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-56 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search project name or code..." className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700">
          <option value="all">All Statuses</option>
          {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <Card><CardContent><EmptyState icon={<FolderKanban className="h-6 w-6" />} title="No projects found" description={isAdmin ? 'Create your first SSV project to assign developers and testers.' : 'Projects assigned to you will appear here.'} /></CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((p) => {
            const sum = summaryMap.get(p.id)
            const pct = Number(sum?.progress_pct ?? 0)
            return (
              <Link key={p.id} to={`/projects/${p.id}`} className="group">
                <Card className="h-full hover:border-brand-300 transition-colors">
                  <CardContent className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono text-slate-500">{p.project_code}</p>
                        <h3 className="text-base font-semibold text-slate-900 group-hover:text-brand-700 truncate">{p.name}</h3>
                      </div>
                      <Badge tone={statusTone(p.status)}>{statusLabel(p.status)}</Badge>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2 min-h-8">{p.description ?? 'No description provided.'}</p>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Task Progress</span>
                        <span className="font-semibold text-slate-900 tabular-nums">{pct}% ({sum?.approved_tasks ?? 0}/{sum?.total_tasks ?? 0})</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-brand-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                      <Badge tone={statusTone(p.priority)}>{statusLabel(p.priority)} Priority</Badge>
                      <span>Target: {formatDate(p.target_date)}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create New Project">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <Input label="Project Name *" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="SSV Client Portal v2" />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Description</label>
            <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Start Date *" type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            <Input label="Target Completion Date" type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Project Manager</label>
              <select value={form.manager_id} onChange={(e) => setForm({ ...form, manager_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Default (Me)</option>
                {directory.map((m) => <option key={m.id} value={m.id}>{m.full_name} ({m.role})</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as BugSeverity })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                {BUG_SEVERITIES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" isLoading={saving}>Create Project</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
