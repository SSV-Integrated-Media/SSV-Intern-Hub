import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/Feedback'
import { useAuth } from '@/context/AuthContext'
import { cn, formatRelativeDateTime } from '@/lib/cn'
import { supabase } from '@/lib/supabase'
import type { NotificationRow } from '@/types/database'

export function NotificationsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [items, setItems] = useState<NotificationRow[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100)
    setItems(data ?? [])
    setLoading(false)
  }, [user])

  useEffect(() => {
    void load()
  }, [load])

  const markAllRead = async () => {
    if (!user) return
    await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('is_read', false)
    void load()
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Notification Centre</h1>
          <p className="mt-1 text-sm text-slate-500">Realtime PostgreSQL notifications for tasks, bugs, reports, leaves, and evaluations.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>Refresh</Button>
          <Button size="sm" variant="outline" leftIcon={<CheckCheck className="h-3.5 w-3.5" />} onClick={() => void markAllRead()}>Mark All Read</Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {items.length === 0 ? (
            <EmptyState icon={<Bell className="h-6 w-6" />} title="All caught up" description="Task assignments, bug updates, leave decisions, and evaluation alerts will appear here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((n) => (
                <li
                  key={n.id}
                  onClick={async () => {
                    if (!n.is_read) {
                      await supabase.from('notifications').update({ is_read: true, read_at: new Date().toISOString() }).eq('id', n.id)
                      void load()
                    }
                    if (n.link_path) navigate(n.link_path)
                  }}
                  className={cn('px-5 py-4 flex items-start justify-between gap-4 cursor-pointer hover:bg-slate-50', !n.is_read && 'bg-brand-50/40')}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                      {!n.is_read && <Badge tone="brand">New</Badge>}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">{formatRelativeDateTime(n.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
