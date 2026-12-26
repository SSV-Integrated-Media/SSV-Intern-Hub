import {
  Award,
  BarChart3,
  Bell,
  Bug,
  CalendarCheck2,
  ClipboardCheck,
  FileSpreadsheet,
  FlaskConical,
  FolderKanban,
  LayoutDashboard,
  NotebookPen,
  PlaneTakeoff,
  Settings,
  ShieldCheck,
  UserCircle2,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { AppRole } from '@/types/database'

export interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  roles: AppRole[]
  section: string
}

const ALL_AUTH_ROLES: AppRole[] = ['admin', 'mentor', 'developer', 'tester', 'intern']

export const APP_NAV_ITEMS: NavItem[] = [
  { label: 'Admin Dashboard', to: '/admin', icon: LayoutDashboard, roles: ['admin', 'mentor'], section: 'Overview' },
  { label: 'Developer Dashboard', to: '/developer', icon: LayoutDashboard, roles: ['developer'], section: 'Overview' },
  { label: 'Tester Dashboard', to: '/tester', icon: LayoutDashboard, roles: ['tester'], section: 'Overview' },
  { label: 'Intern Dashboard', to: '/intern', icon: LayoutDashboard, roles: ['intern'], section: 'Overview' },

  { label: 'Interns & Team', to: '/interns', icon: Users, roles: ['admin', 'mentor'], section: 'Workspace' },
  { label: 'Projects', to: '/projects', icon: FolderKanban, roles: ALL_AUTH_ROLES, section: 'Workspace' },
  { label: 'Tasks', to: '/tasks', icon: ClipboardCheck, roles: ALL_AUTH_ROLES, section: 'Workspace' },

  { label: 'Bug Tracker', to: '/bugs', icon: Bug, roles: ALL_AUTH_ROLES, section: 'Quality & Delivery' },
  { label: 'Test Cases', to: '/test-cases', icon: FlaskConical, roles: ['admin', 'mentor', 'tester', 'developer'], section: 'Quality & Delivery' },
  { label: 'Daily Reports', to: '/daily-reports', icon: NotebookPen, roles: ALL_AUTH_ROLES, section: 'Quality & Delivery' },

  { label: 'Attendance', to: '/attendance', icon: CalendarCheck2, roles: ALL_AUTH_ROLES, section: 'HR & Growth' },
  { label: 'Leave Requests', to: '/leave', icon: PlaneTakeoff, roles: ALL_AUTH_ROLES, section: 'HR & Growth' },
  { label: 'Performance', to: '/performance', icon: Award, roles: ALL_AUTH_ROLES, section: 'HR & Growth' },
  { label: 'Notifications', to: '/notifications', icon: Bell, roles: ALL_AUTH_ROLES, section: 'HR & Growth' },

  { label: 'Reports & Exports', to: '/reports', icon: FileSpreadsheet, roles: ['admin', 'mentor'], section: 'Analytics & Admin' },
  { label: 'Roles & Audit Log', to: '/admin/security', icon: ShieldCheck, roles: ['admin'], section: 'Analytics & Admin' },
  { label: 'Settings', to: '/settings', icon: Settings, roles: ['admin'], section: 'Analytics & Admin' },
  { label: 'My Profile', to: '/profile', icon: UserCircle2, roles: ALL_AUTH_ROLES, section: 'Account' },
]

export const QUICK_ICONS = {
  BarChart3,
}
