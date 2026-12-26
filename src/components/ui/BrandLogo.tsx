import { useBranding } from '@/context/BrandingContext'
import { cn } from '@/lib/cn'

export function BrandLogo({
  size = 'md',
  inverted = false,
}: {
  size?: 'sm' | 'md' | 'lg'
  inverted?: boolean
}) {
  const { branding, logoUrl } = useBranding()
  const activeLogoSrc = logoUrl || '/ssv-logo.jpg'

  const boxClass = {
    sm: 'h-9 w-9 rounded-lg',
    md: 'h-10 w-10 rounded-xl',
    lg: 'h-12 w-12 rounded-xl',
  }[size]

  return (
    <div className="inline-flex items-center gap-2.5 select-none min-w-0">
      <div
        className={cn(
          'flex items-center justify-center shrink-0 overflow-hidden bg-white border p-0.5',
          inverted ? 'border-white/25 shadow-sm' : 'border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.05)]',
          boxClass
        )}
      >
        <img
          src={activeLogoSrc}
          alt={branding.app_name}
          className="h-full w-full object-contain"
        />
      </div>
      <div className="leading-tight min-w-0">
        <p
          className={cn(
            'font-semibold tracking-tight truncate',
            inverted ? 'text-white' : 'text-slate-900',
            size === 'sm' ? 'text-sm' : 'text-[16px]'
          )}
        >
          {branding.app_name}
        </p>
        <p className={cn('text-[11px] truncate', inverted ? 'text-brand-200' : 'text-slate-500')}>
          {branding.company_name}
        </p>
      </div>
    </div>
  )
}
