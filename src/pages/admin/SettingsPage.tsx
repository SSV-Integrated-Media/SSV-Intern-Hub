import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  Building2,
  Bug,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Alert } from '@/components/ui/Feedback'
import { Input } from '@/components/ui/Input'
import { useAuth } from '@/context/AuthContext'
import { useBranding } from '@/context/BrandingContext'
import { cn, formatDate } from '@/lib/cn'
import { STORAGE_BUCKETS, getPrivateSignedUrl, supabase, uploadPrivateFile } from '@/lib/supabase'
import type { AppSettingRow } from '@/types/database'

type TabKey =
  | 'branding'
  | 'work_schedule'
  | 'holidays'
  | 'task_categories'
  | 'bug_config'
  | 'evaluation_templates'
  | 'notification_prefs'

interface BrandingValue {
  company_name: string
  app_name: string
  short_name: string
  primary_color: string
  secondary_color: string
  logo_path?: string | null
}

interface WorkScheduleValue {
  start_time: string
  end_time: string
  hours_per_day: number
  working_days: string[]
}

interface HolidayItem {
  date: string
  name: string
}

interface TaskCategoriesValue {
  development: string[]
  testing: string[]
  other: string[]
}

interface BugConfigValue {
  severities: string[]
  priorities: string[]
}

interface EvalCriterionItem {
  key: string
  label: string
  weight: number
}

interface EvalTemplatesValue {
  developer: EvalCriterionItem[]
  tester: EvalCriterionItem[]
}

interface NotificationPrefsValue {
  realtime_enabled: boolean
  email_digest: boolean
  deadline_reminder_hours: number
}

const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const TABS: Array<{ key: TabKey; label: string; icon: typeof Building2 }> = [
  { key: 'branding', label: 'Branding', icon: Building2 },
  { key: 'work_schedule', label: 'Work Schedule', icon: Clock },
  { key: 'holidays', label: 'Holidays', icon: CalendarDays },
  { key: 'task_categories', label: 'Task Categories', icon: Layers },
  { key: 'bug_config', label: 'Bug Config', icon: Bug },
  { key: 'evaluation_templates', label: 'Evaluations', icon: ClipboardList },
  { key: 'notification_prefs', label: 'Notifications', icon: Bell },
]

function slugifyKey(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string
  description: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-xs text-slate-500 mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer',
          checked ? 'bg-brand-600' : 'bg-slate-300'
        )}
      >
        <span
          className={cn(
            'inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5',
            checked ? 'translate-x-5.5' : 'translate-x-0.5'
          )}
        />
      </button>
    </div>
  )
}

function ChipListEditor({
  title,
  description,
  items,
  placeholder,
  onChange,
}: {
  title: string
  description?: string
  items: string[]
  placeholder: string
  onChange: (next: string[]) => void
}) {
  const [draft, setDraft] = useState('')

  const handleAdd = () => {
    const clean = draft.trim()
    if (!clean) return
    if (items.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      setDraft('')
      return
    }
    onChange([...items, clean])
    setDraft('')
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-4">
      <div>
        <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
        {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {items.length === 0 ? (
          <p className="text-xs text-slate-400">No items added yet.</p>
        ) : (
          items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 shadow-2xs"
            >
              {item}
              <button
                type="button"
                onClick={() => onChange(items.filter((x) => x !== item))}
                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                aria-label={`Remove ${item}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))
        )}
      </div>
      <div className="flex gap-2 max-w-md">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleAdd()
            }
          }}
          placeholder={placeholder}
          className="flex-1 h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs focus:border-brand-600 focus:outline-none"
        />
        <Button size="sm" variant="outline" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={handleAdd}>
          Add
        </Button>
      </div>
    </div>
  )
}

export function SettingsPage() {
  const { user } = useAuth()
  const { refreshBranding } = useBranding()
  const [activeTab, setActiveTab] = useState<TabKey>('branding')
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<TabKey | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [uploadingLogo, setUploadingLogo] = useState(false)

  // Typed state for each settings group
  const [branding, setBranding] = useState<BrandingValue>({
    company_name: 'Sai Shree Visionary Integrated Media',
    app_name: 'SSV Intern Hub',
    short_name: 'SSV',
    primary_color: '#4f46e5',
    secondary_color: '#1e1b4b',
    logo_path: null,
  })
  const [schedule, setSchedule] = useState<WorkScheduleValue>({
    start_time: '09:30',
    end_time: '18:30',
    hours_per_day: 8,
    working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  })
  const [holidays, setHolidays] = useState<HolidayItem[]>([])
  const [newHolidayDate, setNewHolidayDate] = useState('')
  const [newHolidayName, setNewHolidayName] = useState('')
  const [taskCategories, setTaskCategories] = useState<TaskCategoriesValue>({
    development: [],
    testing: [],
    other: [],
  })
  const [bugConfig, setBugConfig] = useState<BugConfigValue>({
    severities: ['critical', 'high', 'medium', 'low'],
    priorities: ['critical', 'high', 'medium', 'low'],
  })
  const [evalTemplates, setEvalTemplates] = useState<EvalTemplatesValue>({
    developer: [],
    tester: [],
  })
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefsValue>({
    realtime_enabled: true,
    email_digest: false,
    deadline_reminder_hours: 24,
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data, error: qErr } = await supabase.from('app_settings').select('*').order('key')
      if (qErr) {
        setError(qErr.message)
        return
      }
      for (const row of (data ?? []) as AppSettingRow[]) {
        const val = row.value as Record<string, unknown>
        if (row.key === 'branding' && val) {
          const b = val as unknown as BrandingValue
          setBranding(b)
          if (b.logo_path) {
            const url = await getPrivateSignedUrl(STORAGE_BUCKETS.COMPANY_ASSETS, b.logo_path)
            setLogoPreviewUrl(url)
          } else {
            setLogoPreviewUrl(null)
          }
        } else if (row.key === 'work_schedule' && val) {
          setSchedule(val as unknown as WorkScheduleValue)
        } else if (row.key === 'holidays' && Array.isArray(row.value)) {
          const sorted = [...(row.value as HolidayItem[])].sort((a, b) => a.date.localeCompare(b.date))
          setHolidays(sorted)
        } else if (row.key === 'task_categories' && val) {
          setTaskCategories(val as unknown as TaskCategoriesValue)
        } else if (row.key === 'bug_config' && val) {
          setBugConfig(val as unknown as BugConfigValue)
        } else if (row.key === 'evaluation_templates' && val) {
          setEvalTemplates(val as unknown as EvalTemplatesValue)
        } else if (row.key === 'notification_prefs' && val) {
          setNotifPrefs(val as unknown as NotificationPrefsValue)
        }
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const saveSetting = async (key: TabKey, value: unknown, label: string) => {
    setError(null)
    setFeedback(null)
    setSavingKey(key)
    try {
      const { error: uErr } = await supabase
        .from('app_settings')
        .upsert({ key, value, updated_by: user?.id ?? null }, { onConflict: 'key' })
      if (uErr) {
        setError(uErr.message)
        return
      }
      setFeedback(`${label} saved successfully.`)
      if (key === 'branding') {
        await refreshBranding()
      }
    } finally {
      setSavingKey(null)
    }
  }

  const handleLogoUpload = async (file: File) => {
    setError(null)
    setUploadingLogo(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
      const path = `branding/logo-${Date.now()}.${ext}`
      const res = await uploadPrivateFile(STORAGE_BUCKETS.COMPANY_ASSETS, path, file)
      if (res.error || !res.path) {
        setError(res.error ?? 'Failed to upload logo.')
        return
      }
      const next = { ...branding, logo_path: res.path }
      setBranding(next)
      const url = await getPrivateSignedUrl(STORAGE_BUCKETS.COMPANY_ASSETS, res.path)
      setLogoPreviewUrl(url)
      await saveSetting('branding', next, 'Company logo')
    } finally {
      setUploadingLogo(false)
    }
  }

  const addHoliday = () => {
    if (!newHolidayDate || !newHolidayName.trim()) {
      setError('Enter both a holiday date and name.')
      return
    }
    setError(null)
    const next = [...holidays, { date: newHolidayDate, name: newHolidayName.trim() }].sort((a, b) =>
      a.date.localeCompare(b.date)
    )
    setHolidays(next)
    setNewHolidayDate('')
    setNewHolidayName('')
  }

  const toggleDay = (day: string) => {
    const exists = schedule.working_days.includes(day)
    const nextDays = exists
      ? schedule.working_days.filter((d) => d !== day)
      : WEEK_DAYS.filter((d) => d === day || schedule.working_days.includes(d))
    setSchedule({ ...schedule, working_days: nextDays })
  }

  const renderCriteriaEditor = (roleKey: 'developer' | 'tester', title: string) => {
    const list = evalTemplates[roleKey]
    const totalWeight = list.reduce((sum, c) => sum + (Number(c.weight) || 0), 0)
    const updateRow = (idx: number, patch: Partial<EvalCriterionItem>) => {
      const next = list.map((item, i) => (i === idx ? { ...item, ...patch } : item))
      setEvalTemplates({ ...evalTemplates, [roleKey]: next })
    }
    const addRow = () => {
      setEvalTemplates({
        ...evalTemplates,
        [roleKey]: [...list, { key: `criterion_${list.length + 1}`, label: '', weight: 0 }],
      })
    }
    const removeRow = (idx: number) => {
      setEvalTemplates({
        ...evalTemplates,
        [roleKey]: list.filter((_, i) => i !== idx),
      })
    }

    return (
      <div className="space-y-3 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
            <p className="text-xs text-slate-500">Each criterion is rated on a 1–5 scale and weighted toward 100.</p>
          </div>
          <Badge tone={totalWeight === 100 ? 'success' : 'warning'}>
            Total Weight: {totalWeight}%
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 uppercase font-semibold">
              <tr>
                <th className="py-2 pr-3">Criterion Label</th>
                <th className="py-2 px-3 w-40">Key</th>
                <th className="py-2 px-3 w-28">Weight (%)</th>
                <th className="py-2 pl-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((c, idx) => (
                <tr key={idx}>
                  <td className="py-2 pr-3">
                    <input
                      value={c.label}
                      onChange={(e) => {
                        const nextLabel = e.target.value
                        updateRow(idx, {
                          label: nextLabel,
                          key: c.key.startsWith('criterion_') ? slugifyKey(nextLabel) || c.key : c.key,
                        })
                      }}
                      placeholder="e.g. Code quality"
                      className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-brand-600 focus:outline-none"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      value={c.key}
                      onChange={(e) => updateRow(idx, { key: slugifyKey(e.target.value) })}
                      className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11px] text-slate-600"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={c.weight}
                      onChange={(e) => updateRow(idx, { weight: Number(e.target.value) })}
                      className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs tabular-nums focus:border-brand-600 focus:outline-none"
                    />
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label="Remove criterion"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Button size="sm" variant="outline" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={addRow}>
          Add Criterion
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Application Settings</h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure organization branding, working hours, holidays, workflows, evaluation weights, and notifications.
          </p>
        </div>
        <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} isLoading={loading} onClick={() => void load()}>
          Reload
        </Button>
      </div>

      {error && <Alert tone="danger" title="Could not save">{error}</Alert>}
      {feedback && (
        <Alert tone="success" title="Saved">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" /> {feedback}
          </span>
        </Alert>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {TABS.map((t) => {
          const Icon = t.icon
          const active = activeTab === t.key
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setActiveTab(t.key)
                setFeedback(null)
                setError(null)
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
                active
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* 1. Branding */}
      {activeTab === 'branding' && (
        <Card>
          <CardHeader
            title="Organization & Branding"
            description="Company identity and colour palette stored in public.app_settings."
            action={
              <Button size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} isLoading={savingKey === 'branding'} onClick={() => void saveSetting('branding', branding, 'Branding settings')}>
                Save Changes
              </Button>
            }
          />
          <CardContent className="space-y-6">
            <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
              <img
                src={logoPreviewUrl || '/ssv-logo.jpg'}
                alt="Company logo"
                className="h-14 w-14 rounded-xl object-contain bg-white border border-slate-200 p-1"
              />
              <div className="flex-1 min-w-48">
                <p className="text-sm font-semibold text-slate-900">{branding.app_name}</p>
                <p className="text-xs text-slate-500">{branding.company_name}</p>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={uploadingLogo}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void handleLogoUpload(file)
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Company Name" value={branding.company_name} onChange={(e) => setBranding({ ...branding, company_name: e.target.value })} />
              <Input label="Application Name" value={branding.app_name} onChange={(e) => setBranding({ ...branding, app_name: e.target.value })} />
              <Input label="Short Monogram" value={branding.short_name} onChange={(e) => setBranding({ ...branding, short_name: e.target.value.slice(0, 6) })} hint="Shown when no logo image is uploaded." />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">Primary Brand Colour</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={branding.primary_color} onChange={(e) => setBranding({ ...branding, primary_color: e.target.value })} className="h-10 w-12 rounded-lg border border-slate-300 bg-white p-1 cursor-pointer" />
                  <input value={branding.primary_color} onChange={(e) => setBranding({ ...branding, primary_color: e.target.value })} className="flex-1 h-10 rounded-lg border border-slate-300 px-3 font-mono text-xs" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">Secondary Brand Colour</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={branding.secondary_color} onChange={(e) => setBranding({ ...branding, secondary_color: e.target.value })} className="h-10 w-12 rounded-lg border border-slate-300 bg-white p-1 cursor-pointer" />
                  <input value={branding.secondary_color} onChange={(e) => setBranding({ ...branding, secondary_color: e.target.value })} className="flex-1 h-10 rounded-lg border border-slate-300 px-3 font-mono text-xs" />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. Work Schedule */}
      {activeTab === 'work_schedule' && (
        <Card>
          <CardHeader
            title="Work Schedule"
            description="Standard internship office timings and active working days."
            action={
              <Button size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} isLoading={savingKey === 'work_schedule'} onClick={() => void saveSetting('work_schedule', schedule, 'Work schedule')}>
                Save Changes
              </Button>
            }
          />
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input label="Start Time" type="time" value={schedule.start_time} onChange={(e) => setSchedule({ ...schedule, start_time: e.target.value })} />
              <Input label="End Time" type="time" value={schedule.end_time} onChange={(e) => setSchedule({ ...schedule, end_time: e.target.value })} />
              <Input label="Working Hours / Day" type="number" min={1} max={16} step={0.5} value={schedule.hours_per_day} onChange={(e) => setSchedule({ ...schedule, hours_per_day: Number(e.target.value) })} />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-700">Working Days</p>
              <div className="flex flex-wrap gap-2">
                {WEEK_DAYS.map((day) => {
                  const selected = schedule.working_days.includes(day)
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      className={cn(
                        'rounded-lg px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer',
                        selected
                          ? 'bg-brand-50 border-brand-300 text-brand-700'
                          : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                      )}
                    >
                      {day}
                    </button>
                  )
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 3. Holidays */}
      {activeTab === 'holidays' && (
        <Card>
          <CardHeader
            title="Holiday Calendar"
            description="Official company holidays for attendance and leave planning."
            action={
              <Button size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} isLoading={savingKey === 'holidays'} onClick={() => void saveSetting('holidays', holidays, 'Holiday calendar')}>
                Save Changes
              </Button>
            }
          />
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="w-44">
                <Input label="Date" type="date" value={newHolidayDate} onChange={(e) => setNewHolidayDate(e.target.value)} />
              </div>
              <div className="flex-1 min-w-48">
                <Input label="Holiday Name" placeholder="e.g. Diwali" value={newHolidayName} onChange={(e) => setNewHolidayName(e.target.value)} />
              </div>
              <Button variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={addHoliday}>
                Add Holiday
              </Button>
            </div>

            {holidays.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No holidays configured yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-semibold text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Holiday</th>
                      <th className="px-4 py-2.5 w-16 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {holidays.map((h, idx) => (
                      <tr key={`${h.date}-${idx}`} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap tabular-nums">
                          {formatDate(h.date)}
                          <span className="ml-2 text-slate-400 font-mono text-[11px]">({h.date})</span>
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-slate-900">{h.name}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setHolidays(holidays.filter((_, i) => i !== idx))}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            aria-label={`Remove ${h.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 4. Task Categories */}
      {activeTab === 'task_categories' && (
        <Card>
          <CardHeader
            title="Task Categories"
            description="Organize task assignment dropdown options across Development, Testing, and Other."
            action={
              <Button size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} isLoading={savingKey === 'task_categories'} onClick={() => void saveSetting('task_categories', taskCategories, 'Task categories')}>
                Save Changes
              </Button>
            }
          />
          <CardContent className="space-y-4">
            <ChipListEditor
              title="Development"
              description="Categories for developer assignments."
              items={taskCategories.development}
              placeholder="Add development category..."
              onChange={(development) => setTaskCategories({ ...taskCategories, development })}
            />
            <ChipListEditor
              title="Testing & QA"
              description="Categories for software tester assignments."
              items={taskCategories.testing}
              placeholder="Add testing category..."
              onChange={(testing) => setTaskCategories({ ...taskCategories, testing })}
            />
            <ChipListEditor
              title="Other"
              description="Documentation, research, learning, and general work."
              items={taskCategories.other}
              placeholder="Add general category..."
              onChange={(other) => setTaskCategories({ ...taskCategories, other })}
            />
          </CardContent>
        </Card>
      )}

      {/* 5. Bug Configuration */}
      {activeTab === 'bug_config' && (
        <Card>
          <CardHeader
            title="Bug Configuration"
            description="Configure severity and priority labels used across QA bug tracking."
            action={
              <Button size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} isLoading={savingKey === 'bug_config'} onClick={() => void saveSetting('bug_config', bugConfig, 'Bug configuration')}>
                Save Changes
              </Button>
            }
          />
          <CardContent className="space-y-4">
            <ChipListEditor
              title="Bug Severities"
              description="Impact levels assigned when bugs are reported."
              items={bugConfig.severities}
              placeholder="Add severity (e.g. blocker)..."
              onChange={(severities) => setBugConfig({ ...bugConfig, severities })}
            />
            <ChipListEditor
              title="Bug Priorities"
              description="Urgency levels used for triage and sprint fixing."
              items={bugConfig.priorities}
              placeholder="Add priority (e.g. urgent)..."
              onChange={(priorities) => setBugConfig({ ...bugConfig, priorities })}
            />
          </CardContent>
        </Card>
      )}

      {/* 6. Evaluation Templates */}
      {activeTab === 'evaluation_templates' && (
        <Card>
          <CardHeader
            title="Evaluation Templates"
            description="Role-specific weighted criteria used to calculate scores out of 100."
            action={
              <Button
                size="sm"
                leftIcon={<Save className="h-3.5 w-3.5" />}
                isLoading={savingKey === 'evaluation_templates'}
                onClick={() => void saveSetting('evaluation_templates', evalTemplates, 'Evaluation templates')}
              >
                Save Changes
              </Button>
            }
          />
          <CardContent className="space-y-5">
            {renderCriteriaEditor('developer', 'Developer Evaluation Criteria')}
            {renderCriteriaEditor('tester', 'Tester / QA Evaluation Criteria')}
          </CardContent>
        </Card>
      )}

      {/* 7. Notification Preferences */}
      {activeTab === 'notification_prefs' && (
        <Card>
          <CardHeader
            title="Notification Preferences"
            description="Control realtime alerts and deadline reminder lead times."
            action={
              <Button size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} isLoading={savingKey === 'notification_prefs'} onClick={() => void saveSetting('notification_prefs', notifPrefs, 'Notification preferences')}>
                Save Changes
              </Button>
            }
          />
          <CardContent className="divide-y divide-slate-100">
            <ToggleRow
              title="Realtime In-App Notifications"
              description="Push live alerts over Supabase Realtime when tasks, bugs, leaves, or evaluations update."
              checked={notifPrefs.realtime_enabled}
              onChange={(realtime_enabled) => setNotifPrefs({ ...notifPrefs, realtime_enabled })}
            />
            <ToggleRow
              title="Daily Email Digest"
              description="Enable flag for scheduled email summary digests (requires SMTP / Edge cron integration)."
              checked={notifPrefs.email_digest}
              onChange={(email_digest) => setNotifPrefs({ ...notifPrefs, email_digest })}
            />
            <div className="pt-4 max-w-xs">
              <Input
                label="Deadline Reminder Lead Time (hours)"
                type="number"
                min={1}
                max={168}
                value={notifPrefs.deadline_reminder_hours}
                onChange={(e) => setNotifPrefs({ ...notifPrefs, deadline_reminder_hours: Number(e.target.value) })}
                hint="How many hours before a task due date reminders should trigger."
              />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
