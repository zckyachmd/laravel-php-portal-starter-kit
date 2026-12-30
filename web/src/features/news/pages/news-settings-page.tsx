import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  AuthOperationFeedback,
} from '@/features/auth'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '@/features/auth/api/session-state'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { ModuleAddonControl } from '@/features/modules/components/module-addon-control'
import { useAddonActivation } from '@/features/modules/components/use-addon-activation'
import { AddonActivationProofDialog } from '@/features/modules/components/module-addons-panel'
import type { ModuleAddonDescriptor } from '@/features/modules/addon-registry-contract'
import { NewsPolicyPanel } from '../components/news-policy'
import {
  getNewsSettings,
  reviewNewsSettings,
  commitNewsSettings,
} from '../api/news-client'
import type {
  NewsPolicy,
  NewsView,
  NewsPolicyCapabilities,
} from '../news-state'
export function NewsSettingsPage() {
  const session = useSessionIdentity(),
    { t } = useAuthLanguage(),
    client = useQueryClient(),
    action = useAuthAction()
  const accountId = session.user?.id ?? '',
    identity = authBoundaryIdentity(session),
    enabled =
      session.state === 'authenticated' &&
      session.capabilities.includes('settings.announcements.view')
  const query = useQuery({
    queryKey: ['news', accountId, 'policy', identity],
    queryFn: ({ signal }) => getNewsSettings(signal),
    enabled,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const current =
    enabled && !query.isError && query.isSuccess ? query.data : undefined
  const [draft, setDraft] = useState<{
      identity: string
      policy: NewsPolicy
    } | null>(null),
    [review, setReview] = useState<{
      identity: string
      policy: NewsPolicy
      token: string
    } | null>(null)
  const activeDraft = draft?.identity === identity ? draft.policy : null,
    conflict = !!activeDraft && current?.policy.version !== activeDraft.version
  const caps: NewsPolicyCapabilities = current?.capabilities ?? {
    canView: enabled,
    canManage: false,
    canActivate: false,
  }
  const view: NewsView<NewsPolicy> =
    !enabled || (query.isError && accessDenied(query.error))
      ? { kind: 'unavailable' }
      : query.isError
        ? { kind: 'error' }
        : !current
          ? { kind: 'loading' }
          : { kind: 'ready', data: current.policy }
  const descriptor: ModuleAddonDescriptor | undefined = current
    ? {
        key: 'announcements',
        state: current.policy.enabled ? 'enabled' : 'disabled',
        policy_version: current.policy.version,
        deployment_available: current.deploymentAvailable,
        can_activate:
          caps.canActivate &&
          (current.deploymentAvailable || current.policy.enabled),
        can_view_settings: caps.canView,
        settings_route_key: caps.canView ? 'settings-modules-news' : null,
      }
    : undefined
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['news', accountId] }),
      client.invalidateQueries({ queryKey: ['modules', accountId, 'addons'] }),
      client.invalidateQueries({
        queryKey: ['account', accountId, 'notifications'],
      }),
    ])
  const activation = useAddonActivation({
    identity,
    descriptors: descriptor ? [descriptor] : [],
    capabilities: session.capabilities,
    authorityReady: !!current && !query.isFetching && !activeDraft,
    surface: 'settings',
    refresh,
  })
  const currentReview =
    review?.identity === identity &&
    review.policy.version === current?.policy.version &&
    caps.canManage &&
    current?.policy.enabled
      ? review
      : null
  const validIdentity = () =>
    authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) === identity
  const onReview = (policy: NewsPolicy) =>
    void action.run(async () => {
      if (
        !validIdentity() ||
        !current ||
        policy.version !== current.policy.version ||
        !caps.canManage
      )
        return
      const token = await reviewNewsSettings(policy)
      if (validIdentity()) setReview({ identity, policy, token })
    })
  return (
    <>
      <NewsPolicyPanel
        view={view}
        draft={activeDraft}
        capabilities={caps}
        delivery={current?.delivery ?? { push: 'unavailable', email: 'off' }}
        busy={action.busy || activation.busy}
        conflict={conflict}
        onChange={(policy) => setDraft({ identity, policy })}
        onDiscard={() => setDraft(null)}
        onReview={onReview}
        activationControl={
          descriptor ? (
            <ModuleAddonControl
              label={t('Announcements', 'Pengumuman')}
              descriptor={descriptor}
              capabilities={session.capabilities}
              authorityReady={!!current && !query.isFetching && !activeDraft}
              busy={activation.busy || action.busy}
              variant="detail"
              surface="settings"
              registeredSettingsRoutes={['settings-modules-news']}
              onReview={activation.start}
              t={t}
            />
          ) : null
        }
      />
      <AddonActivationProofDialog
        accountId={accountId}
        label={t('Announcements', 'Pengumuman')}
        activation={activation}
      />
      {currentReview && (
        <AccessProofDialog
          accountId={accountId}
          title={t(
            'Review Announcement settings',
            'Tinjau pengaturan pengumuman',
          )}
          description={t(
            'Verify your identity to save these policy changes.',
            'Verifikasi identitas untuk menyimpan perubahan kebijakan.',
          )}
          summary={
            <div className="rounded-lg border p-3 space-y-1 text-sm">
              <p>
                {t('Default expiry', 'Kedaluwarsa bawaan')}:{' '}
                {currentReview.policy.default_expiry_days} {t('days', 'hari')}
              </p>
              <p>
                {t('Archive retention', 'Retensi arsip')}:{' '}
                {currentReview.policy.archive_retention_days}{' '}
                {t('days', 'hari')}
              </p>
              <p>
                {t('Optional push', 'Push opsional')}:{' '}
                {currentReview.policy.push_enabled
                  ? t('On', 'Aktif')
                  : t('Off', 'Nonaktif')}
              </p>
            </div>
          }
          actionLabel={t('Save changes', 'Simpan perubahan')}
          authorityReady={!!currentReview && !query.isFetching}
          onClose={() => setReview(null)}
          onCommit={async () => {
            if (!validIdentity()) throw new Error('Announcement access changed')
            await commitNewsSettings(currentReview.policy, currentReview.token)
            if (validIdentity()) {
              setReview(null)
              setDraft(null)
              await refresh()
            }
          }}
          onError={() => {}}
        />
      )}
      <AuthOperationFeedback error={action.error} operationId="news.settings" />
    </>
  )
}
