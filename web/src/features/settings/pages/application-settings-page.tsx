import { normalizeSupportPhone } from '../api/support-phone'
import { PageHeader } from '@/components/shared/page-header'
import { SettingsAuditNote } from '../components/settings-audit-note'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import {
  pageActionLabels,
  pageActionState,
  pageActionDetail,
} from '@/components/shared/page-action-dock-state'
import { useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, LockOpen, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { SettingsDiscardDialog } from '../components/settings-discard-dialog'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { SettingsLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  useAuthLanguage,
  useAuthAction,
  useSessionIdentity,
  useSessionRefresh,
  AuthError,
} from '@/features/auth'
import { blocksAccountDraftNavigation } from '@/features/account/components/account-draft-navigation'
import { SettingsError } from '../components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import { BrandImageEditor } from '../components/branding-media'
import { type BrandImages, type BrandKind } from '../components/brand-assets'
import type { ApplicationManagementSettings as ApplicationSettings } from '@/services/api/generated/applicationManagementSettings'
import { Switch } from '@/components/ui/switch'
import {
  applicationDescriptorKey,
  getApplicationSettings,
  updateApplicationSettings,
} from '../api/application-settings-client'

export function ApplicationSettingsPage() {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const canView = session.capabilities.includes('settings.application.view')
  const canManage =
    canView && session.capabilities.includes('settings.application.manage')
  const query = useQuery({
    queryKey: ['settings', id, 'application'],
    queryFn: ({ signal }) => getApplicationSettings(signal),
    enabled: canView,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  if (
    !canView ||
    (query.error instanceof ApiHttpError &&
      [401, 403].includes(query.error.status))
  )
    return <SettingsError code={403} />
  if (!query.data && query.isError)
    return (
      <SettingsError
        code={500}
        retry={() => void query.refetch()}
        error={query.error}
        updatedAt={query.errorUpdatedAt}
      />
    )
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader
        title={t('Application', 'Aplikasi')}
        description={t(
          'Configure application identity and default preferences.',
          'Atur identitas aplikasi dan preferensi bawaan.',
        )}
      />
      {!query.data ? (
        <SettingsLoadingSkeleton
          label={t(
            'Loading application settings',
            'Memuat pengaturan aplikasi',
          )}
          variant="application"
          canManage={canManage}
        />
      ) : (
        <Editor
          current={query.data}
          canManage={canManage}
          authorityPending={query.isFetching || query.isError}
          refreshError={query.isError ? query.error : undefined}
          id={id}
          reload={async () => {
            const result = await query.refetch()
            if (result.error) throw result.error
          }}
        />
      )}
    </div>
  )
}

function Editor({
  current,
  canManage,
  authorityPending,
  refreshError,
  id,
  reload,
}: {
  current: ApplicationSettings
  canManage: boolean
  authorityPending: boolean
  refreshError: unknown
  id: string
  reload: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const refresh = useSessionRefresh()
  const [brandDraft, setBrandDraft] = useState<BrandImages>({})
  const [draft, setDraft] = useState<ApplicationSettings | null>(null)
  const [stale, setStale] = useState(false),
    [confirm, setConfirm] = useState(false)
  const action = useAuthAction()
  const value = draft ?? current,
    dirty = draft !== null,
    conflict = stale || (draft !== null && draft.version !== current.version)
  const disabled = !canManage || conflict || action.busy || authorityPending
  const valid =
    !!value.name.trim() &&
    (value.branding_upload_enabled ||
      Object.values(brandDraft).every((image) => image === null)) &&
    (!value.support_email ||
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.support_email)) &&
    (value.support_phone === null ||
      normalizeSupportPhone(value.support_phone) !== null)
  const blocker = useBlocker({
    shouldBlockFn: ({ current: from, next }) =>
      blocksAccountDraftNavigation(dirty, from.fullPath, next.fullPath),
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })
  function change(partial: Partial<ApplicationSettings>) {
    setDraft((previous) => {
      const next = { ...(previous ?? current), ...partial }
      return JSON.stringify(next) === JSON.stringify(current) &&
        Object.keys(brandDraft).length === 0
        ? null
        : next
    })
    action.clear()
  }
  function changeBrand(kind: BrandKind, image: string | null) {
    setDraft((previous) => previous ?? current)
    setBrandDraft((previous) => ({ ...previous, [kind]: image }))
    action.clear()
  }
  function discard() {
    setBrandDraft({})
    setDraft(null)
    setStale(false)
    action.clear()
  }
  async function save() {
    if (!draft || disabled || !valid) return
    const submitted = { ...draft }
    const saved = await updateApplicationSettings(submitted, brandDraft)
    setBrandDraft({})
    setDraft(null)
    setStale(false)
    setConfirm(false)
    client.setQueryData(['settings', id, 'application'], saved)
    const {
      branding_upload_capable: _bc,
      branding_upload_enabled: _be,
      profile_cover_upload_capable: _pc,
      profile_cover_upload_enabled: _pe,
      profile_cover_upload_available: _pa,
      ...descriptor
    } = saved
    client.setQueryData(applicationDescriptorKey, descriptor)
    await client.invalidateQueries({ queryKey: ['account', id, 'profile'] })
    await client.invalidateQueries({
      queryKey: ['account', id, 'preferences'],
    })
    notifyPortal({
      operationId: 'settings.application.save',
      title: t('Application settings saved', 'Pengaturan aplikasi tersimpan'),
      variant: 'success',
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
  }
  function proofError(error: unknown) {
    if (error instanceof ApiHttpError && error.status === 409) {
      setStale(true)
      setConfirm(false)
    }
    if (error instanceof ApiHttpError && [401, 403].includes(error.status)) {
      setConfirm(false)
      void refresh().catch(() => {})
    }
  }
  const zoneOptions = Array.from(
    new Set([
      value.default_timezone,
      'UTC',
      ...Intl.supportedValuesOf('timeZone'),
    ]),
  ).map((value) => ({ value, label: value.replaceAll('_', ' ') }))
  const selectMessages = {
    select: t('Select', 'Pilih'),
    search: t('Search…', 'Cari…'),
    clear: t('Clear', 'Hapus'),
    clearSearch: t('Clear search', 'Hapus pencarian'),
    current: t('Current selection', 'Pilihan saat ini'),
    empty: t('No matching options', 'Tidak ditemukan'),
    count: (n: number) => t(n + ' options', n + ' pilihan'),
  }
  const lockLabel = (locked: boolean) =>
    locked
      ? t('Unlock personal preference', 'Buka kunci preferensi pribadi')
      : t('Lock to application default', 'Kunci ke bawaan aplikasi')
  const lockButton = (
    locked: boolean,
    field: 'locale_locked' | 'timezone_locked',
  ) => (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant={locked ? 'secondary' : 'outline'}
            aria-label={lockLabel(locked)}
            aria-pressed={locked}
            disabled={disabled}
            onClick={() => change({ [field]: !locked })}
          >
            {locked ? (
              <Lock aria-hidden="true" />
            ) : (
              <LockOpen aria-hidden="true" />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{lockLabel(locked)}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
  const dockState = pageActionState({
    dirty,
    valid,
    busy: action.busy || confirm || authorityPending,
    conflict,
  })
  return (
    <PageActionLayout
      className="space-y-4 min-w-0"
      enabled={canManage}
      dirty={dirty}
      valid={valid}
      busy={action.busy || confirm || authorityPending}
      conflict={conflict}
      labels={pageActionLabels(t)}
      left={
        <PageActionStatus
          title={t('Application settings', 'Pengaturan aplikasi')}
          state={dockState}
          detail={pageActionDetail(t, dockState)}
        />
      }
      right={
        <>
          <Button
            variant="outline"
            disabled={!dirty || action.busy}
            onClick={discard}
          >
            {t('Discard', 'Buang')}
          </Button>
          <Button
            disabled={!dirty || !valid || disabled}
            onClick={() => {
              setConfirm(true)
              action.clear()
            }}
          >
            {t('Save changes', 'Simpan perubahan')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2 items-stretch">
        <Card className="gap-0 py-0">
          <CardHeader variant="section">
            <CardTitle>
              {t('Identity & branding', 'Identitas dan merek')}
            </CardTitle>
            <CardDescription>
              {t(
                'Used throughout the application and authentication screens.',
                'Digunakan di aplikasi dan layar autentikasi.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 py-4">
            <BrandImageEditor
              kind="logo"
              revision={value.brand.logo}
              draft={brandDraft.logo}
              disabled={disabled}
              uploadAvailable={
                value.branding_upload_enabled && current.branding_upload_capable
              }
              brandName={value.name}
              brandTagline={value.tagline}
              change={(image) => changeBrand('logo', image)}
            />
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="branding-upload">
                  {t('Allow branding uploads', 'Izinkan unggahan merek')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {!current.branding_upload_capable
                    ? t(
                        'Unavailable on this server.',
                        'Tidak tersedia di server ini.',
                      )
                    : t(
                        'Applies to logo and authentication artwork. Existing images are retained.',
                        'Berlaku untuk logo dan ilustrasi autentikasi. Gambar yang ada dipertahankan.',
                      )}
                </p>
              </div>
              <Switch
                id="branding-upload"
                checked={value.branding_upload_enabled}
                disabled={
                  disabled ||
                  (!current.branding_upload_capable &&
                    !value.branding_upload_enabled)
                }
                onCheckedChange={(enabled) =>
                  change({ branding_upload_enabled: enabled })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="app-name">
                {t('Application name', 'Nama aplikasi')}
              </Label>
              <Input
                id="app-name"
                value={value.name}
                maxLength={100}
                disabled={disabled}
                onChange={(e) => change({ name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="app-tagline">
                {t('Brand tagline', 'Tagline merek')}
              </Label>
              <Input
                id="app-tagline"
                value={value.tagline}
                maxLength={160}
                disabled={disabled}
                onChange={(e) => change({ tagline: e.target.value })}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                'Use a square JPG, PNG or WebP. The built-in mark is restored when the custom logo is removed.',
                'Gunakan JPG, PNG, atau WebP persegi. Logo bawaan dipulihkan saat logo khusus dihapus.',
              )}
            </p>
          </CardContent>
        </Card>
        <Card className="gap-0 py-0">
          <CardHeader variant="section">
            <CardTitle>
              {t('Authentication appearance', 'Tampilan autentikasi')}
            </CardTitle>
            <CardDescription>
              {t(
                'Consistent brand panel on sign-in and registration.',
                'Panel merek konsisten pada masuk dan pendaftaran.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 py-4">
            <BrandImageEditor
              kind="artwork"
              revision={value.brand.artwork}
              draft={brandDraft.artwork}
              disabled={disabled}
              uploadAvailable={
                value.branding_upload_enabled && current.branding_upload_capable
              }
              change={(image) => changeBrand('artwork', image)}
              brandName={value.name}
              brandTagline={value.tagline}
            />
          </CardContent>
        </Card>
      </div>
      <Card className="gap-0 py-0">
        <CardHeader variant="section">
          <CardTitle>{t('Support contact', 'Kontak bantuan')}</CardTitle>
          <CardDescription>
            {t(
              'Configure the public contact shown in Help and Guide.',
              'Atur kontak publik yang ditampilkan di Bantuan dan Panduan.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 py-4">
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="app-support">
                {t('Support email', 'Email bantuan')}
              </Label>
              <Input
                id="app-support"
                type="email"
                value={value.support_email ?? ''}
                placeholder="support@example.test"
                maxLength={255}
                disabled={disabled}
                aria-describedby="app-support-description"
                onChange={(e) =>
                  change({ support_email: e.target.value || null })
                }
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="app-support-phone">
                {t('Support phone', 'Telepon bantuan')}
              </Label>
              <Input
                id="app-support-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={value.support_phone ?? ''}
                placeholder="+62 …"
                maxLength={40}
                disabled={disabled}
                aria-describedby="app-support-description"
                onChange={(e) =>
                  change({ support_phone: e.target.value || null })
                }
              />
            </div>
          </div>
          <p
            id="app-support-description"
            className="text-xs leading-relaxed text-muted-foreground"
          >
            {t(
              'Both optional. Use organization-owned contacts. For phone, include + and the country code (7–15 digits).',
              'Keduanya opsional. Gunakan kontak milik organisasi. Untuk telepon, sertakan + dan kode negara (7–15 digit).',
            )}
          </p>
        </CardContent>
      </Card>
      <Card className="gap-0 py-0">
        <CardHeader variant="section">
          <CardTitle>
            {t('Application preferences', 'Preferensi aplikasi')}
          </CardTitle>
          <CardDescription>
            {t(
              'Defaults apply when no personal preference exists. Lock language or timezone independently to enforce it without erasing saved personal values.',
              'Bawaan berlaku jika preferensi pribadi belum tersedia. Kunci bahasa atau zona waktu secara terpisah tanpa menghapus nilai pribadi.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="py-4 space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-2 min-w-0">
              <div className="flex items-end gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <SearchableOptionSelect
                    label={t('Default language', 'Bahasa bawaan')}
                    messages={selectMessages}
                    options={[
                      { value: 'en', label: 'English' },
                      { value: 'id', label: 'Indonesia' },
                    ]}
                    value={value.default_locale}
                    disabled={disabled}
                    allowClear={false}
                    onChange={(locale) =>
                      change({ default_locale: locale === 'id' ? 'id' : 'en' })
                    }
                  />
                </div>
                {lockButton(value.locale_locked, 'locale_locked')}
              </div>
              <p className="text-xs text-muted-foreground">
                {value.locale_locked
                  ? t(
                      'All users use the application language.',
                      'Semua pengguna menggunakan bahasa aplikasi.',
                    )
                  : t(
                      'Users may choose their own language.',
                      'Pengguna dapat memilih bahasa sendiri.',
                    )}
              </p>
            </div>
            <div className="space-y-2 min-w-0">
              <div className="flex items-end gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <SearchableOptionSelect
                    label={t('Default timezone', 'Zona waktu bawaan')}
                    messages={selectMessages}
                    options={zoneOptions}
                    value={value.default_timezone}
                    disabled={disabled}
                    allowClear={false}
                    responsiveSheet
                    onChange={(timezone) =>
                      change({ default_timezone: timezone })
                    }
                  />
                </div>
                {lockButton(value.timezone_locked, 'timezone_locked')}
              </div>
              <p className="text-xs text-muted-foreground">
                {value.timezone_locked
                  ? t(
                      'All users use the application timezone.',
                      'Semua pengguna menggunakan zona waktu aplikasi.',
                    )
                  : t(
                      'Users may choose their own timezone.',
                      'Pengguna dapat memilih zona waktu sendiri.',
                    )}
              </p>
            </div>
            <div className="space-y-2 min-w-0">
              <SearchableOptionSelect
                label={t('Default appearance', 'Tampilan bawaan')}
                messages={selectMessages}
                options={[
                  { value: 'system', label: t('System', 'Sistem') },
                  { value: 'light', label: t('Light', 'Terang') },
                  { value: 'dark', label: t('Dark', 'Gelap') },
                ]}
                value={value.default_appearance}
                disabled={disabled}
                allowClear={false}
                onChange={(appearance) =>
                  change({
                    default_appearance:
                      appearance === 'light' || appearance === 'dark'
                        ? appearance
                        : 'system',
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                {t(
                  'Users may choose their own appearance.',
                  'Pengguna dapat memilih tampilan sendiri.',
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="profile-cover-upload">
                {t(
                  'Allow profile cover uploads',
                  'Izinkan unggahan sampul profil',
                )}
              </Label>
              <p className="text-xs text-muted-foreground">
                {!current.profile_cover_upload_capable
                  ? t(
                      'Unavailable on this server.',
                      'Tidak tersedia di server ini.',
                    )
                  : t(
                      'Users may upload their own cover. Existing covers are retained.',
                      'Pengguna dapat mengunggah sampul sendiri. Sampul yang ada dipertahankan.',
                    )}
              </p>
            </div>
            <Switch
              id="profile-cover-upload"
              checked={value.profile_cover_upload_enabled}
              disabled={
                disabled ||
                (!current.profile_cover_upload_capable &&
                  !value.profile_cover_upload_enabled)
              }
              onCheckedChange={(enabled) =>
                change({ profile_cover_upload_enabled: enabled })
              }
            />
          </div>
          <SettingsAuditNote>
            {t(
              'Personal preferences are retained when locked. Saving requires identity verification and is recorded in the audit trail.',
              'Preferensi pribadi dipertahankan saat dikunci. Penyimpanan memerlukan verifikasi identitas dan dicatat dalam audit.',
            )}
          </SettingsAuditNote>
          {refreshError !== undefined && (
            <Alert variant="destructive">
              <AlertDescription className="space-y-2">
                <p>
                  {t(
                    'Could not verify current settings. Your draft is unchanged.',
                    'Pengaturan terkini belum dapat dipastikan. Draf tidak berubah.',
                  )}
                </p>
                <Button
                  variant="outline"
                  onClick={() => void reload().catch(() => {})}
                >
                  {t('Try again', 'Coba lagi')}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {conflict && (
            <Alert variant="destructive">
              <ShieldAlert />
              <AlertTitle>
                {t('Settings changed', 'Pengaturan berubah')}
              </AlertTitle>
              <AlertDescription>
                {t(
                  'Your draft was not saved. Reload before editing.',
                  'Draf belum disimpan. Muat ulang sebelum mengedit.',
                )}
                <Button
                  variant="outline"
                  className="mt-3 h-auto min-h-11 max-w-full whitespace-normal"
                  onClick={() =>
                    void reload()
                      .then(discard)
                      .catch(() => {})
                  }
                >
                  {t('Reload settings', 'Muat ulang pengaturan')}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {!confirm && !conflict && <AuthError error={action.error} />}
          {!canManage && (
            <p className="text-sm text-muted-foreground">
              {t('View-only access.', 'Akses lihat saja.')}
            </p>
          )}
        </CardContent>
      </Card>
      {confirm && canManage && (
        <AccessProofDialog
          accountId={id}
          title={t(
            'Confirm application settings',
            'Konfirmasi pengaturan aplikasi',
          )}
          description={t(
            'Review and save application settings.',
            'Tinjau dan simpan pengaturan aplikasi.',
          )}
          summary={null}
          actionLabel={t('Verify and save', 'Verifikasi dan simpan')}
          authorityReady={dirty && valid && !disabled}
          onClose={() => setConfirm(false)}
          onCommit={save}
          onError={proofError}
        />
      )}
      <SettingsDiscardDialog
        open={blocker.status === 'blocked'}
        description={t(
          'Application settings have not been saved.',
          'Pengaturan aplikasi belum disimpan.',
        )}
        onKeepEditing={() => {
          if (blocker.status === 'blocked') blocker.reset()
        }}
        onDiscard={() => {
          if (blocker.status === 'blocked') {
            discard()
            blocker.proceed()
          }
        }}
      />
    </PageActionLayout>
  )
}
