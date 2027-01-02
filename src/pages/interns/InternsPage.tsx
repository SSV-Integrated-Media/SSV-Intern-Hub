import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus, RefreshCw, Search, Trash2, UserCheck, UserX } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { statusLabel, statusTone } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import type { AppRole, DepartmentRow, ProfileRow, UserRoleRow } from '@/types/database'

const ROLE_OPTIONS: AppRole[] = ['developer', 'tester', 'intern', 'mentor', 'admin']

async function extractFunctionError(fnErr: unknown, data: unknown): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
    return data.error
  }
  if (fnErr && typeof fnErr === 'object') {
    const errObj = fnErr as { name?: string; message?: string; context?: Response }
    if (errObj.context && typeof errObj.context.json === 'function') {
      try {
        const body = (await errObj.context.clone().json()) as { error?: string; message?: string }
        if (body?.error) return body.error
        if (body?.message) return body.message
      } catch {
        // Fall through to status / generic message
      }
      if (errObj.context.status === 404) {
        return "The 'delete-user' Edge Function is not deployed on Supabase yet. Deploy supabase/functions/delete-user/index.ts to enable permanent member deletion."
      }
    }
    if (errObj.name === 'FunctionsFetchError') {
      return "Could not reach the 'delete-user' Edge Function. Verify it is deployed on Supabase (supabase/functions/delete-user/index.ts) and try again."
    }
    if (errObj.message) return errObj.message
  }
  return 'Failed to delete member.'
}

export function InternsPage() {
  const { role: myRole, user: currentUser } = useAuth()
  const isAdmin = myRole === 'admin'
  const [profiles, setProfiles] = useState<ProfileRow[]>([])
  const [roles, setRoles] = useState<UserRoleRow[]>([])
  const [departments, setDepartments] = useState<DepartmentRow[]>([])
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<ProfileRow | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProfileRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [saving, setSaving] = useState(false)

  // Provision form
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    phone: '',
    role: 'developer' as AppRole,
    department_id: '',
    intern_code: '',
    joined_at: new Date().toISOString().slice(0, 10),
    internship_end_date: '',
    institution: '',
    degree: '',
    skills: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [pRes, rRes, dRes] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('user_roles').select('*'),
        supabase.from('departments').select('*').order('name'),
      ])
      const err = pRes.error ?? rRes.error ?? dRes.error
      if (err) {
        setError(err.message)
        return
      }
      setProfiles(pRes.data ?? [])
      setRoles(rRes.data ?? [])
      setDepartments(dRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const roleMap = useMemo(() => {
    const m = new Map<string, AppRole>()
    for (const r of roles) m.set(r.user_id, r.role)
    return m
  }, [roles])

  const deptMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const d of departments) m.set(d.id, d.name)
    return m
  }, [departments])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return profiles.filter((p) => {
      const r = roleMap.get(p.id) ?? 'intern'
      if (roleFilter !== 'all' && r !== roleFilter) return false
      if (!q) return true
      return (
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.intern_code ?? '').toLowerCase().includes(q)
      )
    })
  }, [profiles, roleMap, search, roleFilter])

  const handleProvision = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('provision-user', {
        body: {
          full_name: form.full_name,
          email: form.email,
          password: form.password,
          phone: form.phone || null,
          role: form.role,
          department_id: form.department_id || null,
          intern_code: form.intern_code || null,
          joined_at: form.joined_at || null,
          internship_end_date: form.internship_end_date || null,
          institution: form.institution || null,
          degree: form.degree || null,
          skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
        },
      })
      if (fnErr || data?.error) {
        setError(data?.error ?? fnErr?.message ?? 'Failed to provision account.')
        return
      }
      setFeedback(`Created ${form.role} account for ${form.email} via secure server Edge Function.`)
      setCreateOpen(false)
      setForm({
        full_name: '',
        email: '',
        password: '',
        phone: '',
        role: 'developer',
        department_id: '',
        intern_code: '',
        joined_at: new Date().toISOString().slice(0, 10),
        internship_end_date: '',
        institution: '',
        degree: '',
        skills: '',
      })
      await load()
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateIntern = async (e: FormEvent) => {
    e.preventDefault()
    if (!editTarget) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const { error: uErr } = await supabase
        .from('profiles')
        .update({
          full_name: form.full_name.trim(),
          phone: form.phone.trim() || null,
          department_id: form.department_id || null,
          intern_code: form.intern_code.trim() || null,
          joined_at: form.joined_at || editTarget.joined_at,
          internship_end_date: form.internship_end_date || null,
          institution: form.institution.trim() || null,
          degree: form.degree.trim() || null,
          skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
        })
        .eq('id', editTarget.id)
      if (uErr) {
        setError(uErr.message)
        return
      }
      await supabase.from('user_roles').upsert({ user_id: editTarget.id, role: form.role }, { onConflict: 'user_id' })
      setFeedback(`Updated ${form.full_name}.`)
      setEditTarget(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (p: ProfileRow) => {
    setError(null)
    setFeedback(null)
    const nextStatus = p.status === 'active' ? 'inactive' : 'active'
    const { error: uErr } = await supabase.from('profiles').update({ status: nextStatus }).eq('id', p.id)
    if (uErr) {
      setError(uErr.message)
      return
    }
    setFeedback(`${p.full_name} is now ${nextStatus}.`)
    await load()
  }

  const handleDeleteMember = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setError(null)
    setFeedback(null)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('delete-user', {
        body: { user_id: deleteTarget.id },
      })
      if (fnErr || data?.error) {
        setError(await extractFunctionError(fnErr, data))
        setDeleteTarget(null)
        return
      }
      setFeedback(`Permanently deleted ${deleteTarget.full_name} (${deleteTarget.email}).`)
      setDeleteTarget(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete member.')
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Interns &amp; Team</h1>
          <p className="mt-1 text-sm text-slate-500">
            Provision developer, tester, and admin accounts securely via server-side Supabase Edge Function.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>
            Refresh
          </Button>
          {isAdmin && (
            <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>
              Add Intern / Member
            </Button>
          )}
        </div>
      </div>

      {error && <Alert tone="danger" title="Error">{error}</Alert>}
      {feedback && <Alert tone="success" title="Done">{feedback}</Alert>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-56 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, intern ID..."
            className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="all">All Roles</option>
          {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{statusLabel(r)}</option>)}
        </select>
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Plus className="h-6 w-6" />}
              title="No matching team members"
              description="Provision accounts using the Add Intern button above."
            />
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 uppercase font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Intern ID</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const r = roleMap.get(p.id) ?? 'intern'
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link to={`/interns/${p.id}`} className="font-semibold text-slate-900 hover:text-brand-600">{p.full_name}</Link>
                        <p className="text-[11px] text-slate-500">{p.email}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{p.intern_code ?? '—'}</td>
                      <td className="px-4 py-3"><Badge tone={statusTone(r)}>{statusLabel(r)}</Badge></td>
                      <td className="px-4 py-3 text-slate-600">{p.department_id ? deptMap.get(p.department_id) ?? '—' : '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-500 whitespace-nowrap">{formatDate(p.joined_at)}</td>
                      <td className="px-4 py-3"><Badge tone={statusTone(p.status)}>{statusLabel(p.status)}</Badge></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        <Link to={`/interns/${p.id}`} className="inline-flex h-7 items-center rounded border border-slate-200 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100">
                          Profile
                        </Link>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditTarget(p)
                                setForm({
                                  full_name: p.full_name,
                                  email: p.email,
                                  password: '',
                                  phone: p.phone ?? '',
                                  role: r,
                                  department_id: p.department_id ?? '',
                                  intern_code: p.intern_code ?? '',
                                  joined_at: p.joined_at,
                                  internship_end_date: p.internship_end_date ?? '',
                                  institution: p.institution ?? '',
                                  degree: p.degree ?? '',
                                  skills: (p.skills ?? []).join(', '),
                                })
                              }}
                              className="inline-flex h-7 items-center rounded border border-slate-200 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleStatus(p)}
                              title={p.status === 'active' ? 'Deactivate' : 'Activate'}
                              className="inline-flex h-7 items-center rounded border border-slate-200 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              {p.status === 'active' ? <UserX className="h-3.5 w-3.5 text-rose-600" /> : <UserCheck className="h-3.5 w-3.5 text-emerald-600" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              disabled={p.id === currentUser?.id}
                              title={p.id === currentUser?.id ? 'You cannot delete your own account' : 'Delete member'}
                              aria-label={`Delete ${p.full_name}`}
                              className="inline-flex h-7 items-center rounded border border-rose-200 px-2 text-[11px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Provision Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Intern / Team Member" description="Creates a verified Auth user via secure server-side Edge Function (no service-role key in browser).">
        <form onSubmit={(e) => void handleProvision(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Full Name *" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            <Input label="Email *" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Temporary Password (8+ chars) *" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <Input label="Intern ID" placeholder="SSV-DEV-001" value={form.intern_code} onChange={(e) => setForm({ ...form, intern_code: e.target.value })} />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Role *</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AppRole })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{statusLabel(r)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Department</label>
              <select value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Joining Date" type="date" value={form.joined_at} onChange={(e) => setForm({ ...form, joined_at: e.target.value })} />
            <Input label="Internship End Date" type="date" value={form.internship_end_date} onChange={(e) => setForm({ ...form, internship_end_date: e.target.value })} />
            <Input label="Institution" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} />
            <Input label="Degree" value={form.degree} onChange={(e) => setForm({ ...form, degree: e.target.value })} />
            <Input label="Skills (comma-separated)" placeholder="React, TypeScript, Testing" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" isLoading={saving}>Provision Account</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit ${editTarget?.full_name ?? ''}`}>
        <form onSubmit={(e) => void handleUpdateIntern(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Full Name *" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            <Input label="Intern ID" value={form.intern_code} onChange={(e) => setForm({ ...form, intern_code: e.target.value })} />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Role</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AppRole })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{statusLabel(r)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Department</label>
              <select value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Joining Date" type="date" value={form.joined_at} onChange={(e) => setForm({ ...form, joined_at: e.target.value })} />
            <Input label="Internship End Date" type="date" value={form.internship_end_date} onChange={(e) => setForm({ ...form, internship_end_date: e.target.value })} />
            <Input label="Institution" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} />
            <Input label="Degree" value={form.degree} onChange={(e) => setForm({ ...form, degree: e.target.value })} />
            <Input label="Skills (comma-separated)" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button type="submit" isLoading={saving}>Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        onConfirm={() => void handleDeleteMember()}
        title={`Delete ${deleteTarget?.full_name ?? 'member'}?`}
        message={`This permanently deletes ${deleteTarget?.full_name ?? 'this member'} (${deleteTarget?.email ?? ''}) and removes their login credentials. Their assignments, attendance, and daily logs will also be deleted. If they have created tasks, bugs, evaluations, or announcements, deactivate the account instead to preserve history.`}
        confirmLabel="Delete Member"
        tone="danger"
        loading={deleting}
      />
    </div>
  )
}
