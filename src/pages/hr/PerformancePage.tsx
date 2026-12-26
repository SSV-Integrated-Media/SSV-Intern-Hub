import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Award, Plus, RefreshCw } from 'lucide-react'
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { DEFAULT_EVAL_TEMPLATES, computeWeightedScore, statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type { EvaluationRow, EvaluationType, TeamMemberDirectoryRow } from '@/types/database'

export function PerformancePage() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const [evals, setEvals] = useState<EvaluationRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [internId, setInternId] = useState('')
  const [templateRole, setTemplateRole] = useState<'developer' | 'tester'>('developer')
  const [reviewType, setReviewType] = useState<EvaluationType>('weekly')
  const [periodLabel, setPeriodLabel] = useState('Week 1')
  const [scores, setScores] = useState<Record<string, number>>({})
  const [strengths, setStrengths] = useState('')
  const [improvements, setImprovements] = useState('')
  const [recommendations, setRecommendations] = useState('')
  const [publishNow, setPublishNow] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [eRes, dRes] = await Promise.all([
        supabase.from('evaluations').select('*').order('review_date', { ascending: false }),
        supabase.rpc('get_team_directory'),
      ])
      if (eRes.error) return setError(eRes.error.message)
      setEvals(eRes.data ?? [])
      setDirectory(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const dirMap = useMemo(() => {
    const m = new Map<string, TeamMemberDirectoryRow>()
    for (const d of directory) m.set(d.id, d)
    return m
  }, [directory])

  const criteria = DEFAULT_EVAL_TEMPLATES[templateRole]
  const weightedOverall = computeWeightedScore(criteria, scores)

  const chartData = useMemo(
    () =>
      [...evals]
        .reverse()
        .map((ev) => ({ period: ev.period_label, score: Number(ev.overall_score ?? 0) })),
    [evals]
  )

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !internId) return
    setSaving(true)
    setError(null)
    try {
      const { error: iErr } = await supabase.from('evaluations').insert({
        intern_id: internId,
        evaluator_id: user.id,
        review_type: reviewType,
        role_at_review: templateRole,
        period_label: periodLabel.trim(),
        criteria_scores: scores,
        overall_score: weightedOverall,
        strengths: strengths.trim() || null,
        improvements: improvements.trim() || null,
        recommendations: recommendations.trim() || null,
        is_published: publishNow,
        published_at: publishNow ? new Date().toISOString() : null,
      })
      if (iErr) return setError(iErr.message)
      setFeedback(`Evaluation saved (${weightedOverall}/100).`)
      setCreateOpen(false)
      setScores({})
      setStrengths('')
      setImprovements('')
      setRecommendations('')
      await load()
    } finally {
      setSaving(false)
    }
  }

  const publishEval = async (ev: EvaluationRow) => {
    const { error: uErr } = await supabase
      .from('evaluations')
      .update({ is_published: true, published_at: new Date().toISOString() })
      .eq('id', ev.id)
    if (uErr) return setError(uErr.message)
    setFeedback(`Published evaluation for ${ev.period_label}.`)
    await load()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Performance Evaluation</h1>
          <p className="mt-1 text-sm text-slate-500">
            Role-specific weighted criteria (1–5 scale → overall score / 100). Interns view published reviews only.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          {isAdmin && <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>New Evaluation</Button>}
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      {chartData.length > 0 && (
        <Card>
          <CardHeader title="Evaluation Score Trend" description="Weighted overall score out of 100." />
          <CardContent className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="score" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {evals.length === 0 ? (
            <EmptyState icon={<Award className="h-6 w-6" />} title="No evaluations available" description="Published weekly, monthly, and completion reviews appear here." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Intern</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {evals.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-3 font-medium">{dirMap.get(ev.intern_id)?.full_name ?? 'Member'}</td>
                    <td className="px-4 py-3">{ev.period_label}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(ev.role_at_review)}>{statusLabel(ev.review_type)}</Badge></td>
                    <td className="px-4 py-3 font-semibold text-brand-700 tabular-nums">{ev.overall_score ?? '—'} / 100</td>
                    <td className="px-4 py-3"><Badge tone={ev.is_published ? 'success' : 'warning'}>{ev.is_published ? 'Published' : 'Draft'}</Badge></td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(ev.review_date)}</td>
                    <td className="px-4 py-3 text-right">
                      {isAdmin && !ev.is_published && (
                        <Button size="sm" variant="outline" onClick={() => void publishEval(ev)}>Publish</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Performance Evaluation" size="lg">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Intern *</label>
              <select
                required
                value={internId}
                onChange={(e) => {
                  setInternId(e.target.value)
                  const r = dirMap.get(e.target.value)?.role
                  if (r === 'tester') setTemplateRole('tester')
                  else setTemplateRole('developer')
                }}
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select intern...</option>
                {directory.filter((d) => ['developer', 'tester', 'intern'].includes(d.role ?? '')).map((d) => (
                  <option key={d.id} value={d.id}>{d.full_name} ({d.role})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Template</label>
              <select value={templateRole} onChange={(e) => setTemplateRole(e.target.value as 'developer' | 'tester')} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="developer">Developer Criteria</option>
                <option value="tester">Tester / QA Criteria</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Review Type</label>
              <select value={reviewType} onChange={(e) => setReviewType(e.target.value as EvaluationType)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="completion">Internship Completion</option>
              </select>
            </div>
            <Input label="Period Label *" required value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} />
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-900">Weighted Criteria (1 = Needs Work, 5 = Excellent)</p>
              <Badge tone="brand">Score: {weightedOverall} / 100</Badge>
            </div>
            {criteria.map((c) => (
              <div key={c.key} className="flex items-center justify-between gap-4 text-xs">
                <span className="text-slate-700">{c.label} <span className="text-slate-400">({c.weight}%)</span></span>
                <select
                  required
                  value={scores[c.key] ?? ''}
                  onChange={(e) => setScores({ ...scores, [c.key]: Number(e.target.value) })}
                  className="h-8 w-24 rounded border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="">Rate...</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}
                </select>
              </div>
            ))}
          </div>

          <Input label="Strengths" value={strengths} onChange={(e) => setStrengths(e.target.value)} />
          <Input label="Areas for Improvement" value={improvements} onChange={(e) => setImprovements(e.target.value)} />
          <Input label="Recommendations" value={recommendations} onChange={(e) => setRecommendations(e.target.value)} />
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
            Publish immediately (visible to intern &amp; sends notification)
          </label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit" isLoading={saving}>Save Evaluation</Button></div>
        </form>
      </Modal>
    </div>
  )
}
