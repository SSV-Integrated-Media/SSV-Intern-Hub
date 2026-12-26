import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Bell, LogOut, Menu, Search, ShieldCheck, X } from 'lucide-react'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { Badge } from '@/components/ui/Badge'
import { useAuth } from '@/context/AuthContext'
import type { NavItem } from '@/config/navigation'
import { cn, formatRelativeDateTime, getInitials } from '@/lib/cn'
import { supabase } from '@/lib/supabase'
import type { AppRole, NotificationRow } from '@/types/database'

const ROLE_LABELS: Record<AppRole, { label: string; tone: 'brand' | 'info' | 'success' | 'warning' }> = {
  admin: { label: 'Admin', tone: 'brand' },
  mentor: { label: 'Mentor', tone: 'info' },
  developer: { label: 'Developer', tone: 'info' },
  tester: { label: 'QA Tester', tone: 'warning' },
  intern: { label: 'Intern', tone: 'success' },
}

interface SearchHit {
  type: 'Project' | 'Task' | 'Bug' | 'Test Case' | 'Intern'
  title: string
  subtitle: string
  to: string
}

export function AppShell({
  navItems,
  portalLabel,
  children,
}: {
  navItems: NavItem[]
  portalLabel: string
  children: ReactNode
}) {
  const { profile, role, user, signOut } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const [unreadCount, setUnreadCount] = useState(0)
  const [notifOpen, setNotifOpen] = useState(false)
  const [recentNotifs, setRecentNotifs] = useState<NotificationRow[]>([])
  const notifRef = useRef<HTMLDivElement>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchResults, setSearchResults] = useState<SearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)

  const loadNotifications = useCallback(async () => {
    if (!user) return
    const [listRes, countRes] = await Promise.all([
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(8),
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false),
    ])
    if (!listRes.error) setRecentNotifs(listRes.data ?? [])
    if (!countRes.error) setUnreadCount(countRes.count ?? 0)
  }, [user])

  useEffect(() => {
    if (!user) return
    void loadNotifications()

    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => {
          void loadNotifications()
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [user, loadNotifications])

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false)
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [])

  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 2 || !user) {
      setSearchResults([])
      return
    }
    let active = true
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const pattern = `%${q}%`
        const [projRes, taskRes, bugRes, tcRes, dirRes] = await Promise.all([
          supabase.from('projects').select('id, project_code, name').or(`name.ilike.${pattern},project_code.ilike.${pattern}`).limit(4),
          supabase.from('tasks').select('id, task_code, title').or(`title.ilike.${pattern},task_code.ilike.${pattern}`).limit(5),
          supabase.from('bugs').select('id, bug_code, title').or(`title.ilike.${pattern},bug_code.ilike.${pattern}`).limit(5),
          supabase.from('test_cases').select('id, tc_code, scenario').or(`scenario.ilike.${pattern},tc_code.ilike.${pattern}`).limit(4),
          supabase.rpc('get_team_directory'),
        ])
        if (!active) return
        const hits: SearchHit[] = []
        for (const p of projRes.data ?? []) hits.push({ type: 'Project', title: p.name, subtitle: p.project_code, to: `/projects/${p.id}` })
        for (const t of taskRes.data ?? []) hits.push({ type: 'Task', title: t.title, subtitle: t.task_code ?? 'Task', to: '/tasks' })
        for (const b of bugRes.data ?? []) hits.push({ type: 'Bug', title: b.title, subtitle: b.bug_code, to: '/bugs' })
        for (const tc of tcRes.data ?? []) hits.push({ type: 'Test Case', title: tc.scenario, subtitle: tc.tc_code, to: '/test-cases' })
        if (role === 'admin' || role === 'mentor') {
          const lower = q.toLowerCase()
          for (const u of (dirRes.data ?? []).filter((m) => m.full_name.toLowerCase().includes(lower)).slice(0, 4)) {
            hits.push({ type: 'Intern', title: u.full_name, subtitle: u.role ?? 'user', to: `/interns/${u.id}` })
          }
        }
        setSearchResults(hits)
      } finally {
        if (active) setSearching(false)
      }
    }, 250)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [searchQuery, user, role])

  const markAllRead = async () => {
    if (!user) return
    await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('is_read', false)
    void loadNotifications()
  }

  const groupedNav = useMemo(() => {
    const visible = navItems.filter((item) => (role ? item.roles.includes(role) : false))
    const groups = new Map<string, NavItem[]>()
    for (const item of visible) {
      const existing = groups.get(item.section) ?? []
      existing.push(item)
      groups.set(item.section, existing)
    }
    return Array.from(groups.entries())
  }, [navItems, role])

  const handleSignOut = async () => {
    setSigningOut(true)
    await signOut()
    navigate('/login', { replace: true })
  }

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'User'
  const roleMeta = role ? ROLE_LABELS[role] : null

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/80">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 shrink-0">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Role portal indicator */}
      <div className="px-3.5 pt-3 pb-2 shrink-0">
        <div className="flex items-center gap-2 rounded-lg bg-slate-50/90 px-3 py-2 border border-slate-200/70">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-600 shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 truncate">
            {portalLabel}
          </span>
        </div>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-5" aria-label="Sidebar navigation">
        {groupedNav.map(([section, items]) => (
          <div key={section}>
            <p className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              {section}
            </p>
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/admin' || item.to === '/developer' || item.to === '/tester' || item.to === '/intern'}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'relative flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all',
                          isActive
                            ? 'bg-brand-50 text-brand-700 font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full before:bg-brand-600'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        )
                      }
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.to === '/notifications' && unreadCount > 0 && (
                        <span className="rounded-full bg-brand-600 text-white text-[10px] font-semibold px-1.5 py-0.5 min-w-5 text-center tabular-nums">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Account footer */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/40 shrink-0">
        <div className="flex items-center gap-2.5 rounded-xl p-2 bg-white border border-slate-200/75 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="h-8 w-8 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-[11px] font-bold shrink-0">
            {getInitials(displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
            <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen flex bg-[#f4f6f9]">
      <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-screen print:hidden">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative w-full max-w-md hidden sm:block" ref={searchRef}>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setSearchOpen(true)
                }}
                placeholder="Search projects, tasks, bugs, test cases..."
                className="w-full h-9.5 rounded-xl border border-slate-200/90 bg-slate-50/90 pl-10 pr-3.5 text-xs text-slate-900 placeholder:text-slate-400 transition-all focus:bg-white focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/15"
              />
              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute top-11.5 left-0 right-0 rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden z-40">
                  {searching ? (
                    <p className="p-3.5 text-xs text-slate-500">Searching authorized records...</p>
                  ) : searchResults.length === 0 ? (
                    <p className="p-3.5 text-xs text-slate-500">No matching records found.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {searchResults.map((hit, idx) => (
                        <li key={`${hit.type}-${hit.to}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchOpen(false)
                              setSearchQuery('')
                              navigate(hit.to)
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">{hit.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">{hit.subtitle}</p>
                            </div>
                            <Badge tone="neutral">{hit.type}</Badge>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative h-9 w-9 rounded-lg border border-slate-200/80 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 w-80 max-w-[90vw] rounded-xl bg-white border border-slate-200 shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        className="text-[11px] font-semibold text-brand-600 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {recentNotifs.length === 0 ? (
                      <p className="p-5 text-xs text-slate-500 text-center">No notifications yet.</p>
                    ) : (
                      recentNotifs.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.is_read) {
                              await supabase
                                .from('notifications')
                                .update({ is_read: true, read_at: new Date().toISOString() })
                                .eq('id', n.id)
                              void loadNotifications()
                            }
                            setNotifOpen(false)
                            if (n.link_path) navigate(n.link_path)
                          }}
                          className={cn(
                            'w-full px-4 py-3 text-left hover:bg-slate-50 cursor-pointer',
                            !n.is_read && 'bg-brand-50/45'
                          )}
                        >
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                          <p className="text-[10px] text-slate-400 mt-1">{formatRelativeDateTime(n.created_at)}</p>
                        </button>
                      ))
                    )}
                  </div>
                  <Link
                    to="/notifications"
                    onClick={() => setNotifOpen(false)}
                    className="block px-4 py-2.5 text-center text-[11px] font-semibold text-brand-600 bg-slate-50 hover:bg-slate-100 border-t border-slate-100"
                  >
                    View all notifications
                  </Link>
                </div>
              )}
            </div>

            <div className="h-6 w-px bg-slate-200 hidden sm:block" />

            <Link
              to="/profile"
              className="flex items-center gap-2.5 rounded-lg px-2 py-1 hover:bg-slate-100/80 transition-colors"
            >
              <div className="h-8 w-8 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                {getInitials(displayName)}
              </div>
              <div className="hidden md:block leading-tight text-left">
                <p className="text-xs font-semibold text-slate-900 max-w-36 truncate">{displayName}</p>
                {roleMeta && (
                  <p className="text-[10px] font-medium text-slate-500">{roleMeta.label}</p>
                )}
              </div>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
