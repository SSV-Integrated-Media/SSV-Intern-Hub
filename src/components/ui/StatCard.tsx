import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
  className,
}: {
  label: string
  value: string | number
  hint?: string
  icon: ReactNode
  tone?: 'brand' | 'emerald' | 'amber' | 'rose' | 'slate'
  className?: string
}) {
  const iconTone = {
    brand: 'bg-brand-50 text-brand-600 ring-brand-100',
    emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    amber: 'bg-amber-50 text-amber-600 ring-amber-100',
    rose: 'bg-rose-50 text-rose-600 ring-rose-100',
    slate: 'bg-slate-100 text-slate-600 ring-slate-200/80',
  }[tone]

  return (
    <div
      className={cn(
        'group bg-white rounded-xl border border-slate-200/85 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_4px_12px_rgba(15,23,42,0.06)] hover:border-slate-300/90 transition-all',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
          {label}
        </p>
        <div
          className={cn(
            'h-8 w-8 rounded-lg ring-1 ring-inset flex items-center justify-center shrink-0 transition-transform group-hover:scale-105',
            iconTone
          )}
        >
          {icon}
        </div>
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <p className="text-[26px] leading-none font-bold tracking-tight text-slate-900 tabular-nums">
          {value}
        </p>
      </div>
      {hint && <p className="mt-2 text-[11px] text-slate-500 truncate">{hint}</p>}
    </div>
  )
}
