import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Bug,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Code2,
  FlaskConical,
  FolderKanban,
  ListChecks,
  NotebookPen,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { StatCard } from '@/components/ui/StatCard'
import { formatRelativeDateTime, getInitials } from '@/lib/cn'
import { statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type {
  AttendanceRow,
  AuditLogRow,
  BugRow,
  ProfileRow,
  ProjectMemberRow,
  ProjectProgressSummaryRow,
  ProjectRow,
  TaskRow,
  UserRoleRow,
} from '@/types/database'

const CHART_COLORS: Record<string, string> = {
  todo: '#64748b',
  in_progress: '#2563eb',
  submitted: '#7c3aed',
  in_review: '#0891b2',
  approved: '#059669',
  rework: '#e11d48',
}

function formatAuditAction(action: string): { label: string; dot: string } {
  const map: Record<string, { label: string; dot: string }> = {
    'project.created': { label: 'Project created', dot: 'bg-emerald-500' },
    'project.updated': { label: 'Project updated', dot: 'bg-sky-500' },
    'project.member_added': { label: 'Team member added', dot: 'bg-indigo-500' },
    'project.member_removed': { label: 'Team member removed', dot: 'bg-slate-400' },
    'task.created': { label: 'Task created', dot: 'bg-brand-600' },
    'task.assigned': { label: 'Task assigned', dot: 'bg-sky-500' },
    'task.approved': { label: 'Task approved', dot: 'bg-emerald-500' },
    'bug.created': { label: 'Bug reported', dot: 'bg-amber-500' },
    'bug.assigned': { label: 'Bug assigned', dot: 'bg-sky-500' },
    'bug.closed': { label: 'Bug verified & closed', dot: 'bg-emerald-500' },
    'role.assigned': { label: 'Role assigned', dot: 'bg-indigo-500' },
    'role.updated': { label: 'Role updated', dot: 'bg-indigo-500' },
    'account.created': { label: 'Account provisioned', dot: 'bg-emerald-500' },
    'account.deactivated': { label: 'Account deactivated', dot: 'bg-rose-500' },
    'account.activated': { label: 'Account activated', dot: 'bg-emerald-500' },
    'leave.approved': { label: 'Leave approved', dot: 'bg-emerald-500' },
    'leave.rejected': { label: 'Leave rejected', dot: 'bg-rose-500' },
    'evaluation.created': { label: 'Evaluation drafted', dot: 'bg-slate-500' },
    'evaluation.published': { label: 'Evaluation published', dot: 'bg-brand-600' },
    'attendance.updated': { label: 'Attendance updated', dot: 'bg-sky-500' },
  }
  return map[action] ?? { label: statusLabel(action.replace(/\./g, ' ')), dot: 'bg-slate-400' }
}

export function AdminDashboardPage() {
  const [profiles, setProfiles] = useState<ProfileRow[]>([])
  const [roles, setRoles] = useState<UserRoleRow[]>([])
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [progressRows, setProgressRows] = useState<ProjectProgressSummaryRow[]>([])
  const [members, setMembers] = useState<ProjectMemberRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [bugs, setBugs] = useState<BugRow[]>([])
  const [todayAttendance, setTodayAttendance] = useState<AttendanceRow[]>([])
  const [recentActivity, setRecentActivity] = useState<AuditLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [projectFilter, setProjectFilter] = useState<string>('all')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const today = new Date().toISOString().slice(0, 10)
      const [pRes, rRes, prjRes, sumRes, memRes, tRes, bRes, attRes, actRes] = await Promise.all([
        supabase.from('profiles').select('*').order('full_name'),
        supabase.from('user_roles').select('*'),
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('project_progress_summary').select('*'),
        supabase.from('project_members').select('*').eq('is_active', true),
        supabase.from('tasks').select('*'),
        supabase.from('bugs').select('*'),
        supabase.from('attendance_records').select('*').eq('attendance_date', today),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(8),
      ])

      const firstErr =
        pRes.error ?? rRes.error ?? prjRes.error ?? sumRes.error ?? memRes.error ?? tRes.error ?? bRes.error ?? attRes.error ?? actRes.error
      if (firstErr) {
        setError(firstErr.message)
        return
      }
      setProfiles(pRes.data ?? [])
      setRoles(rRes.data ?? [])
      setProjects(prjRes.data ?? [])
      setProgressRows(sumRes.data ?? [])
      setMembers(memRes.data ?? [])
      setTasks(tRes.data ?? [])
      setBugs(bRes.data ?? [])
      setTodayAttendance(attRes.data ?? [])
      setRecentActivity(actRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const roleMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of roles) m.set(r.user_id, r.role)
    return m
  }, [roles])

  const filteredTasks = useMemo(
    () => (projectFilter === 'all' ? tasks : tasks.filter((t) => t.project_id === projectFilter)),
    [tasks, projectFilter]
  )

  const filteredBugs = useMemo(
    () => (projectFilter === 'all' ? bugs : bugs.filter((b) => b.project_id === projectFilter)),
    [bugs, projectFilter]
  )

  const kpis = useMemo(() => {
    const activeInternProfiles = profiles.filter(
      (p) => p.status === 'active' && ['developer', 'tester', 'intern'].includes(roleMap.get(p.id) ?? '')
    )
    const devs = activeInternProfiles.filter((p) => roleMap.get(p.id) === 'developer').length
    const testers = activeInternProfiles.filter((p) => roleMap.get(p.id) === 'tester').length
    const activeProjects = projects.filter((p) => p.status === 'active').length
    const now = Date.now()
    const totalTasks = filteredTasks.filter((t) => t.work_status !== 'cancelled').length
    const pendingTasks = filteredTasks.filter((t) => t.work_status === 'todo').length
    const inProgressTasks = filteredTasks.filter((t) => t.work_status === 'in_progress').length
    const awaitingApproval = filteredTasks.filter((t) => t.work_status === 'submitted' || t.work_status === 'in_review').length
    const approvedTasks = filteredTasks.filter((t) => t.work_status === 'approved').length
    const reworkTasks = filteredTasks.filter((t) => t.work_status === 'rework').length
    const overdueTasks = filteredTasks.filter(
      (t) =>
        t.due_at &&
        new Date(t.due_at).getTime() < now &&
        !['approved', 'cancelled'].includes(t.work_status)
    ).length
    const openBugs = filteredBugs.filter((b) => !['closed', 'rejected'].includes(b.status)).length
    const presentToday = todayAttendance.filter((a) => ['present', 'half_day'].includes(a.status)).length
    const completionPct = totalTasks > 0 ? Math.round((approvedTasks / totalTasks) * 100) : 0
    return {
      activeInterns: activeInternProfiles.length,
      devs,
      testers,
      activeProjects,
      totalTasks,
      pendingTasks,
      inProgressTasks,
      awaitingApproval,
      approvedTasks,
      reworkTasks,
      overdueTasks,
      openBugs,
      presentToday,
      completionPct,
    }
  }, [profiles, roleMap, projects, filteredTasks, filteredBugs, todayAttendance])

  const taskChartData = useMemo(
    () =>
      (['todo', 'in_progress', 'submitted', 'in_review', 'approved', 'rework'] as const).map((status) => ({
        status,
        label: statusLabel(status),
        count: filteredTasks.filter((t) => t.work_status === status).length,
      })),
    [filteredTasks]
  )

  const internOverview = useMemo(() => {
    return profiles
      .filter((p) => ['developer', 'tester', 'intern'].includes(roleMap.get(p.id) ?? ''))
      .map((p) => {
        const userProjCount = new Set(members.filter((m) => m.user_id === p.id).map((m) => m.project_id)).size
        const activeTasks = filteredTasks.filter(
          (t) => t.assigned_to === p.id && ['todo', 'in_progress', 'submitted', 'in_review', 'rework'].includes(t.work_status)
        ).length
        const completedTasks = filteredTasks.filter((t) => t.assigned_to === p.id && t.work_status === 'approved').length
        return {
          id: p.id,
          name: p.full_name,
          role: roleMap.get(p.id) ?? 'intern',
          projects: userProjCount,
          activeTasks,
          completedTasks,
          workload: activeTasks === 0 ? 'Light' : activeTasks <= 3 ? 'Balanced' : 'Heavy',
        }
      })
  }, [profiles, roleMap, members, filteredTasks])

  const progressMap = useMemo(() => {
    const m = new Map<string, ProjectProgressSummaryRow>()
    for (const s of progressRows) m.set(s.project_id, s)
    return m
  }, [progressRows])

  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date())

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Calendar className="h-3.5 w-3.5 text-brand-600" />
            {todayLabel}
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900">
            Executive Overview
          </h1>
          <p className="text-sm text-slate-500">
            Real-time operational snapshot across teams, projects, QA quality, and attendance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter dashboard by project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:border-brand-600 focus:outline-none"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.project_code} · {p.name}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            isLoading={loading}
            onClick={() => void load()}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white border border-slate-200/80 p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Quick Actions
        </span>
        <Link to="/interns">
          <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />}>
            Add Intern
          </Button>
        </Link>
        <Link to="/projects">
          <Button size="sm" variant="outline" leftIcon={<FolderKanban className="h-3.5 w-3.5" />}>
            New Project
          </Button>
        </Link>
        <Link to="/tasks">
          <Button size="sm" variant="outline" leftIcon={<ListChecks className="h-3.5 w-3.5" />}>
            Assign Task
          </Button>
        </Link>
        <Link to="/bugs">
          <Button size="sm" variant="outline" leftIcon={<Bug className="h-3.5 w-3.5" />}>
            Bug Tracker
          </Button>
        </Link>
        <Link to="/daily-reports">
          <Button size="sm" variant="outline" leftIcon={<NotebookPen className="h-3.5 w-3.5" />}>
            Daily Reports
          </Button>
        </Link>
      </div>

      {error && <Alert tone="danger" title="Dashboard error">{error}</Alert>}

      {/* Primary KPIs: Team, Projects & Health */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <StatCard label="Active Interns" value={kpis.activeInterns} icon={<Users className="h-4 w-4" />} tone="brand" />
        <StatCard label="Developers" value={kpis.devs} icon={<Code2 className="h-4 w-4" />} tone="slate" />
        <StatCard label="QA Testers" value={kpis.testers} icon={<FlaskConical className="h-4 w-4" />} tone="amber" />
        <StatCard label="Active Projects" value={kpis.activeProjects} icon={<FolderKanban className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Open Bugs" value={kpis.openBugs} icon={<Bug className="h-4 w-4" />} tone="rose" />
        <StatCard label="Present Today" value={kpis.presentToday} icon={<CalendarCheck2 className="h-4 w-4" />} tone="emerald" />
      </div>

      {/* Secondary KPIs: Task Pipeline */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <StatCard label="Total Tasks" value={kpis.totalTasks} icon={<ListChecks className="h-4 w-4" />} tone="slate" />
        <StatCard label="To Do" value={kpis.pendingTasks} icon={<Clock className="h-4 w-4" />} tone="slate" />
        <StatCard label="In Progress" value={kpis.inProgressTasks} icon={<ListChecks className="h-4 w-4" />} tone="brand" />
        <StatCard label="In Review" value={kpis.awaitingApproval} icon={<Clock className="h-4 w-4" />} tone="amber" />
        <StatCard label="Approved" value={kpis.approvedTasks} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Overdue" value={kpis.overdueTasks} icon={<AlertTriangle className="h-4 w-4" />} tone={kpis.overdueTasks > 0 ? 'rose' : 'slate'} />
      </div>

      {/* Task Analytics + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Task Pipeline Analytics"
            description="Distribution of active tasks across workflow stages."
            action={
              <div className="flex items-center gap-2">
                <Badge tone="success">{kpis.completionPct}% Completed</Badge>
                {kpis.reworkTasks > 0 && <Badge tone="danger">{kpis.reworkTasks} Rework</Badge>}
              </div>
            }
          />
          <CardContent className="h-72 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={taskChartData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }} barCategoryGap="24%">
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748b', fontWeight: 500 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" name="Tasks" radius={[8, 8, 0, 0]} maxBarSize={56}>
                  {taskChartData.map((entry) => (
                    <Cell key={entry.status} fill={CHART_COLORS[entry.status] ?? '#4f46e5'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Recent Activity"
            description="Latest audited team, task, and QA events."
            action={
              <Link to="/admin/security" className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-600 hover:underline">
                View log <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <CardContent className="p-0 max-h-72 overflow-y-auto">
            {recentActivity.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">No recent activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentActivity.map((log) => {
                  const meta = formatAuditAction(log.action)
                  const detail =
                    (log.new_values?.title as string | undefined) ??
                    (log.new_values?.name as string | undefined) ??
                    (log.new_values?.project_code as string | undefined) ??
                    (log.new_values?.bug_code as string | undefined) ??
                    (log.new_values?.task_code as string | undefined) ??
                    (log.new_values?.email as string | undefined) ??
                    (log.new_values?.new_role ? `Role: ${log.new_values.new_role}` : null) ??
                    statusLabel(log.entity_type.replace(/_/g, ' '))
                  return (
                    <li key={log.id} className="px-5 py-3 flex items-start gap-3 hover:bg-slate-50/70 transition-colors">
                      <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${meta.dot}`} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900">{meta.label}</p>
                        <p className="text-[11px] text-slate-500 truncate">{detail}</p>
                      </div>
                      <span className="text-[10px] text-slate-400 whitespace-nowrap tabular-nums pt-0.5">
                        {formatRelativeDateTime(log.created_at)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Intern Overview + Project Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-6">
          <CardHeader
            title="Team Workload"
            description="Active vs completed tasks across developers and QA testers."
            action={
              <Link to="/interns" className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-600 hover:underline">
                Manage <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <CardContent className="p-0 overflow-x-auto">
            {internOverview.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">No interns added yet</p>
                <p className="text-xs text-slate-500">Provision your developers and QA testers to track workload here.</p>
                <Link to="/interns" className="inline-block pt-1">
                  <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />}>Add Intern</Button>
                </Link>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-100 text-[11px] text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="px-5 py-2.5">Member</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Projects</th>
                    <th className="px-3 py-2.5">Active</th>
                    <th className="px-3 py-2.5">Done</th>
                    <th className="px-5 py-2.5 text-right">Load</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {internOverview.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3">
                        <Link to={`/interns/${row.id}`} className="flex items-center gap-2.5 font-semibold text-slate-900 hover:text-brand-600">
                          <span className="h-7 w-7 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-[10px] font-bold shrink-0">
                            {getInitials(row.name)}
                          </span>
                          <span className="truncate">{row.name}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-3"><Badge tone={statusTone(row.role)}>{statusLabel(row.role)}</Badge></td>
                      <td className="px-3 py-3 tabular-nums font-medium text-slate-700">{row.projects}</td>
                      <td className="px-3 py-3 tabular-nums font-medium text-slate-700">{row.activeTasks}</td>
                      <td className="px-3 py-3 tabular-nums font-medium text-emerald-700">{row.completedTasks}</td>
                      <td className="px-5 py-3 text-right">
                        <Badge tone={row.workload === 'Heavy' ? 'danger' : row.workload === 'Balanced' ? 'success' : 'neutral'}>
                          {row.workload}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-6">
          <CardHeader
            title="Project Delivery"
            description="Completion percentage calculated from approved tasks."
            action={
              <Link to="/projects" className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-600 hover:underline">
                View all <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <CardContent className="p-0 overflow-x-auto">
            {projects.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">No projects yet</p>
                <p className="text-xs text-slate-500">Create your first project to allocate team members and milestones.</p>
                <Link to="/projects" className="inline-block pt-1">
                  <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />}>New Project</Button>
                </Link>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-100 text-[11px] text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="px-5 py-2.5">Project</th>
                    <th className="px-3 py-2.5">Team</th>
                    <th className="px-3 py-2.5">Progress</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-5 py-2.5 text-right">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {projects.slice(0, 8).map((prj) => {
                    const summary = progressMap.get(prj.id)
                    const pct = Number(summary?.progress_pct ?? 0)
                    const teamCount = members.filter((m) => m.project_id === prj.id).length
                    return (
                      <tr key={prj.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-5 py-3">
                          <Link to={`/projects/${prj.id}`} className="font-semibold text-slate-900 hover:text-brand-600 block truncate max-w-44">
                            {prj.name}
                          </Link>
                          <p className="text-[10px] text-slate-400 font-mono">{prj.project_code}</p>
                        </td>
                        <td className="px-3 py-3 tabular-nums font-medium text-slate-700">{teamCount}</td>
                        <td className="px-3 py-3 min-w-28">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-brand-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="tabular-nums text-[11px] font-semibold text-slate-700 w-9 text-right">{pct}%</span>
                          </div>
                        </td>
                        <td className="px-3 py-3"><Badge tone={statusTone(prj.status)}>{statusLabel(prj.status)}</Badge></td>
                        <td className="px-5 py-3 text-right text-slate-500 whitespace-nowrap tabular-nums">{prj.target_date ?? '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
