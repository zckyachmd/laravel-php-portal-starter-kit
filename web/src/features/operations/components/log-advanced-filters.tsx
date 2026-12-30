import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { AccessFilterControl } from '@/features/access-management/components/access-presentation'
import { useAuthLanguage } from '@/features/auth'
import type { LogFilters, Option, Projection } from '../api/operations-client'
import {
  logActorKinds,
  logTargetTypes,
  logChangedKeys,
  validEventReference,
  validateAdvancedLogFields,
  type AdvancedLogFields,
} from '../log-advanced-fields'

type Draft = AdvancedLogFields & { action?: string }

export function LogAdvancedFilters({
  kind,
  filters,
  actions,
  allowChanged,
  shortRange,
  onApply,
}: {
  kind: Projection
  filters: LogFilters
  actions: Option[]
  allowChanged: boolean
  shortRange: boolean
  onApply: (filters: Partial<LogFilters>) => void
}) {
  const { t } = useAuthLanguage()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>({})
  const count =
    Object.keys(validateAdvancedLogFields(filters)).length +
    (kind === 'activity' && filters.action ? 1 : 0)
  const validReference =
    !draft.event_ref || validEventReference(draft.event_ref.trim())
  const validChange = !draft.changed_key || (allowChanged && shortRange)
  const all = t('Any', 'Semua')
  const options = (items: readonly string[]) => [
    { value: 'all', label: all },
    ...items.map((value) => ({
      value,
      label: value.replaceAll('_', ' '),
    })),
  ]
  const choice = (
    label: string,
    value: string | undefined,
    items: { value: string; label: string }[],
    update: (value: string | undefined) => void,
  ) => (
    <div className="min-w-0 space-y-1.5">
      <p className="text-xs font-medium">{label}</p>
      <AccessFilterControl
        full
        nested
        f={{
          label,
          value: value ?? 'all',
          options: items,
          onChange: (next) => update(next === 'all' ? undefined : next),
        }}
      />
    </div>
  )
  function apply() {
    if (!validReference || !validChange) return
    const safe = validateAdvancedLogFields({
      ...draft,
      event_ref: draft.event_ref?.trim(),
    })
    onApply({
      actor_kind: safe.actor_kind,
      target_type: safe.target_type,
      event_ref: safe.event_ref,
      changed_key: kind === 'audit' ? safe.changed_key : undefined,
      ...(kind === 'activity' ? { action: draft.action } : {}),
    })
    setOpen(false)
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next)
          setDraft({
            ...validateAdvancedLogFields(filters),
            action: filters.action,
          })
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="min-h-11 w-full whitespace-nowrap sm:w-auto"
        >
          <SlidersHorizontal aria-hidden />
          {t('Advanced', 'Lanjutan')}
          {count > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums">
              {count}
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {t('Advanced log filters', 'Filter log lanjutan')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'All selected conditions must match. Exact fields combine with search, scope and date filters.',
              'Semua kondisi terpilih harus cocok. Field eksak digabungkan dengan pencarian, cakupan dan tanggal.',
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {choice(
            t('Actor kind', 'Jenis pelaku'),
            draft.actor_kind,
            options(logActorKinds),
            (value) =>
              setDraft((old) => ({
                ...old,
                actor_kind: logActorKinds.find((key) => key === value),
              })),
          )}
          {choice(
            t('Target type', 'Jenis target'),
            draft.target_type,
            options(logTargetTypes),
            (value) =>
              setDraft((old) => ({
                ...old,
                target_type: logTargetTypes.find((key) => key === value),
              })),
          )}
          {kind === 'activity' &&
            choice(
              t('Event type', 'Jenis peristiwa'),
              draft.action,
              [
                { value: 'all', label: all },
                ...actions.map((action) => ({
                  value: action.key,
                  label: action.label,
                })),
              ],
              (value) => setDraft((old) => ({ ...old, action: value })),
            )}
          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="log-event-reference"
              className="text-xs font-medium"
            >
              {t('Exact event reference', 'Referensi peristiwa eksak')}
            </label>
            <Input
              id="log-event-reference"
              value={draft.event_ref ?? ''}
              maxLength={80}
              placeholder="source:identifier"
              aria-invalid={!validReference}
              onChange={(event) =>
                setDraft((old) => ({ ...old, event_ref: event.target.value }))
              }
            />
            {!validReference && (
              <p className="text-xs text-destructive">
                {t(
                  'Use the event reference shown in details.',
                  'Gunakan referensi yang terlihat di detail.',
                )}
              </p>
            )}
          </div>
          {kind === 'audit' && (
            <div className="space-y-1.5 sm:col-span-2">
              {allowChanged ? (
                choice(
                  t('Changed field', 'Field yang berubah'),
                  draft.changed_key,
                  options(logChangedKeys).map((item) => ({
                    ...item,
                    label: item.value === 'all' ? all : item.value,
                  })),
                  (value) =>
                    setDraft((old) => ({ ...old, changed_key: value })),
                )
              ) : (
                <p className="rounded border p-3 text-xs text-muted-foreground">
                  {t(
                    'Changed fields require detail permission for the selected scope.',
                    'Field yang berubah memerlukan izin detail untuk cakupan terpilih.',
                  )}
                </p>
              )}
              {allowChanged && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t(
                    'Registered change keys only; values are not searched. Select up to 31 days. CSV export is unavailable with a changed-field condition.',
                    'Hanya key perubahan terdaftar; nilai tidak dicari. Pilih maksimal 31 hari. Ekspor CSV tidak tersedia dengan kondisi field berubah.',
                  )}
                </p>
              )}
              {!validChange && (
                <p role="alert" className="text-xs text-destructive">
                  {t(
                    'Choose a shorter date range (up to 31 days) or remove this condition.',
                    'Pilih rentang maksimal 31 hari atau hapus kondisi ini.',
                  )}
                </p>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="text" onClick={() => setDraft({})}>
            {t('Clear conditions', 'Hapus kondisi')}
          </Button>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('Cancel', 'Batal')}
          </Button>
          <Button disabled={!validReference || !validChange} onClick={apply}>
            {t('Apply filters', 'Terapkan filter')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
