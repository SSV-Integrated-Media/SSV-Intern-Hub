import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bug, CheckCircle2, Clock, FlaskConical, FolderKanban, RotateCcw, XCircle } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { StatCard } from '@/components/ui/StatCard'
import { useAuth } from '@/context/AuthContext'
import { statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type { BugRow, ProjectRow, TestCaseRow } from '@/types/database'

export function TesterDashboardPage() {
  const { user, profile } = useAuth()
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [cases, setCases] = useState<TestCaseRow[]>([])
  const [bugs, setBugs] = useState<BugRow[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let active = true
    const load = async () => {
      const [pRes, tcRes, bRes] = await Promise.all([
        supabase.from('projects').select('*').order('name'),
        supabase.from('test_cases').select('*'),
        supabase.from('bugs').select('*').order('created_at', { ascending: false }),
      ])
      if (!active) return
      const err = pRes.error ?? tcRes.error ?? bRes.error
      if (err) {
        setError(err.message)
        return
      }
      setProjects(pRes.data ?? [])
      setCases(tcRes.data ?? [])
      setBugs(bRes.data ?? [])
    }
    void load()
    return () => {
      active = false
    }
  }, [user])

  const passed = cases.filter((c) => c.latest_status === 'passed').length
  const failed = cases.filter((c) => c.latest_status === 'failed').length
  const blocked = cases.filter((c) => c.latest_status === 'blocked').length
  const notRun = cases.filter((c) => c.latest_status === 'not_run').length
  const reportedByMe = bugs.filter((b) => b.reported_by === user?.id).length
  const readyForRetest = bugs.filter((b) => b.status === 'ready_for_retest').length
  const reopened = bugs.filter((b) => b.status === 'reopened').length
  const executed = passed + failed + blocked
  const passRate = executed > 0 ? Math.round((passed / executed) * 100) : 0

  const chartData = [
    { name: 'Passed', value: passed, color: '#059669' },
    { name: 'Failed', value: failed, color: '#e11d48' },
    { name: 'Blocked', value: blocked, color: '#d97706' },
    { name: 'Not Run', value: notRun, color: '#94a3b8' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Tester / QA Dashboard</h1>
            <Badge tone="warning">{profile?.full_name ?? 'QA Tester'}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Execute test cases, report reproducible bugs with evidence, and verify developer fixes.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/test-cases" className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-700">
            Test Cases <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link to="/bugs" className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            Bug Tracker
          </Link>
        </div>
      </div>

      {error && <Alert tone="danger" title="Could not load QA metrics">{error}</Alert>}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Assigned Projects" value={projects.length} icon={<FolderKanban className="h-4 w-4" />} tone="brand" />
        <StatCard label="Total Test Cases" value={cases.length} hint={`${passRate}% pass rate`} icon={<FlaskConical className="h-4 w-4" />} tone="slate" />
        <StatCard label="Passed Cases" value={passed} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Failed Cases" value={failed} icon={<XCircle className="h-4 w-4" />} tone="amber" />
        <StatCard label="Pending Executions" value={notRun} icon={<Clock className="h-4 w-4" />} tone="slate" />
        <StatCard label="Bugs Reported" value={reportedByMe} icon={<Bug className="h-4 w-4" />} tone="brand" />
        <StatCard label="Awaiting Retest" value={readyForRetest} icon={<CheckCircle2 className="h-4 w-4" />} tone="amber" />
        <StatCard label="Reopened Bugs" value={reopened} icon={<RotateCcw className="h-4 w-4" />} tone="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5">
          <CardHeader title="Test Execution Summary" description="Latest status across accessible test cases." />
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader title="Bugs Ready for Retest" description="Verify fixes and close or reopen." action={<Link to="/bugs" className="text-xs font-medium text-brand-600 hover:underline">Open Bugs</Link>} />
          <CardContent className="p-0">
            {bugs.filter((b) => b.status === 'ready_for_retest').length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No bugs are currently waiting for retest.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {bugs.filter((b) => b.status === 'ready_for_retest').slice(0, 6).map((b) => (
                  <li key={b.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{b.title}</p>
                      <p className="text-[11px] text-slate-500">{b.bug_code} · {b.module}</p>
                    </div>
                    <Badge tone={statusTone(b.severity)}>{statusLabel(b.severity)}</Badge>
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
