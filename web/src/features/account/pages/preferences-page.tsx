import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import {
  useAuthAction,
  WorkingButton,
  useAuthLanguage,
  useSessionIdentity,
} from '@/features/auth'
import { useTheme } from '@/lib/theme-context'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Sun, Moon, Monitor } from 'lucide-react'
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
  const { t, setLanguage } = useAuthLanguage()
  const { setTheme } = useTheme()
  const client = useQueryClient()
  const [draft, setDraft] = useState(current)
  const [baseline, setBaseline] = useState(current)
  if (JSON.stringify(baseline) !== JSON.stringify(current)) {
    setDraft({
      locale: draft.locale === baseline.locale ? current.locale : draft.locale,
      timezone:
        draft.timezone === baseline.timezone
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
        setLanguage(next.locale)
        setTheme(next.appearance)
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
      <form className="space-y-4 min-w-0" onSubmit={submit}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Card className="min-w-0">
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
            <CardContent className="space-y-5 border-t pt-4">
              <div className="space-y-2">
                <Label id="preference-language-label">
                  {t('Language', 'Bahasa')}
                </Label>
                <RadioGroup
                  aria-labelledby="preference-language-label"
                  value={draft.locale}
                  onValueChange={(value) =>
                    setDraft({ ...draft, locale: value === 'id' ? 'id' : 'en' })
                  }
                  disabled={action.busy}
                  className="grid grid-cols-2 gap-2"
                >
                  {[
                    {
                      value: 'en',
                      title: 'English (EN)',
                      detail: t('Default language', 'Bahasa bawaan'),
                    },
                    {
                      value: 'id',
                      title: 'Indonesia (ID)',
                      detail: 'Bahasa Indonesia',
                    },
                  ].map((option) => (
                    <Label
                      key={option.value}
                      htmlFor={'preference-language-' + option.value}
                      className={
                        'relative flex min-w-0 min-h-16 items-center rounded-lg border cursor-pointer p-2 sm:p-3 focus-within:ring-2 focus-within:ring-ring ' +
                        (draft.locale === option.value
                          ? 'border-sidebar-primary bg-accent/60 text-accent-foreground'
                          : 'hover:bg-muted/40')
                      }
                    >
                      <RadioGroupItem
                        id={'preference-language-' + option.value}
                        value={option.value}
                        className="sr-only"
                      />
                      <span className="min-w-0">
                        <strong className="block font-medium">
                          {option.title}
                        </strong>
                        <span className="block text-xs text-muted-foreground mt-1">
                          {option.detail}
                        </span>
                      </span>
                    </Label>
                  ))}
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
                disabled={action.busy}
                onChange={(timezone) => setDraft({ ...draft, timezone })}
              />
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>{t('Local preview', 'Pratinjau lokal')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 border-t pt-4">
              <div className="rounded-lg border bg-muted/40 px-4 py-4">
                <p className="text-2xl font-semibold tabular-nums tracking-tight">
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
                  <dd className="font-medium">EN · Asia/Jakarta</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle id="preference-theme-label">
              {t('Appearance', 'Tampilan')}
            </CardTitle>
            <CardDescription>
              {t(
                'Choose how Portal looks on your account.',
                'Pilih tampilan Portal pada akun Anda.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="border-t pt-4">
            <RadioGroup
              aria-labelledby="preference-theme-label"
              value={draft.appearance}
              onValueChange={(value) =>
                setDraft({
                  ...draft,
                  appearance: value as AccountPreferences['appearance'],
                })
              }
              className="grid grid-cols-3 gap-1.5 sm:gap-3"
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
                    'relative grid min-w-0 gap-2 sm:gap-3 cursor-pointer rounded-lg border p-1.5 sm:p-3 focus-within:ring-2 focus-within:ring-ring ' +
                    (draft.appearance === value
                      ? 'border-sidebar-primary bg-accent/50 text-accent-foreground'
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
        <div className="space-y-2 py-1">
          <p className="text-xs text-muted-foreground sm:text-right">
            {dirty
              ? t('Unsaved changes', 'Perubahan belum disimpan')
              : t('No changes', 'Tidak ada perubahan')}
          </p>
          <div className="account-action-row">
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => {
                setDraft({
                  locale: 'en',
                  timezone: 'Asia/Jakarta',
                  appearance: 'system',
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
