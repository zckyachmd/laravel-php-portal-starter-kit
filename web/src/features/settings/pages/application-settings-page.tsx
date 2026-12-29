import { usePasskeySupport } from '@/features/auth/api/use-passkey-support'
import { useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Lock,
  LockOpen,
  ShieldAlert,
  ShieldCheck,
  Fingerprint,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAccountSecurity, useAccountPasskeys } from '@/features/account'
import {
  useAuthLanguage,
  useAuthAction,
  useSessionIdentity,
  useAuthOptions,
  useSessionRefresh,
  AuthError,
  WorkingButton,
  PasswordField,
  confirmPassword,
  verifyPasskey,
  PasskeyErrorNotice,
} from '@/features/auth'
import { blocksAccountDraftNavigation } from '@/features/account/components/account-draft-navigation'
import { SettingsError } from '../components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import { BrandImageEditor } from '../components/branding-media'
import { type BrandImages, type BrandKind } from '../components/brand-assets'
import type { ApplicationSettings } from '@/services/api/generated/applicationSettings'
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
    (query.error instanceof ApiHttpError && query.error.status === 403)
  )
    return <SettingsError code={403} />
  if (query.error instanceof ApiHttpError && query.error.status === 500)
    return <SettingsError code={500} retry={() => void query.refetch()} />
  return (
    <div className="min-w-0 space-y-5">
      <header className="space-y-2 border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('Application', 'Aplikasi')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Configure application identity and default preferences.',
            'Atur identitas aplikasi dan preferensi bawaan.',
          )}
        </p>
      </header>
      {query.isError ? (
        <Card>
          <CardContent className="space-y-3">
            <AuthError error={query.error} />
            <Button variant="outline" onClick={() => void query.refetch()}>
              {t('Try again', 'Coba lagi')}
            </Button>
          </CardContent>
        </Card>
      ) : !query.data ? (
        <Card>
          <CardContent
            role="status"
            aria-label={t(
              'Loading application settings',
              'Memuat pengaturan aplikasi',
            )}
            className="space-y-4"
          >
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : (
        <Editor
          current={query.data}
          canManage={canManage}
          id={id}
          reload={async () => {
            await query.refetch()
          }}
        />
      )}
    </div>
  )
}

function Editor({
  current,
  canManage,
  id,
  reload,
}: {
  current: ApplicationSettings
  canManage: boolean
  id: string
  reload: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const refresh = useSessionRefresh()
  const options = useAuthOptions()
  const devicePasskeysSupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const security = useAccountSecurity(id)
  const passkeys = useAccountPasskeys(
    id,
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const passwordEligible =
    security.data?.password_enabled === true && !security.isError
  const passkeyEligible =
    !passkeys.isError &&
    options.data?.passkeys_enabled === true &&
    !!passkeys.data?.passkeys.length &&
    devicePasskeysSupported
  const [brandDraft, setBrandDraft] = useState<BrandImages>({})
  const [draft, setDraft] = useState<ApplicationSettings | null>(null)
  const [stale, setStale] = useState(false),
    [confirm, setConfirm] = useState(false),
    [password, setPassword] = useState('')
  const action = useAuthAction()
  const value = draft ?? current,
    dirty = draft !== null,
    conflict = stale || (draft !== null && draft.version !== current.version)
  const disabled = !canManage || conflict || action.busy
  const valid =
    !!value.name.trim() &&
    (!value.support_email ||
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.support_email))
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
  function close() {
    if (!action.busy) {
      setConfirm(false)
      setPassword('')
      action.clear()
    }
  }
  function save(method: 'password' | 'passkey') {
    if (
      !draft ||
      disabled ||
      !valid ||
      (method === 'password' && (!passwordEligible || !password)) ||
      (method === 'passkey' && !passkeyEligible)
    )
      return
    const submitted = { ...draft }
    void action.run(
      async () => {
        if (method === 'password') await confirmPassword(password)
        else await verifyPasskey('confirm')
        setPassword('')
        const saved = await updateApplicationSettings(submitted, brandDraft)
        setBrandDraft({})
        setDraft(null)
        setStale(false)
        setConfirm(false)
        client.setQueryData(['settings', id, 'application'], saved)
        client.setQueryData(applicationDescriptorKey, saved)
        await client.invalidateQueries({
          queryKey: ['account', id, 'preferences'],
        })
        notifyPortal({
          operationId: 'settings.application.save',
          title: t(
            'Application settings saved',
            'Pengaturan aplikasi tersimpan',
          ),
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
      },
      (error) => {
        setPassword('')
        if (error instanceof ApiHttpError && error.status === 409) {
          setStale(true)
          setConfirm(false)
        }
        if (
          error instanceof ApiHttpError &&
          [401, 403].includes(error.status)
        ) {
          setConfirm(false)
          void refresh().catch(() => {})
        }
      },
    )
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
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2 items-stretch">
        <Card className="gap-0 settings-panel">
          <CardHeader className="border-b bg-muted/30 pb-3">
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
              uploadAvailable={value.brand.upload_available}
              brandName={value.name}
              brandTagline={value.tagline}
              change={(image) => changeBrand('logo', image)}
            />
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
        <Card className="gap-0 settings-panel">
          <CardHeader className="border-b bg-muted/30 pb-3">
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
              uploadAvailable={value.brand.upload_available}
              change={(image) => changeBrand('artwork', image)}
              brandName={value.name}
              brandTagline={value.tagline}
            />
            <div className="space-y-2">
              <Label htmlFor="app-support">
                {t('Support email', 'Email bantuan')}
              </Label>
              <Input
                id="app-support"
                type="email"
                value={value.support_email ?? ''}
                maxLength={255}
                disabled={disabled}
                onChange={(e) =>
                  change({ support_email: e.target.value || null })
                }
              />
              <p className="text-xs text-muted-foreground">
                {t(
                  'Optional. This address will be visible to users seeking help.',
                  'Opsional. Alamat ini terlihat oleh pengguna yang membutuhkan bantuan.',
                )}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
      <Card className="gap-0 settings-panel">
        <CardHeader className="border-b bg-muted/30 pb-3">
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
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
            {t(
              'Personal preferences are retained when locked. Saving requires identity verification and is recorded in the audit trail.',
              'Preferensi pribadi dipertahankan saat dikunci. Penyimpanan memerlukan verifikasi identitas dan dicatat dalam audit.',
            )}
          </p>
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
              </AlertDescription>
              <Button
                variant="outline"
                onClick={() => void reload().then(discard)}
              >
                {t('Reload settings', 'Muat ulang pengaturan')}
              </Button>
            </Alert>
          )}
          {!confirm && !conflict && <AuthError error={action.error} />}
          {!canManage && (
            <p className="text-sm text-muted-foreground">
              {t('View-only access.', 'Akses lihat saja.')}
            </p>
          )}
        </CardContent>
        <CardFooter className="flex flex-wrap justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {dirty
              ? t('Unsaved changes', 'Perubahan belum disimpan')
              : t(
                  'Changes are recorded in the audit trail.',
                  'Perubahan dicatat dalam audit.',
                )}
          </span>
          {canManage && (
            <div className="flex gap-2">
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
                  setPassword('')
                  setConfirm(true)
                  action.clear()
                }}
              >
                {t('Save changes', 'Simpan perubahan')}
              </Button>
            </div>
          )}
        </CardFooter>
      </Card>
      <Dialog
        open={confirm}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent
          showCloseButton={!action.busy}
          onEscapeKeyDown={(e) => {
            if (action.busy) e.preventDefault()
          }}
          onInteractOutside={(e) => {
            if (action.busy) e.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {t(
                'Confirm application settings',
                'Konfirmasi pengaturan aplikasi',
              )}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Verify your identity before saving the application settings.',
                'Verifikasi identitas sebelum menyimpan pengaturan aplikasi.',
              )}
            </DialogDescription>
          </DialogHeader>
          {passwordEligible && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                save('password')
              }}
            >
              <PasswordField
                id="application-password"
                value={password}
                onChange={setPassword}
                label={t('Confirm password', 'Konfirmasi kata sandi')}
                disabled={action.busy}
              />
              <WorkingButton
                type="submit"
                busy={action.busy}
                disabled={!password}
                className="w-full"
              >
                {t('Confirm and save', 'Konfirmasi dan simpan')}
              </WorkingButton>
            </form>
          )}
          {passkeyEligible && (
            <WorkingButton
              type="button"
              variant="outline"
              busy={action.busy}
              onClick={() => save('passkey')}
              className="w-full"
            >
              <Fingerprint aria-hidden="true" />
              {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
            </WorkingButton>
          )}
          {!passwordEligible && !passkeyEligible && (
            <p className="text-sm text-muted-foreground">
              {t(
                'No supported confirmation method is available.',
                'Tidak ada metode konfirmasi yang tersedia.',
              )}
            </p>
          )}
          <PasskeyErrorNotice error={action.error} />
          <DialogFooter>
            <Button variant="outline" disabled={action.busy} onClick={close}>
              {t('Cancel', 'Batal')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
                'Application settings have not been saved.',
                'Pengaturan aplikasi belum tersimpan.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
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
