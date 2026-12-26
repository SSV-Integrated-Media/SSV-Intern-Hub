import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute, PublicOnlyRoute } from '@/components/auth/ProtectedRoute'
import { AppShell } from '@/components/layout/AppShell'
import { PageLoader } from '@/components/ui/Feedback'
import { APP_NAV_ITEMS } from '@/config/navigation'
import { AuthProvider, getHomeRouteForRole, useAuth } from '@/context/AuthContext'
import { BrandingProvider } from '@/context/BrandingContext'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { UnauthorizedPage } from '@/pages/UnauthorizedPage'
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage'
import { SecurityAuditPage } from '@/pages/admin/SecurityAuditPage'
import { SettingsPage } from '@/pages/admin/SettingsPage'
import { DeveloperDashboardPage } from '@/pages/developer/DeveloperDashboardPage'
import { AttendancePage } from '@/pages/hr/AttendancePage'
import { LeavePage } from '@/pages/hr/LeavePage'
import { PerformancePage } from '@/pages/hr/PerformancePage'
import { InternDashboardPage } from '@/pages/intern/InternDashboardPage'
import { InternProfilePage } from '@/pages/intern/InternProfilePage'
import { InternDetailPage } from '@/pages/interns/InternDetailPage'
import { InternsPage } from '@/pages/interns/InternsPage'
import { NotificationsPage } from '@/pages/notifications/NotificationsPage'
import { ProjectDetailPage } from '@/pages/projects/ProjectDetailPage'
import { ProjectsPage } from '@/pages/projects/ProjectsPage'
import { BugsPage } from '@/pages/qa/BugsPage'
import { TestCasesPage } from '@/pages/qa/TestCasesPage'
import { DailyReportsPage } from '@/pages/reports/DailyReportsPage'
import { ReportsAnalyticsPage } from '@/pages/reports/ReportsAnalyticsPage'
import { TasksPage } from '@/pages/tasks/TasksPage'
import { TesterDashboardPage } from '@/pages/tester/TesterDashboardPage'

function RootRedirect() {
  const { user, role, isLoading } = useAuth()
  if (isLoading) return <PageLoader label="Loading SSV Intern Hub..." />
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={getHomeRouteForRole(role)} replace />
}

function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const { role } = useAuth()
  const portalLabel =
    role === 'admin'
      ? 'Admin Console'
      : role === 'mentor'
        ? 'Mentor Console'
        : role === 'developer'
          ? 'Developer Hub'
          : role === 'tester'
            ? 'QA Workspace'
            : 'Intern Portal'
  return (
    <AppShell navItems={APP_NAV_ITEMS} portalLabel={portalLabel}>
      {children}
    </AppShell>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <BrandingProvider>
          <Routes>
          <Route path="/" element={<RootRedirect />} />

          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
          </Route>

          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* Admin / Mentor Dashboards */}
          <Route element={<ProtectedRoute allowedRoles={['admin', 'mentor']} />}>
            <Route path="/admin" element={<AuthenticatedShell><AdminDashboardPage /></AuthenticatedShell>} />
            <Route path="/interns" element={<AuthenticatedShell><InternsPage /></AuthenticatedShell>} />
            <Route path="/interns/:id" element={<AuthenticatedShell><InternDetailPage /></AuthenticatedShell>} />
            <Route path="/reports" element={<AuthenticatedShell><ReportsAnalyticsPage /></AuthenticatedShell>} />
          </Route>

          {/* Admin-only Security & Settings */}
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin/security" element={<AuthenticatedShell><SecurityAuditPage /></AuthenticatedShell>} />
            <Route path="/settings" element={<AuthenticatedShell><SettingsPage /></AuthenticatedShell>} />
          </Route>

          {/* Role-specific home dashboards */}
          <Route element={<ProtectedRoute allowedRoles={['developer']} />}>
            <Route path="/developer" element={<AuthenticatedShell><DeveloperDashboardPage /></AuthenticatedShell>} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['tester']} />}>
            <Route path="/tester" element={<AuthenticatedShell><TesterDashboardPage /></AuthenticatedShell>} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['intern']} />}>
            <Route path="/intern" element={<AuthenticatedShell><InternDashboardPage /></AuthenticatedShell>} />
          </Route>

          {/* Shared Authenticated Modules (RLS enforced server-side) */}
          <Route element={<ProtectedRoute allowedRoles={['admin', 'mentor', 'developer', 'tester', 'intern']} />}>
            <Route path="/projects" element={<AuthenticatedShell><ProjectsPage /></AuthenticatedShell>} />
            <Route path="/projects/:id" element={<AuthenticatedShell><ProjectDetailPage /></AuthenticatedShell>} />
            <Route path="/tasks" element={<AuthenticatedShell><TasksPage /></AuthenticatedShell>} />
            <Route path="/bugs" element={<AuthenticatedShell><BugsPage /></AuthenticatedShell>} />
            <Route path="/test-cases" element={<AuthenticatedShell><TestCasesPage /></AuthenticatedShell>} />
            <Route path="/daily-reports" element={<AuthenticatedShell><DailyReportsPage /></AuthenticatedShell>} />
            <Route path="/attendance" element={<AuthenticatedShell><AttendancePage /></AuthenticatedShell>} />
            <Route path="/leave" element={<AuthenticatedShell><LeavePage /></AuthenticatedShell>} />
            <Route path="/performance" element={<AuthenticatedShell><PerformancePage /></AuthenticatedShell>} />
            <Route path="/notifications" element={<AuthenticatedShell><NotificationsPage /></AuthenticatedShell>} />
            <Route path="/profile" element={<AuthenticatedShell><InternProfilePage /></AuthenticatedShell>} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrandingProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
