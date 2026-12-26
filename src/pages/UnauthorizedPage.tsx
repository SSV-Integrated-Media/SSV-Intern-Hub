import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { getHomeRouteForRole, useAuth } from '@/context/AuthContext'

export function UnauthorizedPage() {
  const [params] = useSearchParams()
  const { user, role, signOut } = useAuth()
  const navigate = useNavigate()
  const reason = params.get('reason')

  const copy =
    reason === 'suspended'
      ? {
          title: 'Account suspended',
          description:
            'Your SSV Intern Hub account is currently suspended. Contact an administrator to restore access.',
        }
      : reason === 'no-role'
        ? {
            title: 'No role assigned',
            description:
              'Your account is authenticated, but no portal role is assigned yet. Please contact an administrator.',
          }
        : {
            title: 'Access restricted',
            description:
              'You do not have permission to view that section with your current role.',
          }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <Card className="w-full max-w-md text-center">
        <CardContent className="py-10 space-y-4">
          <div className="mx-auto h-12 w-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">{copy.title}</h1>
          <p className="text-sm text-slate-500 leading-relaxed">{copy.description}</p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {user && role && reason !== 'suspended' && (
              <Link to={getHomeRouteForRole(role)}>
                <Button>Go to my dashboard</Button>
              </Link>
            )}
            <Button
              variant="outline"
              onClick={async () => {
                await signOut()
                navigate('/login', { replace: true })
              }}
            >
              Sign out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
