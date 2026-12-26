import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { StatCard } from '@/components/ui/StatCard'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { PROJECT_STATUSES, statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type {
  BugRow,
  ProjectMemberRole,
  ProjectMemberRow,
  ProjectMilestoneRow,
  ProjectRow,
  ProjectStatus,
  TaskRow,
  TeamMemberDirectoryRow,
  TestCaseRow,
} from '@/types/database'

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'

  const [project, setProject] = useState<ProjectRow | null>(null)
  const [members, setMembers] = useState<ProjectMemberRow[]>([])
  const [milestones, setMilestones] = useState<ProjectMilestoneRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [bugs, setBugs] = useState<BugRow[]>([])
  const [cases, setCases] = useState<TestCaseRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [newMemberId, setNewMemberId] = useState('')
  const [newMemberRole, setNewMemberRole] = useState<ProjectMemberRole>('developer')
  const [msTitle, setMsTitle] = useState('')
  const [msDue, setMsDue] = useState('')

  const load = useCallback(async () => {
    if (!id) return
    setError(null)
    const [pRes, mRes, msRes, tRes, bRes, tcRes, dRes] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).maybeSingle(),
      supabase.from('project_members').select('*').eq('project_id', id),
      supabase.from('project_milestones').select('*').eq('project_id', id).order('due_date'),
      supabase.from('tasks').select('*').eq('project_id', id).order('created_at', { ascending: false }),
      supabase.from('bugs').select('*').eq('project_id', id).order('created_at', { ascending: false }),
      supabase.from('test_cases').select('*').eq('project_id', id),
      supabase.rpc('get_team_directory'),
    ])
    const err = pRes.error ?? mRes.error ?? msRes.error ?? tRes.error ?? bRes.error ?? tcRes.error
    if (err) {
      setError(err.message)
      return
    }
    setProject(pRes.data)
    setMembers(mRes.data ?? [])
    setMilestones(msRes.data ?? [])
    setTasks(tRes.data ?? [])
    setBugs(bRes.data ?? [])
    setCases(tcRes.data ?? [])
    setDirectory(dRes.data ?? [])
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const dirMap = useMemo(() => {
    const m = new Map<string, TeamMemberDirectoryRow>()
    for (const d of directory) m.set(d.id, d)
    return m
  }, [directory])

  const activeTasks = tasks.filter((t) => t.work_status !== 'cancelled')
  const approvedCount = activeTasks.filter((t) => t.work_status === 'approved').length
  const progressPct = activeTasks.length === 0 ? 0 : Math.round((approvedCount / activeTasks.length) * 100)
  const openBugs = bugs.filter((b) => !['closed', 'rejected'].includes(b.status)).length
  const passedCases = cases.filter((c) => c.latest_status === 'passed').length
  const passRate = cases.length === 0 ? 0 : Math.round((passedCases / cases.length) * 100)

  const handleStatusChange = async (status: ProjectStatus) => {
    if (!id) return
    const { error: uErr } = await supabase.from('projects').update({ status }).eq('id', id)
    if (uErr) return setError(uErr.message)
    setFeedback(`Project status updated to ${statusLabel(status)}.`)
    await load()
  }

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault()
    if (!id || !newMemberId || !user) return
    setError(null)
    const { error: iErr } = await supabase.from('project_members').upsert(
      { project_id: id, user_id: newMemberId, project_role: newMemberRole, is_active: true, assigned_by: user.id },
      { onConflict: 'project_id,user_id' }
    )
    if (iErr) return setError(iErr.message)
    setNewMemberId('')
    setFeedback('Team member assigned to project.')
    await load()
  }

  const handleRemoveMember = async (memberId: string) => {
    const { error: dErr } = await supabase.from('project_members').delete().eq('id', memberId)
    if (dErr) return setError(dErr.message)
    await load()
  }

  const handleAddMilestone = async (e: FormEvent) => {
    e.preventDefault()
    if (!id || !msTitle.trim() || !user) return
    const { error: iErr } = await supabase.from('project_milestones').insert({
      project_id: id,
      title: msTitle.trim(),
      due_date: msDue || null,
      status: 'planned',
      created_by: user.id,
    })
    if (iErr) return setError(iErr.message)
    setMsTitle('')
    setMsDue('')
    await load()
  }

  if (error && !project) return <Alert tone="danger" title="Error">{error}</Alert>
  if (!project) return <p className="text-sm text-slate-500">Loading project...</p>

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link to="/projects" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to projects
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-slate-500">{project.project_code}</span>
            <h1 className="text-2xl font-semibold text-slate-900">{project.name}</h1>
            <Badge tone={statusTone(project.status)}>{statusLabel(project.status)}</Badge>
          </div>
          <p className="text-sm text-slate-500 max-w-2xl">{project.description ?? 'No description.'}</p>
        </div>

        {isAdmin && (
          <select
            aria-label="Update project status"
            value={project.status}
            onChange={(e) => void handleStatusChange(e.target.value as ProjectStatus)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800"
          >
            {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
        )}
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Progress" value={`${progressPct}%`} hint={`${approvedCount}/${activeTasks.length} tasks approved`} icon={<span className="text-xs font-bold">%</span>} tone="brand" />
        <StatCard label="Team Size" value={members.length} hint="Developers & testers" icon={<span className="text-xs font-bold">T</span>} tone="slate" />
        <StatCard label="Open Bugs" value={openBugs} hint={`${bugs.length} total bugs`} icon={<span className="text-xs font-bold">B</span>} tone="amber" />
        <StatCard label="QA Pass Rate" value={`${passRate}%`} hint={`${passedCases}/${cases.length} cases passed`} icon={<span className="text-xs font-bold">QA</span>} tone="emerald" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Team Allocation */}
        <Card className="lg:col-span-5">
          <CardHeader title="Team Members" description="Allocate developers and testers." />
          <CardContent className="space-y-4">
            {isAdmin && (
              <form onSubmit={(e) => void handleAddMember(e)} className="flex flex-wrap gap-2">
                <select required value={newMemberId} onChange={(e) => setNewMemberId(e.target.value)} className="flex-1 min-w-36 h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs">
                  <option value="">Select member...</option>
                  {directory.map((m) => (
                    <option key={m.id} value={m.id}>{m.full_name} ({m.role})</option>
                  ))}
                </select>
                <select value={newMemberRole} onChange={(e) => setNewMemberRole(e.target.value as ProjectMemberRole)} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs">
                  <option value="developer">Developer</option>
                  <option value="tester">Tester</option>
                  <option value="lead">Lead</option>
                  <option value="manager">Manager</option>
                </select>
                <Button type="submit" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />}>Add</Button>
              </form>
            )}

            <ul className="divide-y divide-slate-100">
              {members.length === 0 ? (
                <li className="py-3 text-xs text-slate-500">No members assigned yet.</li>
              ) : (
                members.map((m) => {
                  const info = dirMap.get(m.user_id)
                  return (
                    <li key={m.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{info?.full_name ?? m.user_id}</p>
                        <p className="text-[11px] text-slate-500 capitalize">{m.project_role}</p>
                      </div>
                      {isAdmin && (
                        <button type="button" onClick={() => void handleRemoveMember(m.id)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer" title="Remove member">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  )
                })
              )}
            </ul>
          </CardContent>
        </Card>

        {/* Milestones */}
        <Card className="lg:col-span-7">
          <CardHeader title="Milestones" description="Key delivery checkpoints." />
          <CardContent className="space-y-4">
            {isAdmin && (
              <form onSubmit={(e) => void handleAddMilestone(e)} className="flex flex-wrap gap-2">
                <Input placeholder="Milestone title" value={msTitle} onChange={(e) => setMsTitle(e.target.value)} className="h-9 text-xs" />
                <Input type="date" value={msDue} onChange={(e) => setMsDue(e.target.value)} className="h-9 text-xs" />
                <Button type="submit" size="sm">Add Milestone</Button>
              </form>
            )}
            <ul className="divide-y divide-slate-100">
              {milestones.length === 0 ? (
                <li className="py-3 text-xs text-slate-500">No milestones yet.</li>
              ) : milestones.map((ms) => (
                <li key={ms.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{ms.title}</p>
                    <p className="text-[11px] text-slate-500">Due: {formatDate(ms.due_date)}</p>
                  </div>
                  <Badge tone={statusTone(ms.status)}>{statusLabel(ms.status)}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Tasks + Bugs linked to project */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Project Tasks" description={`${tasks.length} task(s)`} action={<Link to="/tasks" className="text-xs font-medium text-brand-600 hover:underline">Manage Tasks</Link>} />
          <CardContent className="p-0">
            {tasks.length === 0 ? <p className="p-5 text-xs text-slate-500">No tasks created for this project yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {tasks.slice(0, 8).map((t) => (
                  <li key={t.id} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-800">{t.task_code} · {t.title}</span>
                    <Badge tone={statusTone(t.work_status)}>{statusLabel(t.work_status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Project Bugs" description={`${openBugs} open / ${bugs.length} total`} action={<Link to="/bugs" className="text-xs font-medium text-brand-600 hover:underline">Open Tracker</Link>} />
          <CardContent className="p-0">
            {bugs.length === 0 ? <p className="p-5 text-xs text-slate-500">No bugs reported for this project yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {bugs.slice(0, 8).map((b) => (
                  <li key={b.id} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-800">{b.bug_code} · {b.title}</span>
                    <div className="flex gap-1.5 shrink-0">
                      <Badge tone={statusTone(b.severity)}>{statusLabel(b.severity)}</Badge>
                      <Badge tone={statusTone(b.status)}>{statusLabel(b.status)}</Badge>
                    </div>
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
