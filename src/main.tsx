import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { isSupabaseConfigured } from '@/lib/env'

function MissingEnvScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] p-6">
      <div className="max-w-lg w-full rounded-2xl bg-white border border-slate-200 shadow-sm p-7 space-y-4">
        <div className="flex items-center gap-3">
          <img src="/ssv-logo.jpg" alt="SSV Intern Hub" className="h-10 w-10 rounded-xl object-contain border border-slate-200 p-0.5" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Configuration Required</h1>
            <p className="text-xs text-slate-500">SSV Intern Hub</p>
          </div>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Supabase environment variables are missing in this deployment. Add the following keys in your hosting settings (e.g. <strong>Netlify → Site configuration → Environment variables</strong>) and trigger a new deploy:
        </p>
        <ul className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-xs font-mono text-slate-800 space-y-1.5">
          <li>VITE_SUPABASE_URL</li>
          <li>VITE_SUPABASE_PUBLISHABLE_KEY</li>
        </ul>
      </div>
    </div>
  )
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error is displayed gracefully to the user
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] p-6">
          <div className="max-w-lg w-full rounded-2xl bg-white border border-rose-200 shadow-sm p-7 space-y-3">
            <h1 className="text-lg font-semibold text-slate-900">Something went wrong</h1>
            <p className="text-xs font-mono text-rose-700 bg-rose-50 rounded-lg p-3 break-words">
              {this.state.message || 'Unexpected runtime error.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Reload page
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isSupabaseConfigured ? <App /> : <MissingEnvScreen />}
    </ErrorBoundary>
  </StrictMode>
)
