import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Printer, RefreshCw } from 'lucide-react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { downloadCsv, statusLabel } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type {
  AttendanceRow,
  BugRow,
  EvaluationRow,
  ProjectProgressSummaryRow,
  TaskRow,
  TeamMemberDirectoryRow,
  TestCaseRow,
} from '@/types/database'

type Tab = 'projects' | 'developers' | 'testers' | 'attendance' | 'performance'

export function ReportsAnalyticsPage() {
  const [tab, setTab] = useState<Tab>('projects')
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [summaries, setSummaries] = useState<ProjectProgressSummaryRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [bugs, setBugs] = useState<BugRow[]>([])
  const [cases, setCases] = useState<TestCaseRow[]>([])
  const [attendance, setAttendance] = useState<AttendanceRow[]>([])
  const [evals, setEvals] = useState<EvaluationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [dRes, sRes, tRes, bRes, tcRes, aRes, eRes] = await Promise.all([
        supabase.rpc('get_team_directory'),
        supabase.from('project_progress_summary').select('*'),
        supabase.from('tasks').select('*'),
        supabase.from('bugs').select('*'),
        supabase.from('test_cases').select('*'),
        supabase.from('attendance_records').select('*'),
        supabase.from('evaluations').select('*'),
      ])
      const err = sRes.error ?? tRes.error ?? bRes.error ?? tcRes.error ?? aRes.error ?? eRes.error
      if (err) return setError(err.message)
      setDirectory(dRes.data ?? [])
      setSummaries(sRes.data ?? [])
      setTasks(tRes.data ?? [])
      setBugs(bRes.data ?? [])
      setCases(tcRes.data ?? [])
      setAttendance(aRes.data ?? [])
      setEvals(eRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const devRows = useMemo(
    () =>
      directory
        .filter((d) => d.role === 'developer' || d.role === 'intern')
        .map((d) => ({
          name: d.full_name,
          assigned: tasks.filter((t) => t.assigned_to === d.id).length,
          approved: tasks.filter((t) => t.assigned_to === d.id && t.work_status === 'approved').length,
          rework: tasks.filter((t) => t.assigned_to === d.id && t.work_status === 'rework').length,
          bugsFixed: bugs.filter((b) => b.assigned_to === d.id && b.status === 'closed').length,
        })),
    [directory, tasks, bugs]
  )

  const testerRows = useMemo(
    () =>
      directory
        .filter((d) => d.role === 'tester')
        .map((d) => ({
          name: d.full_name,
          casesAssigned: cases.filter((c) => c.assigned_tester_id === d.id).length,
          passed: cases.filter((c) => c.assigned_tester_id === d.id && c.latest_status === 'passed').length,
          failed: cases.filter((c) => c.assigned_tester_id === d.id && c.latest_status === 'failed').length,
          bugsReported: bugs.filter((b) => b.reported_by === d.id).length,
          bugsClosed: bugs.filter((b) => b.closed_by === d.id).length,
        })),
    [directory, cases, bugs]
  )

  const attendanceRows = useMemo(
    () =>
      directory
        .filter((d) => ['developer', 'tester', 'intern'].includes(d.role ?? ''))
        .map((d) => {
          const mine = attendance.filter((a) => a.intern_id === d.id)
          return {
            name: d.full_name,
            role: d.role ?? 'intern',
            present: mine.filter((a) => a.status === 'present').length,
            halfDay: mine.filter((a) => a.status === 'half_day').length,
            leave: mine.filter((a) => a.status === 'leave').length,
            absent: mine.filter((a) => a.status === 'absent').length,
          }
        }),
    [directory, attendance]
  )

  const handleExportCsv = () => {
    if (tab === 'projects') {
      downloadCsv(
        'ssv-project-reports.csv',
        ['Code', 'Project', 'Status', 'Total Tasks', 'Approved', 'In Progress', 'Review', 'Overdue', 'Progress %'],
        summaries.map((s) => [s.project_code, s.name, s.status, s.total_tasks, s.approved_tasks, s.in_progress_tasks, s.review_tasks, s.overdue_tasks, s.progress_pct])
      )
    } else if (tab === 'developers') {
      downloadCsv('ssv-developer-reports.csv', ['Developer', 'Assigned Tasks', 'Approved', 'Rework', 'Bugs Fixed'], devRows.map((r) => [r.name, r.assigned, r.approved, r.rework, r.bugsFixed]))
    } else if (tab === 'testers') {
      downloadCsv('ssv-tester-reports.csv', ['Tester', 'Cases Assigned', 'Passed', 'Failed', 'Bugs Reported', 'Bugs Closed'], testerRows.map((r) => [r.name, r.casesAssigned, r.passed, r.failed, r.bugsReported, r.bugsClosed]))
    } else if (tab === 'attendance') {
      downloadCsv('ssv-attendance-reports.csv', ['Intern', 'Role', 'Present', 'Half Day', 'Leave', 'Absent'], attendanceRows.map((r) => [r.name, r.role, r.present, r.halfDay, r.leave, r.absent]))
    } else {
      downloadCsv('ssv-performance-reports.csv', ['Intern', 'Period', 'Type', 'Score', 'Published'], evals.map((ev) => [directory.find((d) => d.id === ev.intern_id)?.full_name ?? ev.intern_id, ev.period_label, ev.review_type, ev.overall_score, ev.is_published]))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Reports &amp; Analytics</h1>
          <p className="mt-1 text-sm text-slate-500">Live reports with CSV export and print-friendly PDF output.</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          <Button variant="outline" size="sm" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={handleExportCsv}>Export CSV</Button>
          <Button size="sm" leftIcon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>Print / Save PDF</Button>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 print:hidden">
        {(['projects', 'developers', 'testers', 'attendance', 'performance'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${tab === t ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            {statusLabel(t)} Report
          </button>
        ))}
      </div>

      {tab === 'projects' && (
        <div className="space-y-4">
          {summaries.length > 0 && (
            <Card>
              <CardHeader title="Project Progress (%)" />
              <CardContent className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summaries}>
                    <XAxis dataKey="project_code" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="progress_pct" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Approved</th>
                    <th className="px-4 py-3">Review</th>
                    <th className="px-4 py-3">Overdue</th>
                    <th className="px-4 py-3">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summaries.map((s) => (
                    <tr key={s.project_id}>
                      <td className="px-4 py-3 font-medium">{s.project_code} · {s.name}</td>
                      <td className="px-4 py-3">{statusLabel(s.status)}</td>
                      <td className="px-4 py-3 tabular-nums">{s.total_tasks}</td>
                      <td className="px-4 py-3 tabular-nums">{s.approved_tasks}</td>
                      <td className="px-4 py-3 tabular-nums">{s.review_tasks}</td>
                      <td className="px-4 py-3 tabular-nums">{s.overdue_tasks}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums">{s.progress_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'developers' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr><th className="px-4 py-3">Developer</th><th className="px-4 py-3">Assigned</th><th className="px-4 py-3">Approved</th><th className="px-4 py-3">Rework</th><th className="px-4 py-3">Bugs Closed</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {devRows.map((r) => (
                  <tr key={r.name}><td className="px-4 py-3 font-medium">{r.name}</td><td className="px-4 py-3 tabular-nums">{r.assigned}</td><td className="px-4 py-3 tabular-nums">{r.approved}</td><td className="px-4 py-3 tabular-nums">{r.rework}</td><td className="px-4 py-3 tabular-nums">{r.bugsFixed}</td></tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {tab === 'testers' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr><th className="px-4 py-3">Tester</th><th className="px-4 py-3">Cases</th><th className="px-4 py-3">Passed</th><th className="px-4 py-3">Failed</th><th className="px-4 py-3">Bugs Reported</th><th className="px-4 py-3">Bugs Closed</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {testerRows.map((r) => (
                  <tr key={r.name}><td className="px-4 py-3 font-medium">{r.name}</td><td className="px-4 py-3 tabular-nums">{r.casesAssigned}</td><td className="px-4 py-3 tabular-nums">{r.passed}</td><td className="px-4 py-3 tabular-nums">{r.failed}</td><td className="px-4 py-3 tabular-nums">{r.bugsReported}</td><td className="px-4 py-3 tabular-nums">{r.bugsClosed}</td></tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {tab === 'attendance' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr><th className="px-4 py-3">Intern</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Present</th><th className="px-4 py-3">Half Day</th><th className="px-4 py-3">Leave</th><th className="px-4 py-3">Absent</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendanceRows.map((r) => (
                  <tr key={r.name}><td className="px-4 py-3 font-medium">{r.name}</td><td className="px-4 py-3">{statusLabel(r.role)}</td><td className="px-4 py-3 tabular-nums">{r.present}</td><td className="px-4 py-3 tabular-nums">{r.halfDay}</td><td className="px-4 py-3 tabular-nums">{r.leave}</td><td className="px-4 py-3 tabular-nums">{r.absent}</td></tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {tab === 'performance' && (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr><th className="px-4 py-3">Intern</th><th className="px-4 py-3">Period</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Published</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {evals.map((ev) => (
                  <tr key={ev.id}><td className="px-4 py-3 font-medium">{directory.find((d) => d.id === ev.intern_id)?.full_name ?? ev.intern_id}</td><td className="px-4 py-3">{ev.period_label}</td><td className="px-4 py-3">{statusLabel(ev.review_type)}</td><td className="px-4 py-3 font-semibold tabular-nums">{ev.overall_score ?? '—'} / 100</td><td className="px-4 py-3">{ev.is_published ? 'Yes' : 'Draft'}</td></tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
