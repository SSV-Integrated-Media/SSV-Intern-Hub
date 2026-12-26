import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarCheck2, Plus, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { StatCard } from '@/components/ui/StatCard'
import { useAuth, isAdminRole } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { ATTENDANCE_STATUSES, statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type { AttendanceRow, AttendanceStatus, TeamMemberDirectoryRow } from '@/types/database'

export function AttendancePage() {
  const { user, role } = useAuth()
  const isStaff = isAdminRole(role)
  const [records, setRecords] = useState<AttendanceRow[]>([])
  const [directory, setDirectory] = useState<TeamMemberDirectoryRow[]>([])
  const [monthFilter, setMonthFilter] = useState(new Date().toISOString().slice(0, 7))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const [form, setForm] = useState({
    intern_id: '',
    attendance_date: new Date().toISOString().slice(0, 10),
    status: 'present' as AttendanceStatus,
    check_in: '09:30',
    check_out: '18:30',
    notes: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [aRes, dRes] = await Promise.all([
        supabase
          .from('attendance_records')
          .select('*')
          .gte('attendance_date', `${monthFilter}-01`)
          .lte('attendance_date', `${monthFilter}-31`)
          .order('attendance_date', { ascending: false }),
        supabase.rpc('get_team_directory'),
      ])
      if (aRes.error) return setError(aRes.error.message)
      setRecords(aRes.data ?? [])
      setDirectory(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [monthFilter])

  useEffect(() => {
    void load()
  }, [load])

  const dirMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const d of directory) m.set(d.id, d.full_name)
    return m
  }, [directory])

  const stats = useMemo(() => ({
    present: records.filter((r) => r.status === 'present').length,
    absent: records.filter((r) => r.status === 'absent').length,
    leave: records.filter((r) => r.status === 'leave').length,
    halfDay: records.filter((r) => r.status === 'half_day').length,
  }), [records])

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !form.intern_id) return
    setSaving(true)
    setError(null)
    try {
      const checkInIso = form.status === 'present' || form.status === 'half_day'
        ? new Date(`${form.attendance_date}T${form.check_in}:00`).toISOString()
        : null
      const checkOutIso = form.status === 'present' || form.status === 'half_day'
        ? new Date(`${form.attendance_date}T${form.check_out}:00`).toISOString()
        : null
      const { error: uErr } = await supabase.from('attendance_records').upsert(
        {
          intern_id: form.intern_id,
          attendance_date: form.attendance_date,
          status: form.status,
          check_in_at: checkInIso,
          check_out_at: checkOutIso,
          notes: form.notes.trim() || null,
          marked_by: user.id,
        },
        { onConflict: 'intern_id,attendance_date' }
      )
      if (uErr) return setError(uErr.message)
      setFeedback('Attendance recorded.')
      setModalOpen(false)
      await load()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Attendance Management</h1>
          <p className="mt-1 text-sm text-slate-500">Manual admin-marked attendance records — never auto-marked from task submissions.</p>
        </div>
        <div className="flex gap-2">
          <input type="month" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs" />
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          {isStaff && <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setModalOpen(true)}>Mark Attendance</Button>}
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Present" value={stats.present} icon={<CalendarCheck2 className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Half Day" value={stats.halfDay} icon={<CalendarCheck2 className="h-4 w-4" />} tone="brand" />
        <StatCard label="Leave" value={stats.leave} icon={<CalendarCheck2 className="h-4 w-4" />} tone="amber" />
        <StatCard label="Absent" value={stats.absent} icon={<CalendarCheck2 className="h-4 w-4" />} tone="amber" />
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {records.length === 0 ? (
            <EmptyState icon={<CalendarCheck2 className="h-6 w-6" />} title="No attendance records for this month" description="Records marked by admin or synced from approved leaves appear here." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Intern</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Working Hours</th>
                  <th className="px-4 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap font-medium">{formatDate(r.attendance_date)}</td>
                    <td className="px-4 py-3">{dirMap.get(r.intern_id) ?? 'Member'}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(r.status)}>{statusLabel(r.status)}</Badge></td>
                    <td className="px-4 py-3 tabular-nums">{r.working_hours != null ? `${r.working_hours}h` : '—'}</td>
                    <td className="px-4 py-3 text-slate-500">{r.notes ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Mark / Update Attendance">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Intern *</label>
            <select required value={form.intern_id} onChange={(e) => setForm({ ...form, intern_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Select intern...</option>
              {directory.filter((d) => ['developer', 'tester', 'intern'].includes(d.role ?? '')).map((d) => (
                <option key={d.id} value={d.id}>{d.full_name} ({d.role})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Date *" type="date" required value={form.attendance_date} onChange={(e) => setForm({ ...form, attendance_date: e.target.value })} />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Status *</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as AttendanceStatus })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                {ATTENDANCE_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </div>
            <Input label="Check-in" type="time" value={form.check_in} onChange={(e) => setForm({ ...form, check_in: e.target.value })} />
            <Input label="Check-out" type="time" value={form.check_out} onChange={(e) => setForm({ ...form, check_out: e.target.value })} />
          </div>
          <Input label="Remarks" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" isLoading={saving}>Save Attendance</Button></div>
        </form>
      </Modal>
    </div>
  )
}
