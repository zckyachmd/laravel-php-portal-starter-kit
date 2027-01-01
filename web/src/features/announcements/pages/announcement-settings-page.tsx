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
import { addonSettingsAvailable } from '@/features/modules/addon-registry-contract'
import { AddonSettingsUnavailable } from '@/features/modules/components/addon-settings-unavailable'
import { AnnouncementPolicyPanel } from '../components/announcement-policy'
import {
  getAnnouncementSettings,
  reviewAnnouncementSettings,
  commitAnnouncementSettings,
} from '../api/announcement-client'
import type {
  AnnouncementPolicy,
  AnnouncementView,
  AnnouncementPolicyCapabilities,
} from '../announcement-state'
export function AnnouncementSettingsPage() {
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
    queryFn: ({ signal }) => getAnnouncementSettings(signal),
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
      policy: AnnouncementPolicy
    } | null>(null),
    [review, setReview] = useState<{
      identity: string
      policy: AnnouncementPolicy
      token: string
    } | null>(null)
  const activeDraft = draft?.identity === identity ? draft.policy : null,
    conflict = !!activeDraft && current?.policy.version !== activeDraft.version
  const caps: AnnouncementPolicyCapabilities = current?.capabilities ?? {
    canView: enabled,
    canManage: false,
    canActivate: false,
  }
  const view: AnnouncementView<AnnouncementPolicy> =
    !enabled || (query.isError && accessDenied(query.error))
      ? { kind: 'unavailable' }
      : query.isError
        ? { kind: 'error' }
        : !current
          ? { kind: 'loading' }
          : { kind: 'ready', data: current.policy }
  const canConfigure =
    !!current &&
    addonSettingsAvailable({
      enabled: current.policy.enabled,
      deploymentAvailable: current.deploymentAvailable,
      canView: caps.canView,
    })
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['news', accountId] }),
      client.invalidateQueries({ queryKey: ['modules', accountId, 'addons'] }),
      client.invalidateQueries({
        queryKey: ['account', accountId, 'notifications'],
      }),
    ])
  const currentReview =
    review?.identity === identity &&
    review.policy.version === current?.policy.version &&
    caps.canManage &&
    canConfigure &&
    review.policy.enabled === current?.policy.enabled
      ? review
      : null
  const validIdentity = () =>
    authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) === identity
  const onReview = (policy: AnnouncementPolicy) =>
    void action.run(async () => {
      if (
        !validIdentity() ||
        !current ||
        policy.version !== current.policy.version ||
        !caps.canManage ||
        !canConfigure ||
        policy.enabled !== current.policy.enabled
      )
        return
      const token = await reviewAnnouncementSettings(policy)
      if (validIdentity()) setReview({ identity, policy, token })
    })
  if (enabled && ((current && !canConfigure) || query.isError))
    return <AddonSettingsUnavailable title={t('Announcements', 'Pengumuman')} />
  return (
    <>
      <AnnouncementPolicyPanel
        view={view}
        draft={activeDraft}
        capabilities={caps}
        delivery={
          current?.delivery ?? { push: 'unavailable', email: 'unavailable' }
        }
        busy={action.busy}
        conflict={conflict}
        onChange={(policy) => setDraft({ identity, policy })}
        onDiscard={() => setDraft(null)}
        onReview={onReview}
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
                {t('Optional email', 'Email opsional')}:{' '}
                {currentReview.policy.email_enabled
                  ? t('On', 'Aktif')
                  : t('Off', 'Nonaktif')}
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
            await commitAnnouncementSettings(
              currentReview.policy,
              currentReview.token,
            )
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
