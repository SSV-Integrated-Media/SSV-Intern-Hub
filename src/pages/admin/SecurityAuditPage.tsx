import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { useAuth } from '@/context/AuthContext'
import { formatRelativeDateTime } from '@/lib/cn'
import { supabase } from '@/lib/supabase'
import type { AppRole, AuditLogRow, ProfileRow, UserRoleRow } from '@/types/database'

interface UserWithRole extends ProfileRow {
  role: AppRole | null
}

const ROLE_OPTIONS: AppRole[] = ['developer', 'tester', 'intern', 'mentor', 'admin']

export function SecurityAuditPage() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState<UserWithRole[]>([])
  const [logs, setLogs] = useState<AuditLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [savingUserId, setSavingUserId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [profilesRes, rolesRes, logsRes] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('user_roles').select('*'),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(50),
      ])

      const firstError = profilesRes.error ?? rolesRes.error ?? logsRes.error
      if (firstError) {
        setError(firstError.message)
        return
      }

      const roleMap = new Map<string, AppRole>()
      for (const r of (rolesRes.data ?? []) as UserRoleRow[]) roleMap.set(r.user_id, r.role)

      setUsers((profilesRes.data ?? []).map((p) => ({ ...p, role: roleMap.get(p.id) ?? null })))
      setLogs(logsRes.data ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleRoleChange = async (targetUserId: string, nextRole: AppRole) => {
    setFeedback(null)
    setError(null)
    if (targetUserId === currentUser?.id && nextRole !== 'admin') {
      setError('You cannot remove your own admin role from this console.')
      return
    }
    setSavingUserId(targetUserId)
    try {
      const { error: upsertErr } = await supabase
        .from('user_roles')
        .upsert({ user_id: targetUserId, role: nextRole, assigned_by: currentUser?.id ?? null }, { onConflict: 'user_id' })
      if (upsertErr) return setError(upsertErr.message)
      setFeedback(`Updated role to "${nextRole}". Change recorded in immutable audit log.`)
      await loadData()
    } finally {
      setSavingUserId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Roles &amp; Audit Log</h1>
          <p className="mt-1 text-sm text-slate-500">
            Authoritative RBAC in <code>public.user_roles</code> and immutable audit trail across all SSV modules.
          </p>
        </div>
        <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void loadData()} isLoading={loading}>
          Refresh
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <Card>
        <CardHeader title="User Role Assignments" description="Only administrators can read all profiles or modify roles." />
        <CardContent className="p-0 overflow-x-auto">
          {users.length === 0 ? (
            <EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="No users found" description="Registered accounts appear here automatically." />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">User</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Joined</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{u.full_name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-5 py-3.5"><Badge tone={u.status === 'active' ? 'success' : 'warning'}>{u.status}</Badge></td>
                    <td className="px-5 py-3.5">
                      <select
                        aria-label={`Role for ${u.email}`}
                        disabled={savingUserId === u.id}
                        value={u.role ?? 'intern'}
                        onChange={(e) => void handleRoleChange(u.id, e.target.value as AppRole)}
                        className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                      >
                        {ROLE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 tabular-nums">{formatRelativeDateTime(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Immutable Audit Trail" description="Last 50 database-triggered security & operational events." />
        <CardContent className="p-0 overflow-x-auto">
          {logs.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No audit entries recorded yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-3">Timestamp</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Entity</th><th className="px-4 py-3">Details</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap tabular-nums">{formatRelativeDateTime(entry.created_at)}</td>
                    <td className="px-4 py-3"><Badge tone="brand">{entry.action}</Badge></td>
                    <td className="px-4 py-3 font-mono text-slate-600">{entry.entity_type}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 max-w-md truncate">{JSON.stringify(entry.new_values ?? entry.metadata)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
