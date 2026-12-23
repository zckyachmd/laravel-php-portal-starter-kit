import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  useAuthAction,
  AuthError,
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
import { Alert, AlertDescription } from '@/components/ui/alert'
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
  const [saved, setSaved] = useState(false)
  const [previewDate] = useState(() => new Date())
  const action = useAuthAction()
  const dirty = JSON.stringify(draft) !== JSON.stringify(current)
  function submit(event: FormEvent) {
    event.preventDefault()
    void action.run(async () => {
      const next = await updatePreferences(draft)
      setLanguage(next.locale)
      setTheme(next.appearance)
      setDraft(next)
      setSaved(true)
      client.setQueryData(['account', id, 'preferences'], next)
    })
  }
  const options = Array.from(
    new Set([current.timezone, ...timezoneChoices]),
  ).map((value) => ({ value, label: value.replaceAll('_', ' ') }))
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>
            {t('Display and regional settings', 'Tampilan dan regional')}
          </CardTitle>
          <CardDescription>
            {t(
              'Saved to your account across devices.',
              'Disimpan ke akun Anda lintas perangkat.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-5" onSubmit={submit}>
            <AuthError error={action.error} />
            {saved && !dirty && (
              <Alert role="status">
                <AlertDescription>
                  {t('Preferences saved.', 'Preferensi tersimpan.')}
                </AlertDescription>
              </Alert>
            )}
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
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                disabled={action.busy}
              >
                {[
                  {
                    value: 'en',
                    title: 'English (EN)',
                    detail: t('Default language', 'Bahasa default'),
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
                      'flex cursor-pointer items-center gap-3 rounded-xl border p-3 min-w-0 ' +
                      (draft.locale === option.value
                        ? 'border-primary bg-accent/50'
                        : 'hover:bg-muted/40')
                    }
                  >
                    <RadioGroupItem
                      id={'preference-language-' + option.value}
                      value={option.value}
                    />
                    <span className="min-w-0">
                      <strong className="block text-sm font-medium">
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
            <div className="space-y-2 border-t pt-5">
              <Label id="preference-theme-label">
                {t('Appearance', 'Tampilan')}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t(
                  'Choose how Portal looks across your account.',
                  'Pilih tampilan Portal untuk akun Anda.',
                )}
              </p>
              <RadioGroup
                aria-labelledby="preference-theme-label"
                value={draft.appearance}
                onValueChange={(value) =>
                  setDraft({
                    ...draft,
                    appearance: value as AccountPreferences['appearance'],
                  })
                }
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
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
                      'flex cursor-pointer items-center gap-2 rounded-xl border p-3 min-w-0 ' +
                      (draft.appearance === value
                        ? 'border-primary bg-accent/50'
                        : 'hover:bg-muted/40')
                    }
                  >
                    <RadioGroupItem id={'theme-' + value} value={value} />
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="font-medium">{label}</span>
                  </Label>
                ))}
              </RadioGroup>
            </div>
            <div className="flex flex-wrap gap-2 justify-end border-t pt-4">
              <Button
                type="button"
                variant="ghost"
                disabled={action.busy}
                onClick={() => {
                  setDraft({
                    locale: 'en',
                    timezone: 'Asia/Jakarta',
                    appearance: 'system',
                  })
                  setSaved(false)
                }}
                className="mr-auto"
              >
                {t('Reset to defaults', 'Reset ke default')}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!dirty || action.busy}
                onClick={() => {
                  setDraft(current)
                  setSaved(false)
                  action.clear()
                }}
              >
                {t('Discard changes', 'Batalkan perubahan')}
              </Button>
              <WorkingButton type="submit" busy={action.busy} disabled={!dirty}>
                {t('Save preferences', 'Simpan preferensi')}
              </WorkingButton>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            {t('Date and time preview', 'Pratinjau tanggal dan waktu')}
          </CardTitle>
          <CardDescription>
            {t(
              'Example of how dates appear in your selected timezone.',
              'Contoh tampilan tanggal di zona waktu pilihan Anda.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-lg font-medium">
            {new Intl.DateTimeFormat(
              draft.locale === 'id' ? 'id-ID' : 'en-US',
              {
                dateStyle: 'long',
                timeStyle: 'short',
                timeZone: draft.timezone,
              },
            ).format(previewDate)}
          </p>
          <p className="text-sm text-muted-foreground">{draft.timezone}</p>
          <dl className="border-t pt-4 mt-4 space-y-3">
            <div>
              <dt className="text-xs text-muted-foreground">
                {t('Interface language', 'Bahasa antarmuka')}
              </dt>
              <dd className="text-sm font-medium">
                {draft.locale === 'id' ? 'Indonesia (ID)' : 'English (EN)'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                {t('Appearance', 'Tampilan')}
              </dt>
              <dd className="text-sm font-medium">
                {draft.appearance === 'light'
                  ? t('Light', 'Terang')
                  : draft.appearance === 'dark'
                    ? t('Dark', 'Gelap')
                    : t('System', 'Sistem')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                {t('Application defaults', 'Default aplikasi')}
              </dt>
              <dd className="text-sm font-medium">EN · Asia/Jakarta</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}
