import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { getHomeRouteForRole, useAuth } from '@/context/AuthContext'

export function NotFoundPage() {
  const { user, role } = useAuth()
  const home = user && role ? getHomeRouteForRole(role) : '/login'

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
      <div className="h-12 w-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-4">
        <Compass className="h-6 w-6" />
      </div>
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">404</p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-slate-500">
        The route you requested does not exist or has moved.
      </p>
      <Link to={home} className="mt-6">
        <Button>Return home</Button>
      </Link>
    </div>
  )
}
