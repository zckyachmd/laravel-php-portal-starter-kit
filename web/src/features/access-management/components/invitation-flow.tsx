import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { useAuthLanguage } from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import { getTeam, getTeams } from '@/features/teams/api/teams-client'
import {
  exactRecipientEmail,
  getInvitationRecipients,
  getInvitations,
  getNewAccountInvitationRoles,
  invitationCacheNamespace,
  type InvitationTransport,
  getInvitationRoles,
  issueInvitation,
  rotateInvitation,
  revokeInvitation,
  type InvitationLifetime,
  type InvitationMethod,
  type InvitationReceipt,
  type InvitationRecipient,
  type InvitationRecord,
  type InvitationRole,
} from '../api/invitations-client'
import { AccessSelect } from './access-presentation'
import { AccessActionDialog } from './access-action-dialog'
import { AccessProofDialog } from './access-proof-dialog'
import { AccessTargetSummary, InvitationTarget } from './offer-summary'

export type InvitationScope = {
  teamId: string | null
  teamName?: string
  transport?: InvitationTransport
}
type CommonProps = InvitationScope & {
  accountId: string
  authorityReady?: boolean
  onClose: () => void
  onReceipt: (receipt: InvitationReceipt) => void
  onAmbiguous: () => void
}
function LifetimeSelect({
  value,
  onChange,
}: {
  value: InvitationLifetime
  onChange: (value: InvitationLifetime) => void
}) {
  const { t } = useAuthLanguage()
  return (
    <AccessSelect
      id="invitation-expiry"
      label={t('Expires after', 'Berlaku selama')}
      value={String(value)}
      choices={[
        { id: '24', label: t('1 day', '1 hari') },
        { id: '72', label: t('3 days', '3 hari') },
        { id: '168', label: t('7 days', '7 hari') },
      ]}
      onChange={(v) => {
        if (v === '24' || v === '72' || v === '168')
          onChange(Number(v) as InvitationLifetime)
      }}
    />
  )
}
function ScopeSummary({ teamId, teamName }: InvitationScope) {
  const { t } = useAuthLanguage()
  return (
    <div className="rounded-lg border bg-muted/25 p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        {teamId ? t('Team', 'Tim') : t('Scope', 'Cakupan')}
      </p>
      <p className="break-words font-medium">
        {teamId ? teamName : t('Application access', 'Akses aplikasi')}
      </p>
    </div>
  )
}
export function InviteFlow({
  accountId,
  authorityReady = true,
  teamId,
  teamName,
  transport = 'console',
  onClose,
  onReceipt,
  onAmbiguous,
  emailAvailable,
  allowTeamScope = false,
  allowNewAccount = false,
}: CommonProps & {
  emailAvailable: boolean
  allowTeamScope?: boolean
  allowNewAccount?: boolean
}) {
  const { t } = useAuthLanguage()
  const chooserAvailable =
    transport === 'console' && teamId === null && allowTeamScope
  const [scopeChoice, setScopeChoice] = useState<'app' | 'team'>('app')
  const [recipientKind, setRecipientKind] = useState<
    'registered' | 'new_account'
  >('registered')
  const [teamSearch, setTeamSearch] = useState('')
  const [selectedTeam, setSelectedTeam] = useState<{
    id: string
    name: string
  }>()
  const selectedTeamId = selectedTeam?.id ?? ''
  const [search, setSearch] = useState('')
  const [selectedRecipient, setSelectedRecipient] =
    useState<InvitationRecipient>()
  const [roleSearch, setRoleSearch] = useState('')
  const [roleId, setRoleId] = useState('')
  const [method, setMethod] = useState<InvitationMethod>(
    emailAvailable ? 'email_link' : 'manual_code',
  )
  const [lifetime, setLifetime] = useState<InvitationLifetime>(72)
  const [proof, setProof] = useState<{
    recipient: InvitationRecipient | { id: null; name: null; email: string }
    recipientKind: 'registered' | 'new_account'
    role: InvitationRole
    method: InvitationMethod
    lifetime: InvitationLifetime
    teamId: string | null
    teamName?: string
  } | null>(null)
  const [error, setError] = useState<unknown>(null)
  const wantsTeam =
    transport === 'console' && teamId === null && scopeChoice === 'team'
  const teams = useFilteredQuery({
    filterScope: [accountId, 'invitation-team-picker'],
    queryKey: ['access-invitations', accountId, 'scope-teams', teamSearch],
    queryFn: ({ signal }) =>
      getTeams(
        {
          search: teamSearch,
          status: 'active',
          sort: 'name',
          direction: 'asc',
          page: 1,
        },
        signal,
      ),
    enabled: wantsTeam && chooserAvailable,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  })
  const selectedTeamQuery = useQuery({
    queryKey: ['access-invitations', accountId, 'scope-team', selectedTeamId],
    queryFn: ({ signal }) => getTeam(selectedTeamId, signal),
    enabled: wantsTeam && chooserAvailable && !!selectedTeamId,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  })
  const scopeReady =
    !wantsTeam ||
    !!(
      chooserAvailable &&
      !!selectedTeam &&
      selectedTeamQuery.isSuccess &&
      !selectedTeamQuery.isFetching &&
      selectedTeamQuery.data.id === selectedTeamId &&
      selectedTeamQuery.data.active &&
      selectedTeamQuery.data.capabilities.manage_invitations
    )
  const effectiveTeamId = wantsTeam ? selectedTeamId : teamId
  const effectiveTeamName = wantsTeam ? selectedTeamQuery.data?.name : teamName
  const teamAuthority = useQuery({
    queryKey: [
      invitationCacheNamespace(transport),
      accountId,
      effectiveTeamId,
      'scope-issuance',
    ],
    queryFn: ({ signal }) =>
      getInvitations(effectiveTeamId, {}, signal, transport),
    enabled: wantsTeam && scopeReady,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  })
  const selectedScopeReady =
    scopeReady &&
    (!wantsTeam ||
      (teamAuthority.isSuccess &&
        !teamAuthority.isFetching &&
        teamAuthority.data.can_issue))
  const newAllowed =
    transport === 'console' &&
    (wantsTeam
      ? scopeReady &&
        teamAuthority.isSuccess &&
        !teamAuthority.isFetching &&
        teamAuthority.data.can_issue_new_account
      : allowNewAccount)
  const newRecipient = recipientKind === 'new_account'
  const exactEmail = search.trim()
  const emailReady =
    exactEmail.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(exactEmail)
  const recipientEmail = exactRecipientEmail(search)
  const lookup = recipientEmail
  const lookupReady = !!recipientEmail
  const recipients = useFilteredQuery({
    filterScope: [
      accountId,
      effectiveTeamId,
      transport,
      'invitation-recipient',
    ],
    filterDelay: 350,
    queryKey: [
      invitationCacheNamespace(transport),
      accountId,
      effectiveTeamId,
      'recipients',
      lookup,
    ],
    queryFn: ({ signal }) =>
      getInvitationRecipients(effectiveTeamId, lookup, signal, transport),
    enabled:
      authorityReady && selectedScopeReady && !newRecipient && lookupReady,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  })
  const eligibleRecipients =
    lookupReady && recipients.isSuccess && !recipients.isFetching
      ? recipients.data.filter(
          (item) =>
            item.id !== accountId && exactRecipientEmail(item.email) === lookup,
        )
      : []
  const recipientId = selectedRecipient?.id ?? ''
  const recipient = newRecipient
    ? newAllowed && emailReady
      ? { id: null, name: null, email: exactEmail }
      : undefined
    : selectedRecipient
  const roles = useFilteredQuery({
    filterScope: [
      accountId,
      effectiveTeamId,
      transport,
      newRecipient ? 'new-account' : recipientId,
      'invitation-roles',
    ],
    queryKey: [
      invitationCacheNamespace(transport),
      accountId,
      effectiveTeamId,
      'roles',
      recipientKind,
      newRecipient ? exactEmail : recipientId,
      roleSearch,
    ],
    queryFn: ({ signal }) =>
      newRecipient
        ? getNewAccountInvitationRoles(
            effectiveTeamId,
            exactEmail,
            roleSearch,
            signal,
            transport,
          )
        : getInvitationRoles(
            effectiveTeamId,
            recipientId,
            roleSearch,
            signal,
            transport,
          ),
    enabled:
      authorityReady &&
      selectedScopeReady &&
      !!recipient &&
      (newRecipient ? newAllowed && emailReady : !!selectedRecipient),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  })
  const role = roles.data?.find((item) => item.id === roleId)
  const valid = !!(
    authorityReady &&
    selectedScopeReady &&
    recipient &&
    (newRecipient
      ? newAllowed && emailReady
      : !!selectedRecipient && recipient.id !== accountId) &&
    role &&
    role.definition_version > 0 &&
    roles.isSuccess &&
    !roles.isFetching &&
    (method === 'manual_code' || emailAvailable)
  )
  const title = t('Invite user', 'Undang pengguna')
  function resetRecipient() {
    setRecipientKind('registered')
    setSearch('')
    setSelectedRecipient(undefined)
    setRoleId('')
    setRoleSearch('')
    setError(null)
  }
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        authorityReady={
          authorityReady &&
          selectedScopeReady &&
          (proof.recipientKind === 'registered' || newAllowed)
        }
        title={title}
        description={t(
          'Confirm the exact recipient, role, and delivery method. No membership is granted until the recipient accepts.',
          'Konfirmasi penerima, peran, dan metode pengiriman yang tepat. Keanggotaan baru diberikan setelah penerima menerima undangan.',
        )}
        summary={
          <AccessTargetSummary
            target={{
              label: t('Recipient', 'Penerima'),
              name: proof.recipient.name ?? t('New account', 'Akun baru'),
              account: { secondary: proof.recipient.email },
            }}
            facts={[
              {
                label: proof.teamId ? t('Team', 'Tim') : t('Scope', 'Cakupan'),
                value: proof.teamId
                  ? (proof.teamName ?? proof.teamId)
                  : t('Application access', 'Akses aplikasi'),
              },
              {
                label: t('Offered role', 'Peran yang ditawarkan'),
                value: proof.role.name,
              },
              {
                label: t('Delivery method', 'Metode pengiriman'),
                value:
                  proof.method === 'manual_code'
                    ? t('Manual code', 'Kode manual')
                    : t('Email link', 'Tautan email'),
              },
              {
                label: t('Expires after', 'Berlaku selama'),
                value: `${proof.lifetime / 24} ${t('day(s)', 'hari')}`,
              },
            ]}
          />
        }
        actionLabel={title}
        onClose={() => setProof(null)}
        onCommit={async () => {
          if (proof.recipientKind === 'registered' && !proof.recipient.id)
            return
          try {
            await Promise.resolve(
              onReceipt(
                await issueInvitation(
                  proof.teamId,
                  {
                    ...(proof.recipientKind === 'new_account'
                      ? {
                          recipient_kind: 'new_account' as const,
                          recipient_email: proof.recipient.email,
                        }
                      : { recipient_id: proof.recipient.id! }),
                    role_id: proof.role.id,
                    role_definition_version: proof.role.definition_version,
                    delivery_method: proof.method,
                    expires_in_hours: proof.lifetime,
                  },
                  transport,
                ),
              ),
            )
          } catch (e) {
            if (!(e instanceof ApiHttpError)) {
              onAmbiguous()
              return
            }
            throw e
          }
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={title}
      description={t(
        'Offer access to one eligible recipient. An invitation does not grant access immediately.',
        'Tawarkan akses kepada penerima yang memenuhi syarat. Undangan tidak langsung memberikan akses.',
      )}
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={
        error ??
        (wantsTeam
          ? (teams.error ?? selectedTeamQuery.error ?? teamAuthority.error)
          : null) ??
        roles.error
      }
      disabled={!valid}
      onClose={onClose}
      onSubmit={() => {
        if (!valid || !recipient || !role) return
        setError(null)
        setProof({
          recipient,
          recipientKind,
          role,
          method,
          lifetime,
          teamId: effectiveTeamId,
          teamName: effectiveTeamName,
        })
      }}
    >
      {chooserAvailable || wantsTeam ? (
        <AccessSelect
          id="invitation-scope"
          label={t('Scope', 'Cakupan')}
          value={scopeChoice}
          choices={[
            { id: 'app', label: t('Application role', 'Peran aplikasi') },
            ...(chooserAvailable
              ? [{ id: 'team', label: t('Team role', 'Peran tim') }]
              : []),
          ]}
          onChange={(value) => {
            if (value !== 'app' && !(value === 'team' && chooserAvailable))
              return
            setScopeChoice(value)
            setSelectedTeam(undefined)
            setTeamSearch('')
            resetRecipient()
          }}
        />
      ) : (
        <ScopeSummary teamId={teamId} teamName={teamName} />
      )}
      {wantsTeam && (
        <div className="space-y-2">
          <SearchableOptionSelect
            label={t('Team', 'Tim')}
            value={selectedTeamId}
            options={
              teams.isSuccess && !teams.isFetching
                ? teams.data.items
                    .filter((item) => item.active)
                    .map((item) => ({ value: item.id, label: item.name }))
                : []
            }
            disabled={!chooserAvailable || !authorityReady}
            responsiveSheet
            remoteSearch={{
              onQueryChange: (query) => setTeamSearch(query.slice(0, 100)),
              pending: teams.isPending || teams.isFetching,
              selectedOption: selectedTeam
                ? { value: selectedTeam.id, label: selectedTeam.name }
                : undefined,
              loadingLabel: t('Finding teams…', 'Mencari tim…'),
            }}
            messages={{
              select: t('Select active team', 'Pilih tim aktif'),
              search: t('Search active teams…', 'Cari tim aktif…'),
              clear: t('Clear', 'Hapus'),
              clearSearch: t('Clear search', 'Hapus pencarian'),
              current: t('Current selection', 'Pilihan saat ini'),
              empty: t(
                'No eligible teams found.',
                'Tidak ada tim yang memenuhi syarat.',
              ),
              count: (count) =>
                t(count + (count === 1 ? ' team' : ' teams'), count + ' tim'),
              close: t('Close', 'Tutup'),
              expand: t('Expand options', 'Perluas opsi'),
              collapse: t('Collapse options', 'Perkecil opsi'),
            }}
            onChange={(id) => {
              if (id === selectedTeamId) return
              const item =
                teams.isSuccess && !teams.isFetching
                  ? teams.data.items.find(
                      (candidate) => candidate.id === id && candidate.active,
                    )
                  : undefined
              if (id && !item) return
              setSelectedTeam(
                item ? { id: item.id, name: item.name } : undefined,
              )
              resetRecipient()
            }}
          />
          {teams.data && teams.data.total > teams.data.per_page && (
            <p className="text-xs text-muted-foreground">
              {t(
                'Narrow your search to find the exact team.',
                'Persempit pencarian untuk menemukan tim yang tepat.',
              )}
            </p>
          )}
          {!selectedScopeReady && (
            <p className="text-sm text-muted-foreground">
              {selectedTeamQuery.isSuccess &&
              (!selectedTeamQuery.data.active ||
                !selectedTeamQuery.data.capabilities.manage_invitations ||
                (teamAuthority.isSuccess && !teamAuthority.data.can_issue))
                ? t(
                    'You cannot invite for this team.',
                    'Anda tidak dapat mengundang untuk tim ini.',
                  )
                : t(
                    'Choose an eligible active team before selecting a recipient.',
                    'Pilih tim aktif yang memenuhi syarat sebelum memilih penerima.',
                  )}
            </p>
          )}
        </div>
      )}
      {selectedScopeReady && (
        <>
          {(newAllowed || newRecipient) && (
            <AccessSelect
              id="invitation-recipient-kind"
              label={t('Recipient type', 'Jenis penerima')}
              value={recipientKind}
              choices={[
                {
                  id: 'registered',
                  label: t('Registered account', 'Akun terdaftar'),
                },
                ...(newAllowed
                  ? [
                      {
                        id: 'new_account',
                        label: t('New account', 'Akun baru'),
                      },
                    ]
                  : []),
              ]}
              onChange={(value) => {
                if (
                  value === 'registered' ||
                  (value === 'new_account' && newAllowed)
                ) {
                  resetRecipient()
                  setRecipientKind(value)
                }
              }}
            />
          )}
          {newRecipient ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="invitation-new-email">
                  {t('Recipient email', 'Email penerima')}
                </Label>
                <Input
                  id="invitation-new-email"
                  type="email"
                  autoComplete="off"
                  maxLength={254}
                  className="min-h-11"
                  value={search}
                  placeholder="name@example.com"
                  disabled={!newAllowed}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setRoleId('')
                    setRoleSearch('')
                    setError(null)
                  }}
                />
              </div>
              <div className="rounded-lg border bg-muted/25 p-3 text-sm">
                <p className="font-medium">
                  {t('New account enrollment', 'Pendaftaran akun baru')}
                </p>
                <p className="text-muted-foreground">
                  {t(
                    'This action requires a distinct provisioning permission. The recipient must verify this email.',
                    'Tindakan ini memerlukan izin penyediaan akun tersendiri. Penerima harus memverifikasi email ini.',
                  )}
                </p>
              </div>
            </>
          ) : (
            <>
              <SearchableOptionSelect
                label={t('Recipient', 'Penerima')}
                value={recipientId}
                options={eligibleRecipients.map((item) => ({
                  value: item.id,
                  label: item.name,
                  description: item.email,
                }))}
                disabled={!authorityReady || !selectedScopeReady}
                responsiveSheet
                remoteSearch={{
                  onQueryChange: setSearch,
                  pending: !!recipientEmail && recipients.isFetching,
                  selectedOption: selectedRecipient
                    ? {
                        value: selectedRecipient.id,
                        label: selectedRecipient.name,
                      }
                    : undefined,
                  loadingLabel: t('Finding account…', 'Mencari akun…'),
                }}
                messages={{
                  select: t(
                    'Select a registered account',
                    'Pilih akun terdaftar',
                  ),
                  search: t('Exact email address', 'Alamat email yang persis'),
                  clear: t('Clear', 'Hapus'),
                  clearSearch: t('Clear search', 'Hapus pencarian'),
                  current: t('Current selection', 'Pilihan saat ini'),
                  empty: recipientEmail
                    ? t(
                        'No eligible account found.',
                        'Tidak ada akun yang memenuhi syarat.',
                      )
                    : t(
                        'Enter the complete email address.',
                        'Masukkan alamat email lengkap.',
                      ),
                  count: (count) => t(count + ' account', count + ' akun'),
                  close: t('Close', 'Tutup'),
                  expand: t('Expand options', 'Perluas opsi'),
                  collapse: t('Collapse options', 'Perkecil opsi'),
                }}
                onChange={(id) => {
                  const item = eligibleRecipients.find(
                    (candidate) => candidate.id === id,
                  )
                  if (id && !item) return
                  setSelectedRecipient(item)
                  setRoleId('')
                  setRoleSearch('')
                  setError(null)
                }}
              />
              {selectedRecipient && (
                <p className="break-all text-xs text-muted-foreground">
                  {selectedRecipient.email}
                </p>
              )}
            </>
          )}
          {recipient && (newRecipient ? newAllowed : !!selectedRecipient) && (
            <>
              <div className="space-y-2">
                <Label htmlFor="invitation-role-search">
                  {t('Find eligible role', 'Cari peran yang memenuhi syarat')}
                </Label>
                <Input
                  id="invitation-role-search"
                  value={roleSearch}
                  maxLength={100}
                  className="min-h-11"
                  placeholder={t('Search roles…', 'Cari peran…')}
                  onChange={(e) => {
                    setRoleSearch(e.target.value)
                    setRoleId('')
                  }}
                />
              </div>
              <AccessSelect
                id="invitation-role"
                label={t('Offered role', 'Peran yang ditawarkan')}
                value={roleId}
                choices={(roles.data ?? []).map((r) => ({
                  id: r.id,
                  label: r.name,
                }))}
                onChange={setRoleId}
                pending={roles.isFetching || roles.isPending}
                disabled={!roles.isSuccess || roles.isFetching}
              />
            </>
          )}
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-medium">
              {t('Delivery method', 'Metode pengiriman')}
            </legend>
            <RadioGroup
              value={method}
              onValueChange={(value) => {
                if (
                  value === 'manual_code' ||
                  (value === 'email_link' && emailAvailable)
                )
                  setMethod(value)
              }}
              disabled={!authorityReady}
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              {[
                {
                  id: 'email_link',
                  title: t('Email link', 'Tautan email'),
                  detail: emailAvailable
                    ? t(
                        'Send a link; delivery is tracked.',
                        'Kirim tautan; pengiriman dilacak.',
                      )
                    : t(
                        'Email delivery is unavailable.',
                        'Pengiriman email tidak tersedia.',
                      ),
                  disabled: !emailAvailable,
                },
                {
                  id: 'manual_code',
                  title: t('Manual code', 'Kode manual'),
                  detail: t(
                    'Reveal once; share privately.',
                    'Tampilkan sekali; bagikan secara privat.',
                  ),
                  disabled: false,
                },
              ].map((choice) => (
                <Label
                  key={choice.id}
                  htmlFor={'invitation-method-' + choice.id}
                  data-selected={method === choice.id && !choice.disabled}
                  className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 data-[selected=true]:border-primary data-[selected=true]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
                >
                  <RadioGroupItem
                    id={'invitation-method-' + choice.id}
                    value={choice.id}
                    disabled={choice.disabled}
                    className="mt-0.5"
                    aria-label={choice.title}
                    aria-describedby={'invitation-method-detail-' + choice.id}
                  />
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm font-medium leading-snug">
                      {choice.title}
                    </span>
                    <span
                      id={'invitation-method-detail-' + choice.id}
                      className="block text-xs font-normal leading-relaxed text-muted-foreground"
                    >
                      {choice.detail}
                    </span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
          <LifetimeSelect value={lifetime} onChange={setLifetime} />
        </>
      )}
    </AccessActionDialog>
  )
}
export function InvitationChangeFlow({
  accountId,
  authorityReady = true,
  teamId,
  transport = 'console',
  invitation,
  kind,
  onClose,
  onReceipt,
  onAmbiguous,
  onRevoked,
}: CommonProps & {
  invitation: InvitationRecord
  kind: 'revoke' | 'rotate'
  onRevoked: () => void
}) {
  const { t } = useAuthLanguage()
  const [reason, setReason] = useState('')
  const [lifetime, setLifetime] = useState<InvitationLifetime>(72)
  const [proof, setProof] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const revoke = kind === 'revoke'
  const title = revoke
    ? t('Revoke invitation', 'Cabut undangan')
    : t('Rotate invitation', 'Ganti kode undangan')
  const description = revoke
    ? t(
        'Revoke this pending invitation. It cannot be accepted afterward.',
        'Cabut undangan yang menunggu ini. Undangan tidak dapat diterima setelahnya.',
      )
    : t(
        'Invalidate the previous code or link and create a replacement for the same recipient.',
        'Batalkan kode atau tautan sebelumnya dan buat pengganti untuk penerima yang sama.',
      )
  const allowed =
    invitation.state === 'pending' &&
    (revoke ? invitation.can_revoke : invitation.can_rotate)
  if (proof && allowed)
    return (
      <AccessProofDialog
        accountId={accountId}
        authorityReady={authorityReady}
        title={title}
        description={description}
        summary={
          <div className="space-y-2 break-words">
            <InvitationTarget invitation={invitation} />
            {revoke ? (
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('Reason', 'Alasan')}
                </p>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {reason.trim()}
                </p>
              </div>
            ) : (
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('Expires after', 'Berlaku selama')}
                </p>
                <p>
                  {lifetime / 24} {t('day(s)', 'hari')}
                </p>
              </div>
            )}
          </div>
        }
        actionLabel={title}
        destructive={revoke}
        onClose={() => setProof(false)}
        onCommit={async () => {
          try {
            if (revoke) {
              await revokeInvitation(
                teamId,
                invitation,
                reason.trim(),
                transport,
              )
              onRevoked()
            } else
              onReceipt(
                await rotateInvitation(teamId, invitation, lifetime, transport),
              )
          } catch (e) {
            if (!(e instanceof ApiHttpError)) {
              onAmbiguous()
              return
            }
            throw e
          }
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={title}
      description={description}
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={error}
      disabled={!authorityReady || !allowed || (revoke && !reason.trim())}
      destructive={revoke}
      onClose={onClose}
      onSubmit={() => {
        setError(null)
        setProof(true)
      }}
    >
      <InvitationTarget invitation={invitation} />
      {revoke ? (
        <div className="space-y-2">
          <Label htmlFor="invitation-reason">
            {t('Reason required', 'Alasan wajib')}
          </Label>
          <Textarea
            id="invitation-reason"
            required
            maxLength={500}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      ) : (
        <LifetimeSelect value={lifetime} onChange={setLifetime} />
      )}
    </AccessActionDialog>
  )
}
