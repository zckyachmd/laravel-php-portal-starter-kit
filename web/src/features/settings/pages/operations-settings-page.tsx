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
import { useBlocker, useNavigate, useSearch } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { SettingsLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
  AuthError,
} from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { SettingsDiscardDialog } from '../components/settings-discard-dialog'
import { SettingsError } from '../components/settings-error'
import {
  getOperationsSettings,
  updateOperationsSettings,
} from '../api/operations-settings-client'
import { notifyPortal } from '@/components/shared/notify-portal'
import type { OperationsSettings } from '@/services/api/generated/operationsSettings'

export function OperationsSettingsPage() {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const canView = session.capabilities.includes('settings.operations.view')
  const canManage =
    canView && session.capabilities.includes('settings.operations.manage')
  const id = session.user?.id ?? ''
  const query = useQuery({
    queryKey: ['settings', id, 'operations'],
    queryFn: ({ signal }) => getOperationsSettings(signal),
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
    <div className="min-w-0 space-y-5">
      <header className="space-y-2 border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('Operations', 'Operasi')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Manage analytics, log visibility, and exports.',
            'Kelola analitik, visibilitas log, dan ekspor.',
          )}
        </p>
      </header>
      {query.data ? (
        <OperationsEditor
          current={query.data}
          canManage={canManage}
          pending={query.isFetching || query.isError}
          refreshError={query.isError ? query.error : undefined}
          id={id}
          reload={async () => {
            const result = await query.refetch()
            if (result.error) throw result.error
          }}
        />
      ) : (
        <SettingsLoadingSkeleton
          label={t('Loading operations settings', 'Memuat pengaturan operasi')}
          variant="operations"
          canManage={canManage}
        />
      )}
    </div>
  )
}
function OperationsEditor({
  current,
  canManage,
  pending,
  refreshError,
  id,
  reload,
}: {
  current: OperationsSettings
  canManage: boolean
  pending: boolean
  refreshError: unknown
  id: string
  reload: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const search = useSearch({ strict: false })
  const tab =
    search.tab === 'logs' || search.tab === 'exports' ? search.tab : 'analytics'
  const queryClient = useQueryClient()
  const refresh = useSessionRefresh()
  const [draft, setDraft] = useState<OperationsSettings | null>(null),
    [confirm, setConfirm] = useState(false),
    [stale, setStale] = useState(false),
    [error, setError] = useState<unknown>()
  const value = draft ?? current
  const dirty = draft !== null
  const conflict = stale || (dirty && draft.version !== current.version)
  const disabled = !canManage || pending || conflict
  const valid = [
    ['analytics_retention_days', 90],
    ['activity_visibility_days', 90],
    ['audit_visibility_days', 365],
    ['export_expiry_hours', 24],
  ].every(([key, max]) => {
    const n = value[key as keyof OperationsSettings]
    return (
      typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= Number(max)
    )
  })
  const blocker = useBlocker({
    shouldBlockFn: ({ next }) =>
      dirty && next.fullPath !== '/settings/operations',
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })
  const change = (patch: Partial<OperationsSettings>) => {
    setError(undefined)
    setDraft((old) => {
      const next = { ...(old ?? current), ...patch }
      return JSON.stringify(next) === JSON.stringify(current) ? null : next
    })
  }
  const discard = () => {
    setDraft(null)
    setStale(false)
    setError(undefined)
  }
  const integer = (
    key:
      | 'analytics_retention_days'
      | 'activity_visibility_days'
      | 'audit_visibility_days'
      | 'export_expiry_hours',
    label: string,
    max: number,
    helper: string,
  ) => (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={key}>{label}</Label>
      <Input
        id={key}
        type="number"
        min={1}
        max={max}
        value={Number.isNaN(value[key]) ? '' : value[key]}
        onChange={(e) => change({ [key]: e.target.valueAsNumber })}
        disabled={disabled}
        aria-describedby={key + '-help'}
        aria-invalid={
          !Number.isInteger(value[key]) || value[key] < 1 || value[key] > max
        }
      />
      <p id={key + '-help'} className="text-xs text-muted-foreground">
        {helper} {t('Whole number 1–', 'Bilangan bulat 1–')}
        {max}.
      </p>
    </div>
  )
  const toggle = (
    key: 'analytics_enabled' | 'exports_enabled',
    label: string,
    help: string,
  ) => (
    <div className="flex items-center justify-between gap-3 border-b pb-4">
      <div className="min-w-0 space-y-1">
        <Label htmlFor={key}>{label}</Label>
        <p className="text-xs text-muted-foreground">{help}</p>
      </div>
      <Switch
        id={key}
        checked={value[key]}
        disabled={
          disabled ||
          (key === 'exports_enabled' &&
            !current.exports_capable &&
            !value.exports_enabled)
        }
        onCheckedChange={(v) => change({ [key]: v })}
      />
    </div>
  )
  const dockState = pageActionState({
    dirty,
    valid,
    busy: confirm || pending,
    conflict,
  })
  return (
    <PageActionLayout
      className="space-y-4 min-w-0"
      enabled={canManage}
      dirty={dirty}
      valid={valid}
      busy={confirm || pending}
      conflict={conflict}
      labels={pageActionLabels(t)}
      left={
        <PageActionStatus
          title={t('Operations policy', 'Kebijakan operasi')}
          state={dockState}
          detail={pageActionDetail(t, dockState)}
        />
      }
      right={
        <>
          <Button variant="outline" disabled={!dirty} onClick={discard}>
            {t('Discard', 'Buang')}
          </Button>
          <Button
            disabled={!dirty || !valid || disabled}
            onClick={() => setConfirm(true)}
          >
            {t('Save changes', 'Simpan perubahan')}
          </Button>
        </>
      }
    >
      <Tabs
        value={tab}
        onValueChange={(next) => {
          if (next === 'analytics' || next === 'logs' || next === 'exports')
            void navigate({
              to: '/settings/operations',
              search: { tab: next },
              resetScroll: false,
            })
        }}
        className="min-w-0"
      >
        <TabsList
          className="w-full justify-start gap-0 border-b p-0 sm:gap-5"
          variant="line"
        >
          <TabsTrigger
            className="min-h-11 px-1 sm:flex-none sm:px-0"
            value="analytics"
          >
            {t('Analytics', 'Analitik')}
          </TabsTrigger>
          <TabsTrigger
            className="min-h-11 px-1 sm:flex-none sm:px-0"
            value="exports"
          >
            {t('Exports', 'Ekspor')}
          </TabsTrigger>
          <TabsTrigger
            className="min-h-11 px-1 sm:flex-none sm:px-0"
            value="logs"
          >
            {t('History', 'Riwayat')}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <Card className="gap-0 settings-panel">
        <CardHeader className="border-b bg-muted/30 pb-3">
          <CardTitle>
            {tab === 'analytics'
              ? t('Analytics collection', 'Pengumpulan analitik')
              : tab === 'logs'
                ? t('Log visibility', 'Visibilitas log')
                : t('Export policy', 'Kebijakan ekspor')}
          </CardTitle>
          <CardDescription>
            {tab === 'analytics'
              ? t('Configure aggregate analytics.', 'Atur analitik agregat.')
              : tab === 'logs'
                ? t(
                    'Control how much history is visible.',
                    'Atur riwayat yang terlihat.',
                  )
                : t(
                    'Configure availability and expiry of exports.',
                    'Atur ketersediaan dan kedaluwarsa ekspor.',
                  )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 py-4">
          {tab === 'analytics' ? (
            <>
              {toggle(
                'analytics_enabled',
                t('Collect analytics', 'Kumpulkan analitik'),
                t(
                  'Controls collection of new aggregate metrics.',
                  'Mengatur pengumpulan metrik agregat baru.',
                ),
              )}
              {integer(
                'analytics_retention_days',
                t('Retention (days)', 'Retensi (hari)'),
                90,
                t(
                  'Cleanup continues even when collection is paused. Shortening the window removes eligible aggregates.',
                  'Pembersihan tetap berjalan saat pengumpulan dinonaktifkan. Memperpendek retensi menghapus agregat yang memenuhi syarat.',
                ),
              )}
            </>
          ) : tab === 'logs' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {integer(
                'activity_visibility_days',
                t('Activity visibility (days)', 'Visibilitas aktivitas (hari)'),
                90,
                t(
                  'Limits visible history without deleting records.',
                  'Membatasi riwayat yang terlihat tanpa menghapus catatan.',
                ),
              )}
              {integer(
                'audit_visibility_days',
                t('Audit visibility (days)', 'Visibilitas audit (hari)'),
                365,
                t(
                  'Limits visible audit history without deleting evidence.',
                  'Membatasi riwayat audit yang terlihat tanpa menghapus bukti.',
                ),
              )}
            </div>
          ) : (
            <>
              {toggle(
                'exports_enabled',
                t('Enable exports', 'Aktifkan ekspor'),
                current.exports_capable
                  ? t(
                      'Allow supported operations exports.',
                      'Izinkan ekspor operasi yang didukung.',
                    )
                  : t(
                      'Export support is not available on this deployment.',
                      'Dukungan ekspor tidak tersedia pada instalasi ini.',
                    ),
              )}
              {integer(
                'export_expiry_hours',
                t('Export expiry (hours)', 'Kedaluwarsa ekspor (jam)'),
                24,
                t(
                  'Controls expiry of newly created exports.',
                  'Mengatur kedaluwarsa ekspor yang baru dibuat.',
                ),
              )}
            </>
          )}
          {!canManage && (
            <p className="text-xs text-muted-foreground">
              {t(
                'You have view-only access.',
                'Anda hanya memiliki akses lihat.',
              )}
            </p>
          )}
          {conflict || refreshError !== undefined ? (
            <Alert variant="destructive">
              <AlertTitle>
                {t('Verify latest policy', 'Verifikasi kebijakan terbaru')}
              </AlertTitle>
              <AlertDescription className="space-y-2">
                <p>
                  {t(
                    'Your draft is unchanged. Reload the current policy to discard the draft.',
                    'Draf tidak berubah. Muat ulang kebijakan terkini untuk membuang draf.',
                  )}
                </p>
                <Button
                  variant="outline"
                  onClick={() => void reload().then(discard, setError)}
                >
                  {t('Reload current policy', 'Muat ulang kebijakan')}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <AuthError error={error} />
          {canManage && (
            <p className="text-xs text-muted-foreground">
              {t(
                'Changes are recorded in the audit trail.',
                'Perubahan dicatat dalam audit.',
              )}
            </p>
          )}
        </CardContent>
      </Card>
      {confirm && canManage && (
        <AccessProofDialog
          accountId={id}
          title={t('Confirm operations change', 'Konfirmasi perubahan operasi')}
          description={t(
            'Save your operations policy.',
            'Simpan kebijakan operasi.',
          )}
          summary={null}
          actionLabel={t('Verify and save', 'Verifikasi dan simpan')}
          authorityReady={dirty && valid && !disabled}
          onClose={() => setConfirm(false)}
          onError={(e) => {
            if (e instanceof ApiHttpError && e.status === 409) {
              setStale(true)
              setConfirm(false)
            } else if (
              e instanceof ApiHttpError &&
              [401, 403].includes(e.status)
            ) {
              setConfirm(false)
              void refresh().catch(() => {})
            }
          }}
          onCommit={async () => {
            if (!draft || disabled || !valid) return
            const {
              exports_capable: _capable,
              exports_available: _available,
              ...input
            } = draft
            const saved = await updateOperationsSettings(input)
            queryClient.setQueryData(['settings', id, 'operations'], saved)
            discard()
            setConfirm(false)
            notifyPortal({
              operationId: 'settings.operations.save',
              title: t(
                'Operations policy saved',
                'Kebijakan operasi tersimpan',
              ),
              variant: 'success',
              dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
            })
            await refresh()
          }}
        />
      )}
      <SettingsDiscardDialog
        open={blocker.status === 'blocked'}
        description={t(
          'Your operations policy draft has not been saved.',
          'Draf kebijakan operasi belum tersimpan.',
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
