import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { PageLoader } from '@/components/ui/Feedback'
import { getHomeRouteForRole, useAuth } from '@/context/AuthContext'
import type { AppRole } from '@/types/database'

interface ProtectedRouteProps {
  allowedRoles?: AppRole[]
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, profile, role, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <PageLoader label="Verifying your session..." />
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (profile?.status === 'suspended') {
    return <Navigate to="/unauthorized?reason=suspended" replace />
  }

  if (!role) {
    return <Navigate to="/unauthorized?reason=no-role" replace />
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    const fallback = getHomeRouteForRole(role)
    if (fallback === location.pathname) {
      return <Navigate to="/unauthorized" replace />
    }
    return <Navigate to="/unauthorized?reason=forbidden" replace />
  }

  return <Outlet />
}

export function PublicOnlyRoute() {
  const { user, role, isLoading } = useAuth()

  if (isLoading) {
    return <PageLoader label="Checking session..." />
  }

  if (user && role) {
    return <Navigate to={getHomeRouteForRole(role)} replace />
  }

  return <Outlet />
}
