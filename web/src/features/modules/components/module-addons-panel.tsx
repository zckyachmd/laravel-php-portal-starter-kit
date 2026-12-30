import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { MessageCircle, Newspaper } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { consoleWorkspaceOptions } from '@/features/team-workspace/workspace-state'
import { eligibleChatWorkspaces } from '@/components/shared/addon-navigation'
import {
  authBoundaryIdentity,
  sessionKey,
} from '@/features/auth/api/session-state'
import { authorizedNavigationKey } from '@/features/account/api/authorized-navigation'
import { ApiHttpError } from '@/services/api/client'
import {
  addonSettingsPaths,
  registeredAddonSettingsRoutes,
  type AddonKey,
} from '../addon-registry-contract'
import { getAddons } from '../api/addon-client'
import { ModuleAddonControl } from './module-addon-control'
import { useAddonActivation } from './use-addon-activation'

const addonCopy = {
  announcements: {
    en: 'Announcements',
    id: 'Pengumuman',
    descriptionEn: 'Publish announcements for eligible audiences.',
    descriptionId: 'Terbitkan pengumuman untuk audiens yang sesuai.',
    Icon: Newspaper,
  },
  chat: {
    en: 'Chat',
    id: 'Chat',
    descriptionEn: 'Enable direct conversations for eligible accounts.',
    descriptionId: 'Aktifkan percakapan langsung untuk akun yang sesuai.',
    Icon: MessageCircle,
  },
} satisfies Record<
  AddonKey,
  {
    en: string
    id: string
    descriptionEn: string
    descriptionId: string
    Icon: typeof Newspaper
  }
>

/** The only modal for activation from Modules and Settings. */
export function AddonActivationProofDialog({
  accountId,
  label,
  activation,
}: {
  accountId: string
  label: string
  activation: ReturnType<typeof useAddonActivation>
}) {
  const { t } = useAuthLanguage()
  const review = activation.review
  if (!review) return null
  return (
    <AccessProofDialog
      key={review.key + ':' + review.expectedVersion + ':' + review.enabled}
      accountId={accountId}
      title={
        review.enabled
          ? t('Enable ' + label, 'Aktifkan ' + label)
          : t('Disable ' + label, 'Nonaktifkan ' + label)
      }
      description={t(
        'Review this application-wide change and verify your identity.',
        'Tinjau perubahan untuk seluruh aplikasi ini dan verifikasi identitas Anda.',
      )}
      summary={
        <div className="space-y-2 rounded-lg border bg-muted/30 p-4">
          <p className="font-medium">
            {review.enabled
              ? t('Enable feature availability', 'Aktifkan ketersediaan fitur')
              : t(
                  'Disable feature availability',
                  'Nonaktifkan ketersediaan fitur',
                )}
          </p>
          <p className="leading-relaxed text-muted-foreground">
            {review.enabled
              ? t(
                  'Only eligible accounts can use this add-on. Existing role and audience rules still apply.',
                  'Hanya akun yang memenuhi syarat dapat menggunakan add-on. Aturan peran dan audiens tetap berlaku.',
                )
              : t(
                  'Users can no longer use this add-on while disabled. Existing records are not deleted by this action.',
                  'Pengguna tidak dapat menggunakan add-on selama nonaktif. Tindakan ini tidak menghapus catatan yang ada.',
                )}
          </p>
        </div>
      }
      actionLabel={
        review.enabled
          ? t('Enable add-on', 'Aktifkan add-on')
          : t('Disable add-on', 'Nonaktifkan add-on')
      }
      authorityReady={activation.authorityReady}
      destructive={!review.enabled}
      onClose={activation.close}
      onCommit={activation.commit}
      onError={() => {
        /* Shared proof dialog owns safe validation feedback. */
      }}
    />
  )
}

export function ModuleAddonsPanel(props: { authorityReady: boolean }) {
  const identity = authBoundaryIdentity(useSessionIdentity())
  return <ModuleAddonsContent key={identity} {...props} />
}

function ModuleAddonsContent({ authorityReady }: { authorityReady: boolean }) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const identity = authBoundaryIdentity(session)
  const accountId = session.user?.id ?? ''
  const router = useRouter()
  const qc = useQueryClient()
  const enabled =
    session.state === 'authenticated' &&
    session.capabilities.includes('modules.view') &&
    !!accountId
  const query = useQuery({
    queryKey: ['modules', accountId, 'addons', identity],
    queryFn: ({ signal }) => getAddons(signal),
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const workspaceList = useWorkspaceList(true)
  const chatWorkspaces = eligibleChatWorkspaces(
    consoleWorkspaceOptions(workspaceList),
    session.chat_access?.teams,
  )
  const descriptors = enabled && !query.isError ? (query.data ?? []) : []
  const registeredSettingsRoutes = registeredAddonSettingsRoutes(
    Object.keys(router.routesByPath),
  )
  const activation = useAddonActivation({
    identity,
    descriptors,
    capabilities: session.capabilities,
    authorityReady:
      enabled && authorityReady && query.isSuccess && !query.isFetching,
    refresh: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: sessionKey, exact: true }),
        qc.invalidateQueries({ queryKey: ['news', accountId] }),
        qc.invalidateQueries({ queryKey: ['modules', accountId, 'addons'] }),
        qc.invalidateQueries({
          queryKey: ['modules', accountId, 'registry'],
          exact: true,
        }),
        qc.invalidateQueries({
          queryKey: authorizedNavigationKey(accountId),
          exact: true,
        }),
      ]),
  })
  if (!enabled) return null
  // Staged deployments may not have installed the optional endpoint yet. A
  // missing descriptor never manufactures an unavailable or disabled feature.
  if (query.isError) {
    if (
      query.error instanceof ApiHttpError &&
      [401, 403, 404].includes(query.error.status)
    )
      return null
    return (
      <Alert>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {t(
              'Could not check optional add-ons.',
              'Add-on opsional belum dapat diperiksa.',
            )}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            {t('Try again', 'Coba lagi')}
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
  if (!descriptors.length) return null
  return (
    <section
      className="min-w-0 space-y-2"
      aria-label={t('Optional add-ons', 'Add-on opsional')}
    >
      <div>
        <h2 className="text-base font-semibold">
          {t('Optional add-ons', 'Add-on opsional')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Control feature availability separately from navigation.',
            'Atur ketersediaan fitur secara terpisah dari navigasi.',
          )}
        </p>
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {descriptors.map((descriptor) => {
          const copy = addonCopy[descriptor.key]
          const label = t(copy.en, copy.id)
          return (
            <li
              key={descriptor.key}
              className="grid min-w-0 gap-3 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted/30">
                  <copy.Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="font-medium">{label}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    {t(copy.descriptionEn, copy.descriptionId)}
                  </p>
                  {descriptor.key === 'chat' &&
                    descriptor.state === 'enabled' &&
                    descriptor.deployment_available &&
                    workspaceList.isSuccess && (
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {chatWorkspaces.length
                          ? t(
                              'Open Chat and choose an eligible team without leaving the console.',
                              'Buka Chat dan pilih tim yang memenuhi syarat tanpa meninggalkan konsol.',
                            )
                          : t(
                              'Chat needs an active team membership and View own team conversations permission. Sending or starting conversations requires the corresponding team permissions. App admin access alone does not grant team chat.',
                              'Chat memerlukan keanggotaan tim aktif dan izin Lihat percakapan tim sendiri. Mengirim atau memulai percakapan memerlukan izin tim terkait. Akses admin aplikasi saja tidak memberikan akses chat tim.',
                            )}
                      </p>
                    )}
                </div>
              </div>
              <ModuleAddonControl
                label={label}
                descriptor={descriptor}
                capabilities={session.capabilities}
                registeredSettingsRoutes={registeredSettingsRoutes}
                authorityReady={
                  enabled &&
                  authorityReady &&
                  query.isSuccess &&
                  !query.isFetching
                }
                busy={activation.busy}
                onReview={(intent) => void activation.start(intent)}
                onOpenSettings={(route) => {
                  // Exact allowlisted path must exist in the current router tree;
                  // no arbitrary server-supplied destination or inferred route.
                  const path = addonSettingsPaths[route]
                  if (registeredSettingsRoutes.includes(route))
                    void router.navigate({ to: path as never })
                }}
                t={t}
              />
            </li>
          )
        })}
      </ul>
      {activation.review && (
        <AddonActivationProofDialog
          accountId={accountId}
          label={t(
            addonCopy[activation.review.key].en,
            addonCopy[activation.review.key].id,
          )}
          activation={activation}
        />
      )}
    </section>
  )
}
