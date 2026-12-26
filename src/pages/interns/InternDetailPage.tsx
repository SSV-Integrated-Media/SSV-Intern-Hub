import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { formatDate } from '@/lib/cn'
import { statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type {
  AttendanceRow,
  BugRow,
  DailyLogRow,
  EvaluationRow,
  ProfileRow,
  ProjectRow,
  TaskRow,
  UserRoleRow,
} from '@/types/database'

export function InternDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [profile, setProfile] = useState<ProfileRow | null>(null)
  const [role, setRole] = useState<string>('intern')
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [logs, setLogs] = useState<DailyLogRow[]>([])
  const [bugs, setBugs] = useState<BugRow[]>([])
  const [attendance, setAttendance] = useState<AttendanceRow[]>([])
  const [evals, setEvals] = useState<EvaluationRow[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    const load = async () => {
      const [pRes, rRes, pmRes, tRes, lRes, bRes, aRes, eRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', id).maybeSingle(),
        supabase.from('user_roles').select('*').eq('user_id', id).maybeSingle(),
        supabase.from('project_members').select('project_id').eq('user_id', id),
        supabase.from('tasks').select('*').eq('assigned_to', id).order('created_at', { ascending: false }),
        supabase.from('daily_logs').select('*').eq('intern_id', id).order('log_date', { ascending: false }).limit(10),
        supabase.from('bugs').select('*').or(`reported_by.eq.${id},assigned_to.eq.${id}`).limit(15),
        supabase.from('attendance_records').select('*').eq('intern_id', id).order('attendance_date', { ascending: false }).limit(14),
        supabase.from('evaluations').select('*').eq('intern_id', id).order('review_date', { ascending: false }),
      ])
      if (!active) return
      const err = pRes.error ?? rRes.error ?? tRes.error
      if (err) {
        setError(err.message)
        return
      }
      setProfile(pRes.data)
      setRole((rRes.data as UserRoleRow | null)?.role ?? 'intern')
      setTasks(tRes.data ?? [])
      setLogs(lRes.data ?? [])
      setBugs(bRes.data ?? [])
      setAttendance(aRes.data ?? [])
      setEvals(eRes.data ?? [])

      const prjIds = (pmRes.data ?? []).map((m) => m.project_id)
      if (prjIds.length > 0) {
        const prjRes = await supabase.from('projects').select('*').in('id', prjIds)
        if (active && prjRes.data) setProjects(prjRes.data)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [id])

  if (error) return <Alert tone="danger" title="Unable to load profile">{error}</Alert>
  if (!profile) return <p className="text-sm text-slate-500">Loading intern profile...</p>

  const activeTasks = tasks.filter((t) => !['approved', 'cancelled'].includes(t.work_status))
  const completedTasks = tasks.filter((t) => t.work_status === 'approved')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link to="/interns" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to team
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-slate-900">{profile.full_name}</h1>
            <Badge tone={statusTone(role)}>{statusLabel(role)}</Badge>
            <Badge tone={statusTone(profile.status)}>{statusLabel(profile.status)}</Badge>
          </div>
          <p className="text-xs text-slate-500">{profile.email} {profile.intern_code ? `· ${profile.intern_code}` : ''}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4">
          <CardHeader title="Personal & Internship Details" />
          <CardContent className="space-y-3 text-xs">
            <div><span className="text-slate-500">Phone:</span> <span className="font-medium text-slate-900">{profile.phone ?? '—'}</span></div>
            <div><span className="text-slate-500">Institution:</span> <span className="font-medium text-slate-900">{profile.institution ?? '—'}</span></div>
            <div><span className="text-slate-500">Degree:</span> <span className="font-medium text-slate-900">{profile.degree ?? '—'}</span></div>
            <div><span className="text-slate-500">Joining Date:</span> <span className="font-medium text-slate-900">{formatDate(profile.joined_at)}</span></div>
            <div><span className="text-slate-500">End Date:</span> <span className="font-medium text-slate-900">{formatDate(profile.internship_end_date)}</span></div>
            <div>
              <span className="text-slate-500 block mb-1">Technical Skills:</span>
              <div className="flex flex-wrap gap-1">
                {(profile.skills ?? []).length === 0 ? '—' : profile.skills.map((s) => <Badge key={s} tone="neutral">{s}</Badge>)}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader title="Assigned Projects" description={`${projects.length} project(s)`} />
          <CardContent className="p-0">
            {projects.length === 0 ? <p className="p-5 text-xs text-slate-500">No projects assigned yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {projects.map((p) => (
                  <li key={p.id} className="px-5 py-3 flex items-center justify-between text-xs">
                    <Link to={`/projects/${p.id}`} className="font-medium text-slate-900 hover:text-brand-600">{p.project_code} · {p.name}</Link>
                    <Badge tone={statusTone(p.status)}>{statusLabel(p.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Current Tasks" description={`${activeTasks.length} active · ${completedTasks.length} completed`} />
          <CardContent className="p-0">
            {tasks.length === 0 ? <p className="p-5 text-xs text-slate-500">No tasks assigned.</p> : (
              <ul className="divide-y divide-slate-100">
                {tasks.slice(0, 8).map((t) => (
                  <li key={t.id} className="px-5 py-2.5 flex items-center justify-between text-xs">
                    <span className="truncate font-medium text-slate-800">{t.task_code} · {t.title}</span>
                    <Badge tone={statusTone(t.work_status)}>{statusLabel(t.work_status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Bug Contributions" description="Reported and assigned bugs." />
          <CardContent className="p-0">
            {bugs.length === 0 ? <p className="p-5 text-xs text-slate-500">No bug activity yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {bugs.slice(0, 8).map((b) => (
                  <li key={b.id} className="px-5 py-2.5 flex items-center justify-between text-xs">
                    <span className="truncate font-medium text-slate-800">{b.bug_code} · {b.title}</span>
                    <Badge tone={statusTone(b.status)}>{statusLabel(b.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Recent Daily Reports" />
          <CardContent className="p-0">
            {logs.length === 0 ? <p className="p-5 text-xs text-slate-500">No daily reports yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <li key={l.id} className="px-5 py-2.5 flex items-center justify-between text-xs">
                    <span className="text-slate-800 truncate">{formatDate(l.log_date)} — {l.summary}</span>
                    <Badge tone={statusTone(l.status)}>{statusLabel(l.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Attendance & Performance History" />
          <CardContent className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {attendance.slice(0, 10).map((a) => (
                <Badge key={a.id} tone={statusTone(a.status)}>{formatDate(a.attendance_date)}: {statusLabel(a.status)}</Badge>
              ))}
              {attendance.length === 0 && <span className="text-slate-500">No attendance marked yet.</span>}
            </div>
            <div className="border-t border-slate-100 pt-3 space-y-1.5">
              {evals.length === 0 ? <p className="text-slate-500">No evaluations recorded yet.</p> : evals.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between">
                  <span className="font-medium text-slate-800">{ev.period_label} ({statusLabel(ev.review_type)})</span>
                  <span className="tabular-nums font-semibold text-brand-700">{ev.overall_score ?? '—'} / 100</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
