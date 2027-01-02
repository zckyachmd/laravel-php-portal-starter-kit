import { Link } from '@tanstack/react-router'
import { Info, ShieldCheck } from 'lucide-react'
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
import { PageHeader, PageHeaderLoading } from '@/components/shared/page-header'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import {
  pageActionDetail,
  pageActionLabels,
  pageActionState,
} from '@/components/shared/page-action-dock-state'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Card,
  CardSectionHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from '@/components/ui/card'
import { AddonSettingsLoadingAnatomy } from '@/components/shared/addon-settings-loading-anatomy'
import {
  AddonNumberField,
  AddonSettingsRow,
  AddonSettingsStatus,
} from '@/features/modules/components/addon-settings-fields'
import { SettingsError } from '@/features/settings/components/settings-error'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { addonSettingsAvailable } from '@/features/modules/addon-registry-contract'
import { AddonSettingsUnavailable } from '@/features/modules/components/addon-settings-unavailable'
import {
  chatLimits,
  chatSpaceLimits,
  chatPoliciesMatch,
  chatSpacesPoliciesMatch,
  getChatSettings,
  reviewChatSettings,
  commitChatSettings,
  type ChatPolicy,
  type ChatSpacesPolicy,
} from '../api/chat-settings-client'

export function ChatSettingsPage() {
  const session = useSessionIdentity(),
    { t } = useAuthLanguage(),
    client = useQueryClient(),
    action = useAuthAction()
  const identity = authBoundaryIdentity(session),
    account = session.user?.id ?? '',
    canView =
      session.state === 'authenticated' &&
      session.capabilities.includes('settings.chat.view'),
    enabled = canView && session.chat_access?.settings === true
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
    spacesPolicy: ChatSpacesPolicy | null
  } | null>(null)
  const [review, setReview] = useState<{
    identity: string
    version: number
    policy: ChatPolicy
    spacesPolicy: ChatSpacesPolicy | null
    token: string
  } | null>(null)
  const active = draft?.identity === identity ? draft : null
  const version = current?.descriptor.policy_version ?? null
  const policy = active?.policy ?? current?.policy
  const spacesPolicy = current?.spacesPolicy
    ? (active?.spacesPolicy ?? current.spacesPolicy)
    : null
  const conflict =
    !!active &&
    (active.version !== version ||
      (active.spacesPolicy === null) !== (current?.spacesPolicy === null))
  const dirty =
    !!active &&
    !!current &&
    (!chatPoliciesMatch(active.policy, current.policy) ||
      !chatSpacesPoliciesMatch(active.spacesPolicy, current.spacesPolicy))
  const valid =
    !!policy &&
    Object.entries(chatLimits).every(
      ([key, [min, max]]) =>
        Number.isInteger(policy[key as keyof ChatPolicy]) &&
        Number(policy[key as keyof ChatPolicy]) >= min &&
        Number(policy[key as keyof ChatPolicy]) <= max,
    ) &&
    policy.conversation_messages_per_minute <=
      policy.account_messages_per_minute &&
    (spacesPolicy === null ||
      Object.entries(chatSpaceLimits).every(([key, [min, max]]) => {
        const value = spacesPolicy[key as keyof typeof chatSpaceLimits]
        return Number.isInteger(value) && value >= min && value <= max
      }))
  const canConfigure =
    !!current &&
    addonSettingsAvailable({
      enabled: current.descriptor.state === 'enabled',
      deploymentAvailable: current.descriptor.deployment_available,
      canView: current.descriptor.can_view_settings,
    })
  const manage = !!current?.canManage && canConfigure
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['chat', account, 'settings'] }),
      client.invalidateQueries({ queryKey: ['modules', account, 'addons'] }),
      client.invalidateQueries({
        queryKey: ['account', account, 'notification-preferences'],
      }),
      client.invalidateQueries({ queryKey: sessionKey }),
    ])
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
      setDraft({
        identity,
        version,
        policy: { ...policy, ...change },
        spacesPolicy,
      })
  }
  const updateSpaces = (change: Partial<ChatSpacesPolicy>) => {
    if (policy && spacesPolicy && version !== null && manage && !conflict)
      setDraft({
        identity,
        version,
        policy,
        spacesPolicy: { ...spacesPolicy, ...change },
      })
  }
  const fieldLabel = (name: keyof ChatPolicy | keyof ChatSpacesPolicy) =>
    ({
      message_max_characters: t('Message length', 'Panjang pesan'),
      account_messages_per_minute: t(
        'Account rate limit',
        'Batas kirim per akun',
      ),
      conversation_messages_per_minute: t(
        'Conversation rate limit',
        'Batas kirim per percakapan',
      ),
      edit_window_minutes: t('Editing window', 'Waktu edit'),
      retention_days: t('Message retention', 'Retensi pesan'),
      author_delete_enabled: t('Delete own messages', 'Hapus pesan sendiri'),
      markdown_enabled: t('Markdown formatting', 'Format Markdown'),
      links_enabled: t('Clickable links', 'Tautan yang dapat diklik'),
      push_allowed: t(
        'Allow browser notifications',
        'Izinkan notifikasi browser',
      ),
      channel_max_participants: t(
        'Participants per channel or group',
        'Peserta per channel atau grup',
      ),
      team_max_channels: t(
        'Custom channels per team',
        'Channel tambahan per tim',
      ),
      max_private_groups: t(
        'Private groups per creator',
        'Grup privat per pembuat',
      ),
      invitation_expiry_days: t('Invitation expiry', 'Masa berlaku undangan'),
      team_channels_enabled: t('Enable team channels', 'Aktifkan channel tim'),
      private_groups_enabled: t(
        'Enable private groups',
        'Aktifkan grup privat',
      ),
      space_message_notifications: t(
        'Notify for channel and group messages',
        'Notifikasi pesan channel dan grup',
      ),
    })[name]
  if (!canView) return <SettingsError code={403} />
  if (!enabled || query.isError || (current && !canConfigure))
    return <AddonSettingsUnavailable title={t('Chat', 'Chat')} />
  if (!current || !policy || version === null)
    return (
      <div className="space-y-4">
        <PageHeaderLoading actions />
        <AddonSettingsLoadingAnatomy
          variant="chat"
          label={t('Loading Chat settings', 'Memuat pengaturan Chat')}
        />
      </div>
    )
  const busy = action.busy || !!reviewReady
  const disabled = !manage || busy || conflict
  const state = pageActionState({ dirty, valid, busy, conflict })
  const numberField = (
    key: keyof typeof chatLimits,
    description: string,
    unit: string,
  ) => {
    const [min, max] = chatLimits[key]
    const value = policy[key]
    const outOfRange = !Number.isInteger(value) || value < min || value > max
    const invalidRate =
      key === 'conversation_messages_per_minute' &&
      value > policy.account_messages_per_minute
    const invalid = outOfRange || invalidRate
    return (
      <AddonNumberField
        id={key}
        label={fieldLabel(key)}
        min={min}
        max={max}
        unit={unit}
        hint={description}
        value={Number.isNaN(value) ? '' : value}
        disabled={disabled}
        error={
          invalid
            ? invalidRate
              ? t(
                  'Cannot exceed the account rate.',
                  'Tidak boleh melebihi batas akun.',
                )
              : t(
                  `Enter a whole number from ${min} to ${max}.`,
                  `Masukkan bilangan bulat dari ${min} hingga ${max}.`,
                )
            : undefined
        }
        onChange={(next) => update({ [key]: next })}
      />
    )
  }
  const switchField = (
    key:
      | 'author_delete_enabled'
      | 'markdown_enabled'
      | 'links_enabled'
      | 'push_allowed',
    description: string,
  ) => (
    <AddonSettingsRow
      id={key}
      label={fieldLabel(key)}
      description={description}
      control={
        <Switch
          id={key}
          checked={policy[key]}
          disabled={disabled}
          aria-describedby={`${key}-description`}
          onCheckedChange={(next) => update({ [key]: next })}
          className="after:-inset-y-3.5"
        />
      }
    />
  )
  const spaceNumberField = (
    key: keyof typeof chatSpaceLimits,
    description: string,
    unit: string,
  ) => {
    if (!spacesPolicy) return null
    const [min, max] = chatSpaceLimits[key]
    const value = spacesPolicy[key]
    return (
      <AddonNumberField
        id={key}
        label={fieldLabel(key)}
        min={min}
        max={max}
        unit={unit}
        hint={description}
        value={Number.isNaN(value) ? '' : value}
        disabled={disabled}
        error={
          !Number.isInteger(value) || value < min || value > max
            ? t(
                `Enter a whole number from ${min} to ${max}.`,
                `Masukkan bilangan bulat dari ${min} hingga ${max}.`,
              )
            : undefined
        }
        onChange={(next) => updateSpaces({ [key]: next })}
      />
    )
  }
  const spaceSwitchField = (
    key:
      | 'team_channels_enabled'
      | 'private_groups_enabled'
      | 'space_message_notifications',
    description: string,
  ) => {
    if (!spacesPolicy) return null
    return (
      <AddonSettingsRow
        id={key}
        label={fieldLabel(key)}
        description={description}
        control={
          <Switch
            id={key}
            checked={spacesPolicy[key]}
            disabled={disabled}
            aria-describedby={`${key}-description`}
            onCheckedChange={(next) => updateSpaces({ [key]: next })}
            className="after:-inset-y-3.5"
          />
        }
      />
    )
  }
  const reviewChanges: {
    key: keyof ChatPolicy | keyof ChatSpacesPolicy
    before: number | boolean
    after: number | boolean
  }[] = reviewReady
    ? (Object.keys(current.policy) as (keyof ChatPolicy)[])
        .filter((key) => current.policy[key] !== reviewReady.policy[key])
        .map((key) => ({
          key,
          before: current.policy[key],
          after: reviewReady.policy[key],
        }))
    : []
  if (reviewReady?.spacesPolicy && current.spacesPolicy) {
    const before = current.spacesPolicy,
      after = reviewReady.spacesPolicy
    reviewChanges.push(
      ...(Object.keys(before) as (keyof ChatSpacesPolicy)[])
        .filter((key) => before[key] !== after[key])
        .map((key) => ({ key, before: before[key], after: after[key] })),
    )
  }
  const policyImpact = t(
    'Saving Chat policy changes ends previous access windows. Users must rejoin conversations; older history will not be restored.',
    'Menyimpan perubahan kebijakan Chat mengakhiri akses sebelumnya. Pengguna harus bergabung kembali; riwayat lama tidak dipulihkan.',
  )
  const policyImpactLabel = t('Policy impact', 'Dampak kebijakan')
  const displayValue = (value: number | boolean) =>
    typeof value === 'boolean'
      ? value
        ? t('On', 'Aktif')
        : t('Off', 'Nonaktif')
      : String(value)
  return (
    <>
      <PageActionLayout
        enabled={manage}
        dirty={dirty}
        valid={valid}
        busy={busy}
        conflict={conflict}
        labels={pageActionLabels(t)}
        left={
          <PageActionStatus
            title={t('Chat policy', 'Kebijakan Chat')}
            state={state}
            detail={pageActionDetail(t, state)}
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
                  const token = await reviewChatSettings(
                    version,
                    policy,
                    spacesPolicy,
                  )
                  if (guard())
                    setReview({
                      identity,
                      version,
                      policy,
                      spacesPolicy,
                      token,
                    })
                })
              }
            >
              {t('Review & save', 'Tinjau & simpan')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <PageHeader
            title={t('Chat', 'Chat')}
            description={
              spacesPolicy
                ? t(
                    'Manage messaging limits, team channels, private groups and notifications.',
                    'Kelola batas pesan, channel tim, grup privat, dan notifikasi.',
                  )
                : t(
                    'Manage direct messaging limits, retention, formatting and notifications.',
                    'Kelola batas pesan langsung, retensi, format, dan notifikasi.',
                  )
            }
            actions={<AddonSettingsStatus />}
          />
          <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
            <div className="min-w-0 space-y-4">
              <Card className="gap-0 py-0">
                <CardSectionHeader>
                  <CardTitle>
                    {t(
                      'Message limits & rate control',
                      'Batas pesan & frekuensi',
                    )}
                  </CardTitle>
                  <CardDescription>
                    {t(
                      'Limits for messages and editing windows.',
                      'Batas pengiriman pesan dan waktu edit.',
                    )}
                  </CardDescription>
                </CardSectionHeader>
                <CardContent className="grid gap-4 p-3 sm:grid-cols-2 sm:p-4">
                  {numberField(
                    'message_max_characters',
                    t(
                      'Range 256–8,000 characters.',
                      'Rentang 256–8.000 karakter.',
                    ),
                    t('chars', 'karakter'),
                  )}
                  {numberField(
                    'edit_window_minutes',
                    t(
                      '0 disables editing; range 0–60 minutes.',
                      '0 menonaktifkan edit; rentang 0–60 menit.',
                    ),
                    t('min', 'menit'),
                  )}
                  {numberField(
                    'account_messages_per_minute',
                    t(
                      'Range 5–60 messages per minute.',
                      'Rentang 5–60 pesan per menit.',
                    ),
                    t('/ min', '/ menit'),
                  )}
                  {numberField(
                    'conversation_messages_per_minute',
                    t(
                      'Range 3–30 and within the account limit.',
                      'Rentang 3–30 dan dalam batas akun.',
                    ),
                    t('/ min', '/ menit'),
                  )}
                </CardContent>
              </Card>
              <Card className="gap-0 py-0">
                <CardSectionHeader className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <CardTitle>
                      {t('Retention & deletion', 'Retensi & penghapusan')}
                    </CardTitle>
                    <CardDescription>
                      {t(
                        'Message lifecycle and author deletion behavior.',
                        'Siklus hidup pesan dan penghapusan oleh pengirim.',
                      )}
                    </CardDescription>
                  </div>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={policyImpactLabel}
                        className="min-h-11 min-w-11 shrink-0 gap-1.5 text-muted-foreground"
                      >
                        <Info
                          aria-hidden
                          className="size-4 text-[var(--portal-status-warning)]"
                        />
                        <span className="hidden sm:inline">
                          {policyImpactLabel}
                        </span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      aria-label={policyImpactLabel}
                      className="w-[min(300px,calc(100vw-2rem))] gap-1.5 p-3"
                    >
                      <p className="font-medium">{policyImpactLabel}</p>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {policyImpact}
                      </p>
                    </PopoverContent>
                  </Popover>
                </CardSectionHeader>
                <CardContent className="space-y-3 p-3 sm:p-4">
                  {numberField(
                    'retention_days',
                    t(
                      'Range 7–365 days. Applies to new messages; existing expiry dates stay unchanged.',
                      'Rentang 7–365 hari. Berlaku untuk pesan baru; kedaluwarsa lama tidak berubah.',
                    ),
                    t('days', 'hari'),
                  )}
                  <div className="border-t">
                    {switchField(
                      'author_delete_enabled',
                      t(
                        'Deleted messages are replaced by a deleted-message indicator.',
                        'Pesan yang dihapus diganti dengan penanda pesan terhapus.',
                      ),
                    )}
                  </div>
                </CardContent>
              </Card>
              {spacesPolicy && (
                <Card className="gap-0 py-0">
                  <CardSectionHeader>
                    <CardTitle>{t('Team channels', 'Channel tim')}</CardTitle>
                    <CardDescription>
                      {t(
                        'Shared conversations within an active team. General is managed by the system.',
                        'Percakapan bersama dalam tim aktif. General dikelola oleh sistem.',
                      )}
                    </CardDescription>
                  </CardSectionHeader>
                  <CardContent className="px-3 py-0 sm:px-4">
                    {spaceSwitchField(
                      'team_channels_enabled',
                      t(
                        'Eligible members can access General and channels they are authorized to join. No cross-team joining.',
                        'Anggota berizin dapat mengakses General dan channel yang boleh diikuti. Tidak ada keanggotaan lintas tim.',
                      ),
                    )}
                    <div className="grid gap-4 border-t py-4 sm:grid-cols-2">
                      {spaceNumberField(
                        'channel_max_participants',
                        t(
                          'Range 2–200. Applies to channels and private groups; lowering the limit does not remove existing members.',
                          'Rentang 2–200. Berlaku untuk channel dan grup privat; menurunkan batas tidak menghapus anggota lama.',
                        ),
                        t('people', 'orang'),
                      )}
                      {spaceNumberField(
                        'team_max_channels',
                        t(
                          'Range 1–100 active custom channels per team. General is not counted.',
                          'Rentang 1–100 channel tambahan aktif per tim. General tidak dihitung.',
                        ),
                        t('channels', 'channel'),
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
            <div className="min-w-0 space-y-4">
              <Card className="gap-0 py-0">
                <CardSectionHeader>
                  <CardTitle>
                    {t('Formatting & delivery', 'Format & pengiriman')}
                  </CardTitle>
                  <CardDescription>
                    {t(
                      'Text formatting and notification delivery.',
                      'Format teks dan pengiriman notifikasi.',
                    )}
                  </CardDescription>
                </CardSectionHeader>
                <CardContent className="divide-y px-3 py-0 sm:px-4">
                  {switchField(
                    'markdown_enabled',
                    t(
                      'Support safe text formatting, such as bold, italic and code.',
                      'Dukung format teks aman seperti tebal, miring dan kode.',
                    ),
                  )}
                  {switchField(
                    'links_enabled',
                    t(
                      'Display supported safe links as clickable text.',
                      'Tampilkan tautan aman yang didukung sebagai teks yang dapat diklik.',
                    ),
                  )}
                  {switchField(
                    'push_allowed',
                    t(
                      'Browser notifications require available delivery and user and device opt-in. Message content is never included.',
                      'Notifikasi browser memerlukan pengiriman yang tersedia serta pilihan pengguna dan perangkat. Isi pesan tidak disertakan.',
                    ),
                  )}
                  {spaceSwitchField(
                    'space_message_notifications',
                    t(
                      'Send alerts for new messages to eligible channel and group participants. Off leaves direct-message alerts unchanged. Browser delivery requires the account preference and an enabled device.',
                      'Kirim notifikasi pesan baru kepada peserta channel dan grup yang berhak. Nonaktif tidak mengubah notifikasi pesan langsung. Pengiriman browser memerlukan preferensi akun dan perangkat aktif.',
                    ),
                  )}
                </CardContent>
              </Card>
              <aside className="flex min-w-0 items-start gap-2 px-1 text-xs leading-relaxed text-muted-foreground">
                <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
                <p className="min-w-0 break-words">
                  <span className="font-medium text-foreground">
                    {t('Security & privacy: ', 'Keamanan & privasi: ')}
                  </span>
                  {t(
                    'Chat is text-only, without media or raw HTML. Access is authorized by the server and messages are encrypted at rest, not end-to-end encrypted.',
                    'Chat hanya teks, tanpa media atau HTML mentah. Akses diotorisasi server dan pesan dienkripsi saat tersimpan, bukan enkripsi end-to-end.',
                  )}{' '}
                  <Link
                    to="/guide"
                    search={{ topic: 'chat' }}
                    className="font-medium text-primary underline underline-offset-2"
                  >
                    {t('Read the Guide', 'Baca Panduan')}
                  </Link>
                </p>
              </aside>
              {spacesPolicy && (
                <Card className="gap-0 py-0">
                  <CardSectionHeader>
                    <CardTitle>{t('Private groups', 'Grup privat')}</CardTitle>
                    <CardDescription>
                      {t(
                        'Invite-only conversations within the same active team.',
                        'Percakapan dengan undangan dalam tim aktif yang sama.',
                      )}
                    </CardDescription>
                  </CardSectionHeader>
                  <CardContent className="px-3 py-0 sm:px-4">
                    {spaceSwitchField(
                      'private_groups_enabled',
                      t(
                        'Authorized members can create groups. Invitees join only after accepting an invitation.',
                        'Anggota berizin dapat membuat grup. Penerima undangan bergabung hanya setelah menerimanya.',
                      ),
                    )}
                    <div className="grid gap-4 border-t py-4 sm:grid-cols-2">
                      {spaceNumberField(
                        'max_private_groups',
                        t(
                          'Range 1–50 active groups per creator within each team.',
                          'Rentang 1–50 grup aktif per pembuat dalam setiap tim.',
                        ),
                        t('groups', 'grup'),
                      )}
                      {spaceNumberField(
                        'invitation_expiry_days',
                        t(
                          'Range 1–30 days. Applies to new invitations.',
                          'Rentang 1–30 hari. Berlaku untuk undangan baru.',
                        ),
                        t('days', 'hari'),
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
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
      {reviewReady && (
        <AccessProofDialog
          accountId={account}
          title={t('Review Chat policy', 'Tinjau kebijakan Chat')}
          description={`${t('Verify your identity.', 'Verifikasi identitas.')} ${policyImpact}`}
          summary={
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              {reviewChanges.map(({ key, before, after }) => (
                <div key={key} className="space-y-1">
                  <p className="font-medium">{fieldLabel(key)}</p>
                  <p className="text-muted-foreground">
                    {displayValue(before)} → {displayValue(after)}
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
              reviewReady.spacesPolicy,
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
