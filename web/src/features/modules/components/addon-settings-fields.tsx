import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { AffixInput } from '@/components/shared/affix-input'
import { useAuthLanguage } from '@/features/auth'
import { useCanOpenModules } from '../use-can-open-modules'
import { validateModuleDirectorySearch } from '@/features/access-management/directory-filter-state'

export function AddonSettingsStatus() {
  const { t } = useAuthLanguage()
  const canOpen = useCanOpenModules()
  return (
    <Badge
      variant="outline"
      className="h-auto min-h-7 gap-1.5 whitespace-normal"
    >
      <span
        aria-hidden
        className="size-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
      />
      {t('Active', 'Aktif')}
      {canOpen && (
        <>
          <span aria-hidden>·</span>
          <Link
            to="/modules"
            search={validateModuleDirectorySearch({})}
            className="font-semibold text-primary underline underline-offset-2"
          >
            {t('Managed in Modules', 'Dikelola di Modul')}
          </Link>
        </>
      )}
    </Badge>
  )
}

export function AddonNumberField({
  id,
  label,
  value,
  min,
  max,
  unit,
  hint,
  error,
  disabled,
  onChange,
}: {
  id: string
  label: string
  value: number | ''
  min: number
  max: number
  unit: string
  hint: string
  error?: string
  disabled?: boolean
  onChange: (value: number) => void
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id} className="leading-5">
        {label}
      </Label>
      <AffixInput
        trailing={unit}
        id={id}
        type="number"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        className="tabular-nums"
      />
      <p
        id={`${id}-hint`}
        className="text-xs leading-relaxed text-muted-foreground"
      >
        {hint}
      </p>
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export function AddonSettingsRow({
  label,
  description,
  control,
  id,
}: {
  label: string
  description: string
  control: ReactNode
  id?: string
}) {
  return (
    <div className="flex min-h-16 min-w-0 items-center justify-between gap-3 py-3">
      <div className="min-w-0 space-y-1">
        {id ? (
          <Label htmlFor={id} className="leading-5">
            {label}
          </Label>
        ) : (
          <p className="text-sm font-medium">{label}</p>
        )}
        <p
          id={id ? `${id}-description` : undefined}
          className="text-xs leading-relaxed text-muted-foreground"
        >
          {description}
        </p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}
