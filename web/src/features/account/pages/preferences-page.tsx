import { useState, type FormEvent } from 'react'
import './account-presentation.css'
import { useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import {
  useAuthAction,
  WorkingButton,
  useAuthLanguage,
  useSessionIdentity,
} from '@/features/auth'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { LanguageFlag } from '@/components/shared/language-selector'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui'
import { Sun, Moon, Monitor, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { blocksAccountDraftNavigation } from '../components/account-draft-navigation'
import { notifyPortal } from '@/components/shared/notify-portal'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { AccountLayout, AccountPending } from '../components/account-layout'
import { useAccountPreferences } from '../api/account-queries'
import { updatePreferences } from '../api/account-client'
import type { AccountPreferences } from '@/services/api/generated/accountPreferences'

export function PreferencesPage() {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const preferences = useAccountPreferences(id)
  return (
    <AccountLayout
      title={t('Preferences', 'Preferensi')}
      description={t(
        'Choose how the portal looks and formats information for you.',
        'Pilih tampilan portal serta format informasi sesuai preferensi Anda.',
      )}
    >
      {!preferences.data || preferences.isError ? (
        <AccountPending
          variant="preferences"
          error={preferences.error}
          retry={() => void preferences.refetch()}
        />
      ) : (
        <PreferenceForm current={preferences.data} id={id} />
      )}
    </AccountLayout>
  )
}
const timezoneChoices = ['UTC', ...Intl.supportedValuesOf('timeZone')]
function PreferenceForm({
  current,
  id,
}: {
  current: AccountPreferences
  id: string
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const [draft, setDraft] = useState(current)
  const [baseline, setBaseline] = useState(current)
  if (JSON.stringify(baseline) !== JSON.stringify(current)) {
    setDraft({
      ...current,
      locale:
        current.locale_locked || draft.locale === baseline.locale
          ? current.locale
          : draft.locale,
      timezone:
        current.timezone_locked || draft.timezone === baseline.timezone
          ? current.timezone
          : draft.timezone,
      appearance:
        draft.appearance === baseline.appearance
          ? current.appearance
          : draft.appearance,
    })
    setBaseline(current)
  }
  const [previewDate] = useState(() => new Date())
  const action = useAuthAction()
  const dirty = JSON.stringify(draft) !== JSON.stringify(current)
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      blocksAccountDraftNavigation(dirty, current.fullPath, next.fullPath),
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })

  const notify = (success: boolean) =>
    notifyPortal({
      operationId: 'account.preferences.save',
      variant: success ? 'success' : 'error',
      title: success
        ? t('Preferences saved', 'Preferensi tersimpan')
        : t('Could not save preferences', 'Gagal menyimpan preferensi'),
      description: success
        ? undefined
        : t(
            'Your draft is retained. Try again.',
            'Draf tetap tersimpan. Silakan coba lagi.',
          ),
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!dirty) return
    void action.run(
      async () => {
        const next = await updatePreferences(draft)
        setDraft(next)
        client.setQueryData(['account', id, 'preferences'], next)
        notify(true)
      },
      () => notify(false),
    )
  }
  const options = Array.from(
    new Set([current.timezone, ...timezoneChoices]),
  ).map((value) => ({ value, label: value.replaceAll('_', ' ') }))
  const formatLocale = draft.locale === 'id' ? 'id-ID' : 'en-US'
  const localTime = new Intl.DateTimeFormat(formatLocale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: draft.timezone,
  }).format(previewDate)
  const localDate = new Intl.DateTimeFormat(formatLocale, {
    dateStyle: 'medium',
    timeZone: draft.timezone,
  }).format(previewDate)
  return (
    <>
      <form className="space-y-5 min-w-0" onSubmit={submit}>
        <div className="grid gap-5 items-stretch lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Card className="account-form-panel account-preferences-pair min-w-0">
            <CardHeader>
              <CardTitle>
                {t('Language & timezone', 'Bahasa & zona waktu')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Choose the interface language and time format.',
                  'Mengatur bahasa antarmuka dan format waktu.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label id="preference-language-label">
                  {t('Language', 'Bahasa')}
                  {current.locale_locked && (
                    <Lock className="size-4" aria-hidden="true" />
                  )}
                </Label>
                {current.locale_locked && (
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'Managed by the application.',
                      'Dikelola oleh aplikasi.',
                    )}
                  </p>
                )}
                <RadioGroup
                  aria-labelledby="preference-language-label"
                  orientation="horizontal"
                  value={draft.locale}
                  onValueChange={(value) =>
                    setDraft({ ...draft, locale: value === 'id' ? 'id' : 'en' })
                  }
                  disabled={action.busy || current.locale_locked}
                  className="grid grid-cols-2 gap-2"
                >
                  <TooltipProvider delayDuration={150}>
                    {(
                      [
                        { value: 'en', title: 'English (EN)' },
                        { value: 'id', title: 'Bahasa Indonesia (ID)' },
                      ] as const
                    ).map((option) => (
                      <Tooltip key={option.value}>
                        <TooltipTrigger asChild>
                          <RadioGroupPrimitive.Item
                            id={'preference-language-' + option.value}
                            value={option.value}
                            aria-label={option.title}
                            className={
                              'relative flex min-w-0 min-h-11 justify-center gap-2.5 whitespace-nowrap items-center rounded-lg border px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring transition-colors [&>svg]:h-5 [&>svg]:w-[30px] max-[359px]:gap-2 max-[359px]:[&>svg]:h-[18px] max-[359px]:[&>svg]:w-[27px] ' +
                              (draft.locale === option.value
                                ? 'border-sidebar-primary bg-accent text-accent-foreground ring-1 ring-sidebar-primary/20 '
                                : 'hover:bg-muted/40 ') +
                              (action.busy || current.locale_locked
                                ? 'cursor-default ' +
                                  (draft.locale === option.value
                                    ? ''
                                    : 'opacity-65')
                                : 'cursor-pointer')
                            }
                          >
                            <LanguageFlag locale={option.value} />
                            <span
                              className="font-semibold text-sm"
                              aria-hidden="true"
                            >
                              {option.value.toUpperCase()}
                            </span>
                          </RadioGroupPrimitive.Item>
                        </TooltipTrigger>
                        <TooltipContent>{option.title}</TooltipContent>
                      </Tooltip>
                    ))}
                  </TooltipProvider>
                </RadioGroup>
              </div>
              <SearchableOptionSelect
                label={t('Timezone', 'Zona waktu')}
                responsiveSheet
                allowClear={false}
                messages={{
                  select: t('Select timezone', 'Pilih zona waktu'),
                  search: t('Search timezones…', 'Cari zona waktu…'),
                  clear: t('Clear', 'Hapus'),
                  clearSearch: t('Clear search', 'Hapus pencarian'),
                  current: t('Current selection', 'Pilihan saat ini'),
                  empty: t(
                    'No matching timezones.',
                    'Zona waktu tidak ditemukan.',
                  ),
                  count: (count) =>
                    t(
                      count + (count === 1 ? ' timezone' : ' timezones'),
                      count + ' zona waktu',
                    ),
                }}
                value={draft.timezone}
                options={options}
                disabled={action.busy || current.timezone_locked}
                onChange={(timezone) => setDraft({ ...draft, timezone })}
              />
              {current.timezone_locked && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Lock className="size-4" aria-hidden="true" />
                  {t(
                    'Timezone is managed by the application.',
                    'Zona waktu dikelola oleh aplikasi.',
                  )}
                </p>
              )}
            </CardContent>
          </Card>
          <Card className="account-form-panel account-preferences-pair min-w-0">
            <CardHeader>
              <CardTitle>{t('Local preview', 'Pratinjau lokal')}</CardTitle>
              <CardDescription>
                {t(
                  'See how your preferences affect displayed dates.',
                  'Lihat bagaimana preferensi memengaruhi tampilan tanggal.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border bg-muted px-4 py-5 sm:px-5 sm:py-6">
                <p className="text-3xl font-semibold tabular-nums tracking-tight">
                  {localTime}
                </p>
                <p className="mt-1 text-xs text-muted-foreground break-words">
                  {localDate} · {draft.timezone}
                </p>
              </div>
              <dl className="space-y-3 border-t pt-4">
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">
                    {t('Interface language', 'Bahasa antarmuka')}
                  </dt>
                  <dd className="font-medium">
                    {draft.locale === 'id' ? 'Indonesia (ID)' : 'English (EN)'}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">
                    {t('Application defaults', 'Bawaan aplikasi')}
                  </dt>
                  <dd className="font-medium">
                    {current.default_locale.toUpperCase()} ·{' '}
                    {current.default_timezone}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>
        <Card className="account-form-panel min-w-0">
          <CardHeader>
            <CardTitle id="preference-theme-label">
              {t('Appearance', 'Tampilan')}
            </CardTitle>
            <CardDescription>
              {t(
                'Choose the appearance for your account.',
                'Pilih tampilan untuk akun Anda.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RadioGroup
              aria-labelledby="preference-theme-label"
              value={draft.appearance}
              onValueChange={(value) =>
                setDraft({
                  ...draft,
                  appearance: value as AccountPreferences['appearance'],
                })
              }
              className="grid grid-cols-3 gap-2 sm:gap-3"
              disabled={action.busy}
            >
              {[
                { value: 'light', label: t('Light', 'Terang'), icon: Sun },
                { value: 'dark', label: t('Dark', 'Gelap'), icon: Moon },
                {
                  value: 'system',
                  label: t('System', 'Sistem'),
                  icon: Monitor,
                },
              ].map(({ value, label, icon: Icon }) => (
                <Label
                  key={value}
                  htmlFor={'theme-' + value}
                  className={
                    'relative grid min-w-0 gap-2 sm:gap-3 cursor-pointer rounded-lg border p-1.5 sm:p-3 focus-within:ring-2 focus-within:ring-ring transition-colors ' +
                    (draft.appearance === value
                      ? 'border-sidebar-primary bg-accent text-accent-foreground ring-1 ring-sidebar-primary/20'
                      : 'hover:bg-muted/40')
                  }
                >
                  <RadioGroupItem
                    id={'theme-' + value}
                    value={value}
                    className="sr-only"
                  />
                  <AppearancePreview value={value} />
                  <span className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 text-xs sm:text-sm">
                    <Icon aria-hidden="true" className="size-5" />
                    <span className="font-medium">{label}</span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
          </CardContent>
        </Card>
        <div className="space-y-2 border-t pt-4">
          {dirty && (
            <p className="text-xs text-muted-foreground sm:text-right">
              {t('Unsaved changes', 'Perubahan belum disimpan')}
            </p>
          )}
          <div className="account-action-row">
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => {
                setDraft({
                  ...draft,
                  locale: current.default_locale,
                  timezone: current.default_timezone,
                  appearance: current.default_appearance,
                })
                action.clear()
              }}
              className="w-full sm:w-auto sm:mr-auto"
            >
              {t('Reset to defaults', 'Atur ulang ke bawaan')}
            </Button>
            {dirty && (
              <Button
                type="button"
                variant="ghost"
                disabled={action.busy}
                onClick={() => {
                  setDraft(current)
                  action.clear()
                }}
              >
                {t('Discard', 'Batalkan')}
              </Button>
            )}
            <WorkingButton
              type="submit"
              busy={action.busy}
              disabled={!dirty}
              className="w-full sm:w-auto"
            >
              {t('Save preferences', 'Simpan preferensi')}
            </WorkingButton>
          </div>
        </div>
      </form>
      <AlertDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.status === 'blocked') blocker.reset()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(
                'Discard unsaved changes?',
                'Buang perubahan yang belum disimpan?',
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Your preference changes have not been saved.',
                'Perubahan preferensi belum disimpan.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="account-action-row">
            <AlertDialogCancel
              onClick={() => blocker.status === 'blocked' && blocker.reset()}
            >
              {t('Keep editing', 'Lanjutkan edit')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => blocker.status === 'blocked' && blocker.proceed()}
            >
              {t('Discard changes', 'Buang perubahan')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function AppearancePreview({ value }: { value: string }) {
  const panel = (dark: boolean) => (
    <div
      className={
        'flex h-full items-stretch gap-1 sm:gap-1.5 p-1 sm:p-2 ' +
        (dark ? 'bg-zinc-900 text-zinc-600' : 'bg-zinc-100 text-zinc-300')
      }
    >
      <div className="w-1/4 rounded bg-current opacity-65"></div>
      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="h-2 rounded bg-current opacity-80"></div>
        <div className="flex-1 rounded border border-current"></div>
        <div className="w-3/5 h-2 rounded bg-current opacity-70"></div>
      </div>
    </div>
  )
  return (
    <div
      aria-hidden="true"
      className="h-12 sm:h-20 relative overflow-hidden rounded-md border"
    >
      {value === 'system' ? (
        <>
          {panel(false)}
          <div className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">
            {panel(true)}
          </div>
        </>
      ) : (
        panel(value === 'dark')
      )}
    </div>
  )
}
