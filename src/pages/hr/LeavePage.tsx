import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { PlaneTakeoff, Plus, RefreshCw, Upload } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { useAuth, isAdminRole } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { LEAVE_TYPES, statusLabel, statusTone } from '@/lib/constants'
import { STORAGE_BUCKETS, getPrivateSignedUrl, supabase, uploadPrivateFile } from '@/lib/supabase'
import type { LeaveRequestRow, TeamMemberDirectoryRow } from '@/types/database'

export function LeavePage() {
  const { user, role } = useAuth()
  const isStaff = isAdminRole(role)
  const [requests, setRequests] = useState<LeaveRequestRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [docFile, setDocFile] = useState<File | null>(null)
  const [form, setForm] = useState({
    leave_type: 'casual',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [lRes, dRes] = await Promise.all([
        supabase.from('leave_requests').select('*').order('created_at', { ascending: false }),
        supabase.rpc('get_team_directory'),
      ])
      if (lRes.error) return setError(lRes.error.message)
      setRequests(lRes.data ?? [])
      setDirectory(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const dirMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const d of directory) m.set(d.id, d.full_name)
    return m
  }, [directory])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    setError(null)
    try {
      let attachmentPath: string | null = null
      if (docFile) {
        const safe = docFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const res = await uploadPrivateFile(STORAGE_BUCKETS.LEAVE_DOCUMENTS, `${user.id}/${Date.now()}-${safe}`, docFile)
        if (res.error) return setError(res.error)
        attachmentPath = res.path
      }
      const { error: iErr } = await supabase.from('leave_requests').insert({
        intern_id: user.id,
        leave_type: form.leave_type,
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason.trim(),
        attachment_path: attachmentPath,
        status: 'pending',
      })
      if (iErr) return setError(iErr.message)
      setFeedback('Leave request submitted.')
      setCreateOpen(false)
      setDocFile(null)
      setForm({ leave_type: 'casual', start_date: new Date().toISOString().slice(0, 10), end_date: new Date().toISOString().slice(0, 10), reason: '' })
      await load()
    } finally {
      setSaving(false)
    }
  }

  const updateStatus = async (req: LeaveRequestRow, nextStatus: 'approved' | 'rejected' | 'cancelled') => {
    if (!user) return
    setError(null)
    const payload: Partial<LeaveRequestRow> = { status: nextStatus }
    if (isStaff && nextStatus !== 'cancelled') {
      payload.reviewed_by = user.id
      payload.reviewed_at = new Date().toISOString()
    }
    const { error: uErr } = await supabase.from('leave_requests').update(payload).eq('id', req.id)
    if (uErr) return setError(uErr.message)
    setFeedback(`Leave request ${statusLabel(nextStatus).toLowerCase()}.`)
    await load()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Leave Management</h1>
          <p className="mt-1 text-sm text-slate-500">Conflict-checked leave approvals with safe attendance sync (preserves historical records).</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>Request Leave</Button>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {requests.length === 0 ? (
            <EmptyState icon={<PlaneTakeoff className="h-6 w-6" />} title="No leave requests" description="Submitted leave requests appear here." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Intern</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium">{dirMap.get(r.intern_id) ?? 'Member'}</td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatDate(r.start_date)} → {formatDate(r.end_date)}</td>
                    <td className="px-4 py-3 capitalize">{r.leave_type}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                      {r.reason}
                      {r.attachment_path && (
                        <button
                          type="button"
                          onClick={async () => {
                            const url = await getPrivateSignedUrl(STORAGE_BUCKETS.LEAVE_DOCUMENTS, r.attachment_path!)
                            if (url) window.open(url, '_blank', 'noopener')
                          }}
                          className="ml-2 text-brand-600 hover:underline cursor-pointer"
                        >
                          Doc
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3"><Badge tone={statusTone(r.status)}>{statusLabel(r.status)}</Badge></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                      {isStaff && r.status === 'pending' && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => void updateStatus(r, 'rejected')}>Reject</Button>
                          <Button size="sm" onClick={() => void updateStatus(r, 'approved')}>Approve</Button>
                        </>
                      )}
                      {!isStaff && r.intern_id === user?.id && r.status === 'pending' && (
                        <Button size="sm" variant="outline" onClick={() => void updateStatus(r, 'cancelled')}>Cancel</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Submit Leave Request">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Leave Type</label>
            <select value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              {LEAVE_TYPES.map((t) => <option key={t} value={t}>{statusLabel(t)}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Start Date *" type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            <Input label="End Date *" type="date" required value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Reason *</label>
            <textarea rows={3} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>{docFile ? docFile.name : 'Optional supporting document (private)'}</span>
            <input type="file" className="sr-only" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} />
          </label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit" isLoading={saving}>Submit Request</Button></div>
        </form>
      </Modal>
    </div>
  )
}
