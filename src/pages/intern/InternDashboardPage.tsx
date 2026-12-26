import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  FileText,
  Megaphone,
  UserCircle2,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert, EmptyState } from '@/components/ui/Feedback'
import { StatCard } from '@/components/ui/StatCard'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/lib/cn'
import { supabase } from '@/lib/supabase'
import type { AnnouncementRow, CohortMembershipRow } from '@/types/database'

interface InternSummary {
  tasks: number
  submissions: number
  logs: number
  documents: number
  certificates: number
}

export function InternDashboardPage() {
  const { user, profile } = useAuth()
  const [summary, setSummary] = useState<InternSummary | null>(null)
  const [memberships, setMemberships] = useState<CohortMembershipRow[]>([])
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let active = true

    const load = async () => {
      setError(null)
      try {
        const [taskRes, subRes, logRes, docRes, certRes, memRes, annRes] = await Promise.all([
          supabase.from('tasks').select('id', { count: 'exact', head: true }),
          supabase.from('task_submissions').select('id', { count: 'exact', head: true }).eq('intern_id', user.id),
          supabase.from('daily_logs').select('id', { count: 'exact', head: true }).eq('intern_id', user.id),
          supabase.from('intern_documents').select('id', { count: 'exact', head: true }).eq('intern_id', user.id),
          supabase.from('certificates').select('id', { count: 'exact', head: true }).eq('intern_id', user.id),
          supabase.from('cohort_memberships').select('*').eq('user_id', user.id),
          supabase
            .from('announcements')
            .select('*')
            .order('is_pinned', { ascending: false })
            .order('published_at', { ascending: false })
            .limit(5),
        ])

        if (!active) return

        const firstError =
          taskRes.error ??
          subRes.error ??
          logRes.error ??
          docRes.error ??
          certRes.error ??
          memRes.error ??
          annRes.error

        if (firstError) {
          setError(firstError.message)
          return
        }

        setSummary({
          tasks: taskRes.count ?? 0,
          submissions: subRes.count ?? 0,
          logs: logRes.count ?? 0,
          documents: docRes.count ?? 0,
          certificates: certRes.count ?? 0,
        })
        setMemberships(memRes.data ?? [])
        setAnnouncements(annRes.data ?? [])
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.')
      }
    }

    void load()
    return () => {
      active = false
    }
  }, [user])

  const firstName = profile?.full_name?.split(' ')[0] || 'Intern'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Welcome, {firstName}
            </h1>
            <Badge tone="success">Intern Portal</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Track your tasks, attendance, daily progress logs, documents, and certificates in one
            place.
          </p>
        </div>

        <Link
          to="/profile"
          className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"
        >
          <UserCircle2 className="h-4 w-4 text-brand-600" />
          Manage Profile
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {error && (
        <Alert tone="danger" title="Could not load your overview">
          {error}
        </Alert>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Assigned Tasks"
          value={summary ? summary.tasks : '—'}
          hint={`${summary?.submissions ?? 0} submitted`}
          icon={<ClipboardCheck className="h-5 w-5" />}
          tone="brand"
        />
        <StatCard
          label="Daily Logs"
          value={summary ? summary.logs : '—'}
          hint="Standup entries submitted"
          icon={<BookOpen className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Documents"
          value={summary ? summary.documents : '—'}
          hint="Private vault records"
          icon={<FileText className="h-5 w-5" />}
          tone="slate"
        />
        <StatCard
          label="Certificates"
          value={summary ? summary.certificates : '—'}
          hint="Issued certificates"
          icon={<Award className="h-5 w-5" />}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Announcements"
            description="Published updates targeted to your role or cohort."
          />
          <CardContent className="p-0">
            {announcements.length === 0 ? (
              <EmptyState
                icon={<Megaphone className="h-6 w-6" />}
                title="You're all caught up"
                description="Published announcements from program administrators will appear here."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {announcements.map((item) => (
                  <li key={item.id} className="px-5 py-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">{item.title}</p>
                      {item.is_pinned && <Badge tone="brand">Pinned</Badge>}
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2">{item.body}</p>
                    <p className="text-[11px] text-slate-400">{formatDate(item.published_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Program Status"
            description="Account & cohort enrollment details."
          />
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
                <p className="text-slate-500">Intern Code</p>
                <p className="mt-1 font-semibold text-slate-900 font-mono">
                  {profile?.intern_code ?? 'Pending'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
                <p className="text-slate-500">Account Status</p>
                <p className="mt-1 font-semibold text-slate-900 capitalize">
                  {profile?.status ?? 'active'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
                <p className="text-slate-500">Joined</p>
                <p className="mt-1 font-semibold text-slate-900 tabular-nums">
                  {formatDate(profile?.joined_at)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
                <p className="text-slate-500">Active Cohorts</p>
                <p className="mt-1 font-semibold text-slate-900 tabular-nums">
                  {memberships.length}
                </p>
              </div>
            </div>

            {memberships.length === 0 && (
              <div className="flex items-start gap-2.5 rounded-lg bg-sky-50 border border-sky-200 p-3 text-xs text-sky-900">
                <CalendarCheck2 className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                <p>
                  You haven&apos;t been enrolled in a cohort yet. Once an administrator assigns your
                  cohort, tasks and resources will appear here automatically.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
