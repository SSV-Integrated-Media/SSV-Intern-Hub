import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { CheckCircle2, FlaskConical, Plus, RefreshCw, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { StatCard } from '@/components/ui/StatCard'
import { useAuth } from '@/context/AuthContext'
import { BUG_SEVERITIES, TEST_EXEC_STATUSES, statusLabel, statusTone } from '@/lib/constants'
import { STORAGE_BUCKETS, supabase, uploadPrivateFile } from '@/lib/supabase'
import type { BugRow, BugSeverity, ProjectRow, TeamMemberDirectoryRow, TestCaseRow, TestExecStatus } from '@/types/database'

export function TestCasesPage() {
  const { user, role } = useAuth()
  const canAuthor = role === 'admin' || role === 'tester'

  const [cases, setCases] = useState<TestCaseRow[]>([])
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [bugs, setBugs] = useState<BugRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [projectFilter, setProjectFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [execTarget, setExecTarget] = useState<TestCaseRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null)

  const [form, setForm] = useState({
    project_id: '',
    module: '',
    scenario: '',
    preconditions: '',
    test_steps: '',
    expected_result: '',
    priority: 'medium' as BugSeverity,
    assigned_tester_id: '',
  })

  const [execForm, setExecForm] = useState({
    status: 'passed' as TestExecStatus,
    actual_result: '',
    comments: '',
    linked_bug_id: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [tcRes, pRes, bRes, dRes] = await Promise.all([
        supabase.from('test_cases').select('*').order('created_at', { ascending: false }),
        supabase.from('projects').select('*').order('name'),
        supabase.from('bugs').select('*').order('created_at', { ascending: false }),
        supabase.rpc('get_team_directory'),
      ])
      const err = tcRes.error ?? pRes.error
      if (err) return setError(err.message)
      setCases(tcRes.data ?? [])
      setProjects(pRes.data ?? [])
      setBugs(bRes.data ?? [])
      setDirectory(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(
    () => (projectFilter === 'all' ? cases : cases.filter((c) => c.project_id === projectFilter)),
    [cases, projectFilter]
  )

  const stats = useMemo(() => {
    const total = filtered.length
    const passed = filtered.filter((c) => c.latest_status === 'passed').length
    const failed = filtered.filter((c) => c.latest_status === 'failed').length
    const blocked = filtered.filter((c) => c.latest_status === 'blocked').length
    const notRun = filtered.filter((c) => c.latest_status === 'not_run').length
    const executed = passed + failed + blocked
    return {
      total,
      executed,
      passed,
      failed,
      blocked,
      notRun,
      passRate: executed ? Math.round((passed / executed) * 100) : 0,
      coveragePct: total ? Math.round((executed / total) * 100) : 0,
    }
  }, [filtered])

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    setError(null)
    try {
      const { error: iErr } = await supabase.from('test_cases').insert({
        project_id: form.project_id,
        module: form.module.trim() || 'General',
        scenario: form.scenario.trim(),
        preconditions: form.preconditions.trim() || null,
        test_steps: form.test_steps.trim(),
        expected_result: form.expected_result.trim(),
        priority: form.priority,
        assigned_tester_id: form.assigned_tester_id || null,
        created_by: user.id,
      })
      if (iErr) return setError(iErr.message)
      setFeedback(`Test case "${form.scenario}" created.`)
      setCreateOpen(false)
      setForm({ project_id: '', module: '', scenario: '', preconditions: '', test_steps: '', expected_result: '', priority: 'medium', assigned_tester_id: '' })
      await load()
    } finally {
      setSaving(false)
    }
  }

  const handleExecute = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !execTarget) return
    setSaving(true)
    setError(null)
    try {
      let evidencePath: string | null = null
      if (evidenceFile) {
        const safeName = evidenceFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const res = await uploadPrivateFile(STORAGE_BUCKETS.TEST_EVIDENCE, `${user.id}/${execTarget.id}/${Date.now()}-${safeName}`, evidenceFile)
        if (res.error) return setError(res.error)
        evidencePath = res.path
      }
      const { error: iErr } = await supabase.from('test_executions').insert({
        test_case_id: execTarget.id,
        tester_id: user.id,
        actual_result: execForm.actual_result.trim(),
        status: execForm.status,
        comments: execForm.comments.trim() || null,
        linked_bug_id: execForm.linked_bug_id || null,
        evidence_path: evidencePath,
      })
      if (iErr) return setError(iErr.message)
      setFeedback(`Execution recorded for ${execTarget.tc_code}: ${statusLabel(execForm.status)}.`)
      setExecTarget(null)
      setEvidenceFile(null)
      setExecForm({ status: 'passed', actual_result: '', comments: '', linked_bug_id: '' })
      await load()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Test Case Management</h1>
          <p className="mt-1 text-sm text-slate-500">Author test scenarios, execute runs with evidence, and link failures directly to bugs.</p>
        </div>
        <div className="flex gap-2">
          <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs">
            <option value="all">All Projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          {canAuthor && <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>New Test Case</Button>}
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Total Cases" value={stats.total} icon={<FlaskConical className="h-4 w-4" />} tone="slate" />
        <StatCard label="Executed" value={`${stats.coveragePct}%`} hint={`${stats.executed} run`} icon={<FlaskConical className="h-4 w-4" />} tone="brand" />
        <StatCard label="Passed" value={stats.passed} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Failed" value={stats.failed} icon={<XCircle className="h-4 w-4" />} tone="amber" />
        <StatCard label="Blocked" value={stats.blocked} icon={<XCircle className="h-4 w-4" />} tone="amber" />
        <StatCard label="Pass Rate" value={`${stats.passRate}%`} hint={`${stats.notRun} not run`} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {filtered.length === 0 ? (
            <EmptyState icon={<FlaskConical className="h-6 w-6" />} title="No test cases yet" description="Create test scenarios for your assigned projects." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Test Case</th>
                  <th className="px-4 py-3">Module</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Latest Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{tc.scenario}</p>
                      <p className="text-[10px] font-mono text-slate-500">{tc.tc_code}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{tc.module}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(tc.priority)}>{statusLabel(tc.priority)}</Badge></td>
                    <td className="px-4 py-3"><Badge tone={statusTone(tc.latest_status)}>{statusLabel(tc.latest_status)}</Badge></td>
                    <td className="px-4 py-3 text-right">
                      {canAuthor && (
                        <Button size="sm" variant="outline" onClick={() => setExecTarget(tc)}>Execute / Retest</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Test Case">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Project *</label>
              <select required value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Select project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_code} · {p.name}</option>)}
              </select>
            </div>
            <Input label="Module *" required value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })} />
          </div>
          <Input label="Test Scenario *" required value={form.scenario} onChange={(e) => setForm({ ...form, scenario: e.target.value })} />
          <Input label="Preconditions" value={form.preconditions} onChange={(e) => setForm({ ...form, preconditions: e.target.value })} />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Test Steps *</label>
            <textarea rows={3} required value={form.test_steps} onChange={(e) => setForm({ ...form, test_steps: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <Input label="Expected Result *" required value={form.expected_result} onChange={(e) => setForm({ ...form, expected_result: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as BugSeverity })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                {BUG_SEVERITIES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Assigned Tester</label>
              <select value={form.assigned_tester_id} onChange={(e) => setForm({ ...form, assigned_tester_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Unassigned</option>
                {directory.filter((m) => m.role === 'tester' || m.role === 'intern').map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit" isLoading={saving}>Create</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(execTarget)} onClose={() => setExecTarget(null)} title={`Execute ${execTarget?.tc_code ?? ''}`}>
        {execTarget && (
          <form onSubmit={(e) => void handleExecute(e)} className="space-y-4">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <p className="font-semibold text-slate-900">{execTarget.scenario}</p>
              <p className="text-slate-600 whitespace-pre-wrap">{execTarget.test_steps}</p>
              <p className="text-slate-500"><strong>Expected:</strong> {execTarget.expected_result}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">Execution Status</label>
                <select value={execForm.status} onChange={(e) => setExecForm({ ...execForm, status: e.target.value as TestExecStatus })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                  {TEST_EXEC_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">Link Bug (if Failed)</label>
                <select value={execForm.linked_bug_id} onChange={(e) => setExecForm({ ...execForm, linked_bug_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                  <option value="">None</option>
                  {bugs.filter((b) => b.project_id === execTarget.project_id).map((b) => <option key={b.id} value={b.id}>{b.bug_code} · {b.title}</option>)}
                </select>
              </div>
            </div>
            <Input label="Actual Result *" required value={execForm.actual_result} onChange={(e) => setExecForm({ ...execForm, actual_result: e.target.value })} />
            <Input label="Comments" value={execForm.comments} onChange={(e) => setExecForm({ ...execForm, comments: e.target.value })} />
            <input type="file" className="text-xs" onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)} />
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setExecTarget(null)}>Cancel</Button><Button type="submit" isLoading={saving}>Record Result</Button></div>
          </form>
        )}
      </Modal>
    </div>
  )
}
