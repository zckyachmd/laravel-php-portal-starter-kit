import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AuthOperationFeedback,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
} from '@/features/auth'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '@/features/auth/api/session-state'
import { PageHeader } from '@/components/shared/page-header'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import { pageActionState } from '@/components/shared/page-action-dock-state'
import { PageHeaderLoading } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { SettingsError } from '@/features/settings/components/settings-error'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { ModuleAddonControl } from '@/features/modules/components/module-addon-control'
import { AddonActivationProofDialog } from '@/features/modules/components/module-addons-panel'
import { useAddonActivation } from '@/features/modules/components/use-addon-activation'
import {
  chatFlags,
  chatLimits,
  getChatSettings,
  reviewChatSettings,
  commitChatSettings,
  type ChatPolicy,
} from '../api/chat-settings-client'

export function ChatSettingsPage() {
  const session = useSessionIdentity(),
    { t } = useAuthLanguage(),
    client = useQueryClient(),
    action = useAuthAction()
  const identity = authBoundaryIdentity(session),
    account = session.user?.id ?? '',
    enabled =
      session.state === 'authenticated' &&
      session.chat_access?.settings === true
  const query = useQuery({
    queryKey: ['chat', account, 'settings', identity],
    queryFn: ({ signal }) => getChatSettings(signal),
    enabled,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const current =
    enabled && query.isSuccess && !query.isError ? query.data : undefined
  const [draft, setDraft] = useState<{
    identity: string
    version: number
    policy: ChatPolicy
  } | null>(null)
  const [review, setReview] = useState<{
    identity: string
    version: number
    policy: ChatPolicy
    token: string
  } | null>(null)
  const active = draft?.identity === identity ? draft : null
  const version = current?.descriptor.policy_version ?? null
  const policy = active?.policy ?? current?.policy
  const conflict = !!active && active.version !== version
  const dirty =
    !!active &&
    !!current &&
    Object.keys(active.policy).some(
      (key) =>
        active.policy[key as keyof ChatPolicy] !==
        current.policy[key as keyof ChatPolicy],
    )
  const valid =
    !!policy &&
    Object.entries(chatLimits).every(
      ([key, [min, max]]) =>
        Number.isInteger(policy[key as keyof ChatPolicy]) &&
        Number(policy[key as keyof ChatPolicy]) >= min &&
        Number(policy[key as keyof ChatPolicy]) <= max,
    ) &&
    policy.conversation_messages_per_minute <=
      policy.account_messages_per_minute
  const manage = !!current?.canManage
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['chat', account, 'settings'] }),
      client.invalidateQueries({ queryKey: ['modules', account, 'addons'] }),
      client.invalidateQueries({ queryKey: sessionKey }),
    ])
  const activation = useAddonActivation({
    identity,
    descriptors: current ? [current.descriptor] : [],
    capabilities: session.capabilities,
    authorityReady: !!current && !query.isFetching && !dirty,
    surface: 'settings',
    refresh,
  })
  const reviewReady =
    review?.identity === identity &&
    review.version === version &&
    manage &&
    !conflict
      ? review
      : null
  const guard = () =>
    authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) === identity
  const update = (change: Partial<ChatPolicy>) => {
    if (policy && version !== null && manage && !conflict)
      setDraft({ identity, version, policy: { ...policy, ...change } })
  }
  const fieldLabel = (name: keyof ChatPolicy) =>
    ({
      message_max_characters: t(
        'Maximum message characters',
        'Batas karakter pesan',
      ),
      account_messages_per_minute: t(
        'Messages per minute per account',
        'Pesan per menit per akun',
      ),
      conversation_messages_per_minute: t(
        'Messages per minute per conversation',
        'Pesan per menit per percakapan',
      ),
      edit_window_minutes: t('Edit window (minutes)', 'Waktu edit (menit)'),
      retention_days: t(
        'New message retention (days)',
        'Retensi pesan baru (hari)',
      ),
      author_delete_enabled: t(
        'Allow authors to delete own messages',
        'Izinkan penghapusan pesan sendiri',
      ),
      markdown_enabled: t('Markdown formatting', 'Format Markdown'),
      links_enabled: t('Clickable safe links', 'Tautan aman yang dapat diklik'),
    })[name]
  if (!enabled) return <SettingsError code={403} />
  if (query.isError) return <SettingsError code={403} />
  if (!current || !policy || version === null)
    return (
      <div className="space-y-4">
        <PageHeaderLoading />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  const busy = action.busy || activation.busy || !!reviewReady
  return (
    <>
      <PageActionLayout
        enabled={manage}
        dirty={dirty}
        valid={valid}
        busy={busy}
        conflict={conflict}
        left={
          <PageActionStatus
            title={t('Chat policy', 'Kebijakan Chat')}
            state={pageActionState({ dirty, valid, busy, conflict })}
            detail={
              conflict
                ? t('Policy changed', 'Kebijakan berubah')
                : !valid
                  ? t('Invalid values', 'Nilai tidak valid')
                  : busy
                    ? t('Saving', 'Menyimpan')
                    : t('Unsaved changes', 'Perubahan belum disimpan')
            }
          />
        }
        right={
          <>
            <Button
              variant="outline"
              disabled={!active || busy}
              onClick={() => setDraft(null)}
            >
              {t('Discard', 'Buang')}
            </Button>
            <Button
              disabled={
                !dirty ||
                !valid ||
                busy ||
                conflict ||
                query.isFetching ||
                !manage
              }
              onClick={() =>
                void action.run(async () => {
                  if (!guard()) return
                  const token = await reviewChatSettings(version, policy)
                  if (guard()) setReview({ identity, version, policy, token })
                })
              }
            >
              {t('Review changes', 'Tinjau perubahan')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <PageHeader
            title={t('Chat settings', 'Pengaturan Chat')}
            description={t(
              'Configure private direct conversations and retention.',
              'Atur percakapan langsung privat dan retensi.',
            )}
          />
          <Card>
            <CardHeader>
              <CardTitle>{t('Availability', 'Ketersediaan')}</CardTitle>
              <CardDescription>
                {t(
                  'Activation does not assign roles.',
                  'Aktivasi tidak menetapkan peran.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ModuleAddonControl
                label="Chat"
                descriptor={current.descriptor}
                capabilities={session.capabilities}
                registeredSettingsRoutes={['settings-modules-chat']}
                authorityReady={!query.isFetching && !dirty}
                busy={busy}
                variant="detail"
                surface="settings"
                onReview={activation.start}
                t={t}
              />
            </CardContent>
          </Card>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader variant="section">
                <CardTitle>
                  {t('Limits and retention', 'Batas dan retensi')}
                </CardTitle>
                <CardDescription>
                  {t(
                    'Retention applies prospectively to new messages. Existing expiry dates are not extended.',
                    'Retensi berlaku untuk pesan baru. Kedaluwarsa pesan lama tidak diperpanjang.',
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {(Object.keys(chatLimits) as (keyof typeof chatLimits)[]).map(
                  (key) => (
                    <div key={key} className="space-y-2">
                      <Label htmlFor={key}>{fieldLabel(key)}</Label>
                      <Input
                        id={key}
                        type="number"
                        min={chatLimits[key][0]}
                        max={chatLimits[key][1]}
                        value={Number.isNaN(policy[key]) ? '' : policy[key]}
                        disabled={!manage || busy || conflict}
                        onChange={(e) =>
                          update({ [key]: e.target.valueAsNumber })
                        }
                      />
                    </div>
                  ),
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader variant="section">
                <CardTitle>{t('Message features', 'Fitur pesan')}</CardTitle>
                <CardDescription>
                  {t(
                    'Text and emoji only. Unavailable features are not shown.',
                    'Teks dan emoji saja. Fitur yang belum tersedia tidak ditampilkan.',
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {chatFlags.map((key) => (
                  <div
                    key={key}
                    className="flex min-h-11 items-center justify-between gap-3"
                  >
                    <Label htmlFor={key}>{fieldLabel(key)}</Label>
                    <Switch
                      id={key}
                      checked={policy[key]}
                      disabled={!manage || busy || conflict}
                      onCheckedChange={(next) => update({ [key]: next })}
                    />
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Changes seal prior admission windows. Users must explicitly rejoin, and old history is not restored.',
                    'Perubahan menutup jendela akses sebelumnya. Pengguna harus bergabung kembali secara eksplisit; riwayat lama tidak dipulihkan.',
                  )}
                </p>
              </CardContent>
            </Card>
          </div>
          {conflict && (
            <p role="alert" className="text-sm text-destructive">
              {t(
                'Policy changed. Discard and review the current settings.',
                'Kebijakan berubah. Buang dan tinjau pengaturan terbaru.',
              )}
            </p>
          )}
        </div>
      </PageActionLayout>
      <AddonActivationProofDialog
        accountId={account}
        label="Chat"
        activation={activation}
      />
      {reviewReady && (
        <AccessProofDialog
          accountId={account}
          title={t('Review Chat policy', 'Tinjau kebijakan Chat')}
          description={t(
            'Verify your identity. Existing admissions must rejoin prospectively; old history stays unavailable.',
            'Verifikasi identitas. Akses lama harus bergabung kembali secara prospektif; riwayat lama tidak tersedia.',
          )}
          summary={
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              {(Object.keys(policy) as (keyof ChatPolicy)[])
                .filter(
                  (key) => current.policy[key] !== reviewReady.policy[key],
                )
                .map((key) => (
                  <div key={key} className="space-y-1">
                    <p className="font-medium">{fieldLabel(key)}</p>
                    <p className="text-muted-foreground">
                      {String(current.policy[key])} →{' '}
                      {String(reviewReady.policy[key])}
                    </p>
                  </div>
                ))}
            </div>
          }
          actionLabel={t('Save changes', 'Simpan perubahan')}
          authorityReady={!!reviewReady && !query.isFetching}
          onClose={() => setReview(null)}
          onCommit={async () => {
            if (!guard()) throw new Error('Chat access changed')
            await commitChatSettings(
              reviewReady.version,
              reviewReady.policy,
              reviewReady.token,
            )
            if (guard()) {
              setReview(null)
              setDraft(null)
              await refresh()
            }
          }}
          onError={() => undefined}
        />
      )}
      <AuthOperationFeedback error={action.error} operationId="chat.settings" />
    </>
  )
}
