import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bug, CheckCircle2, Clock, FolderKanban, ListChecks, RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { StatCard } from '@/components/ui/StatCard'
import { useAuth } from '@/context/AuthContext'
import { statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type { BugRow, ProjectRow, TaskRow } from '@/types/database'

export function DeveloperDashboardPage() {
  const { user, profile } = useAuth()
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [bugs, setBugs] = useState<BugRow[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let active = true
    const load = async () => {
      const [prjRes, tRes, bRes] = await Promise.all([
        supabase.from('projects').select('*').order('name'),
        supabase.from('tasks').select('*').eq('assigned_to', user.id).order('due_at', { ascending: true }),
        supabase.from('bugs').select('*').eq('assigned_to', user.id).order('created_at', { ascending: false }),
      ])
      if (!active) return
      const err = prjRes.error ?? tRes.error ?? bRes.error
      if (err) {
        setError(err.message)
        return
      }
      setProjects(prjRes.data ?? [])
      setTasks(tRes.data ?? [])
      setBugs(bRes.data ?? [])
    }
    void load()
    return () => {
      active = false
    }
  }, [user])

  const pending = tasks.filter((t) => t.work_status === 'todo').length
  const inProgress = tasks.filter((t) => t.work_status === 'in_progress').length
  const submitted = tasks.filter((t) => ['submitted', 'in_review'].includes(t.work_status)).length
  const approved = tasks.filter((t) => t.work_status === 'approved').length
  const rework = tasks.filter((t) => t.work_status === 'rework').length
  const openBugs = bugs.filter((b) => !['closed', 'rejected'].includes(b.status)).length
  const retestBugs = bugs.filter((b) => b.status === 'ready_for_retest').length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Developer Dashboard
            </h1>
            <Badge tone="info">{profile?.full_name ?? 'Developer'}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Track assigned builds, submit deliverables for review, and fix assigned QA bugs.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/tasks" className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-700">
            My Tasks <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link to="/bugs" className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            Assigned Bugs
          </Link>
        </div>
      </div>

      {error && <Alert tone="danger" title="Could not load dashboard">{error}</Alert>}

      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-4 gap-3">
        <StatCard label="Assigned Projects" value={projects.length} icon={<FolderKanban className="h-4 w-4" />} tone="brand" />
        <StatCard label="Pending Tasks" value={pending} icon={<Clock className="h-4 w-4" />} tone="slate" />
        <StatCard label="In Progress" value={inProgress} icon={<ListChecks className="h-4 w-4" />} tone="brand" />
        <StatCard label="Submitted / Review" value={submitted} icon={<Clock className="h-4 w-4" />} tone="amber" />
        <StatCard label="Approved Tasks" value={approved} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Rework Required" value={rework} icon={<RotateCcw className="h-4 w-4" />} tone="amber" />
        <StatCard label="Assigned Bugs" value={openBugs} icon={<Bug className="h-4 w-4" />} tone="amber" />
        <StatCard label="Awaiting Retest" value={retestBugs} icon={<CheckCircle2 className="h-4 w-4" />} tone="slate" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Active Development Tasks" description="Tasks currently assigned to you." action={<Link to="/tasks" className="text-xs font-medium text-brand-600 hover:underline">Open Tasks</Link>} />
          <CardContent className="p-0">
            {tasks.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No tasks assigned yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {tasks.slice(0, 6).map((t) => (
                  <li key={t.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{t.title}</p>
                      <p className="text-[11px] text-slate-500">{t.task_code} · {t.category} · {t.progress_pct}%</p>
                    </div>
                    <Badge tone={statusTone(t.work_status)}>{statusLabel(t.work_status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Assigned Bug Reports" description="Mark fixes as Ready for Retest once resolved." action={<Link to="/bugs" className="text-xs font-medium text-brand-600 hover:underline">Open Bugs</Link>} />
          <CardContent className="p-0">
            {bugs.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No bugs currently assigned to you.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {bugs.slice(0, 6).map((b) => (
                  <li key={b.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{b.title}</p>
                      <p className="text-[11px] text-slate-500">{b.bug_code} · {b.module} · Severity: {statusLabel(b.severity)}</p>
                    </div>
                    <Badge tone={statusTone(b.status)}>{statusLabel(b.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
