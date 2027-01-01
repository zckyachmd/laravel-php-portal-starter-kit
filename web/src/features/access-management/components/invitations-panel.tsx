import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { DirectoryLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { validateTeamTabSearch } from '@/features/teams/team-tab-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { Ban, Eye, RefreshCw } from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  teamInvitationListPatch,
  teamInvitationListSettings,
  validateTeamOfferSearch,
  type InvitationListSettings,
} from '../team-offer-filter-state'
import { MailPlus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { getTeam, getTeams } from '@/features/teams/api/teams-client'
import {
  validTeamId,
  safeInvitationColumns,
  type UserInvitationTableSettings,
} from '../route-state'
import { InvitationExportMenu } from './invitation-export-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { JoinCodesPanel } from '@/features/team-join-codes/join-code-panel'
import {
  DataTable,
  DataTableOrder,
  DataTableColumnsMenu,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { sameRetainedListAuthority } from '../api/retained-list-authority'
import { ApiHttpError } from '@/services/api/client'
import {
  AccessIdentity,
  AccessLoadState,
  AccessToolbar,
} from './access-presentation'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InvitationTarget, OfferSummary } from './offer-summary'
import { useAccessDate } from './access-date'
import {
  getInvitations,
  invitationCacheNamespace,
  invitationStates,
  type InvitationState,
  type InvitationRecord,
  type InvitationReceipt,
  type InvitationDelivery,
} from '../api/invitations-client'
import {
  InviteFlow,
  InvitationChangeFlow,
  type InvitationScope,
} from './invitation-flow'
import { InvitationReceiptDialog } from './invitation-receipt-dialog'

const stateLabels: Record<InvitationState, [string, string]> = {
  pending: ['Pending', 'Menunggu'],
  accepted: ['Accepted', 'Diterima'],
  declined: ['Declined', 'Ditolak'],
  revoked: ['Revoked', 'Dicabut'],
  expired: ['Expired', 'Kedaluwarsa'],
  invalidated: ['Invalidated', 'Tidak berlaku'],
  superseded: [
    'Resolved by another grant',
    'Diselesaikan melalui pemberian lain',
  ],
}
const deliveryLabels: Record<InvitationDelivery, [string, string]> = {
  not_sent: ['Not sent', 'Belum dikirim'],
  queued: ['Queued', 'Dalam antrean'],
  sent: ['Sent', 'Terkirim'],
  failed: ['Failed', 'Gagal'],
}
type Action =
  | { kind: 'issue' }
  | { kind: 'view' | 'revoke' | 'rotate'; invitation: InvitationRecord }
type InvitationsPanelProps = InvitationScope & {
  allowTeamScope?: boolean
  canPersonalInvitations?: boolean
  canJoinCodes?: boolean
  externalIssueAction?: boolean
  issueRequested?: boolean
  onIssueRequestHandled?: () => void
  onOpenTeam?: (id: string) => void
  usersTableSettings?: UserInvitationTableSettings
  onUsersTableSettingsChange?: (
    settings: UserInvitationTableSettings,
    replace?: boolean,
  ) => void
}
export function InvitationsPanel(scope: InvitationsPanelProps) {
  const { language, t } = useAuthLanguage()
  const session = useSessionIdentity()
  const accountId = session.user?.id ?? ''
  const { value: route, update } = usePageRouteState(validateTeamTabSearch)
  const mode = validateTeamOfferSearch(route).inviteMode ?? 'personal'
  function updateTeamFilters(patch: Record<string, unknown>, replace = false) {
    if (scope.teamId !== null)
      update({ ...patch, tab: 'invitations' }, { replace })
  }
  const personal = scope.canPersonalInvitations !== false
  const join = scope.teamId !== null && scope.canJoinCodes === true
  const current = join && (!personal || mode === 'join') ? 'join' : 'personal'
  const typeSelect =
    personal && join ? (
      <Select
        value={current}
        onValueChange={(value) => {
          if (value === 'personal' || value === 'join')
            updateTeamFilters({
              inviteMode: value === 'join' ? 'join' : undefined,
            })
        }}
      >
        <SelectTrigger
          aria-label={t('Invitation type', 'Jenis undangan')}
          size="sm"
          className="min-w-0 flex-1 sm:flex-none"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="personal">
            {t('Personal invitations', 'Undangan pribadi')}
          </SelectItem>
          <SelectItem value="join">
            {t('Join codes', 'Kode bergabung')}
          </SelectItem>
        </SelectContent>
      </Select>
    ) : undefined
  if (
    scope.usersTableSettings !== undefined &&
    scope.teamId === null &&
    (scope.transport ?? 'console') === 'console'
  )
    return (
      <UsersScopeInvitations
        key={accountId}
        {...scope}
        accountId={accountId}
        language={language}
      />
    )
  if (current === 'join' && scope.teamId && scope.teamName)
    return (
      <JoinCodesPanel
        key={
          accountId + ':' + scope.teamId + ':' + (scope.transport ?? 'console')
        }
        accountId={accountId}
        teamId={scope.teamId}
        teamName={scope.teamName}
        transport={scope.transport ?? 'console'}
        authority={join}
        modeSelect={typeSelect}
      />
    )
  if (!personal) return null
  return (
    <ScopedInvitationsPanel
      key={
        accountId +
        ':' +
        (scope.transport ?? 'console') +
        ':' +
        (scope.teamId ?? 'app')
      }
      {...scope}
      accountId={accountId}
      language={language}
      modeSelect={typeSelect}
      listSettings={
        scope.teamId !== null ? teamInvitationListSettings(route) : undefined
      }
      onListSettingsChange={(patch, replace) =>
        updateTeamFilters(teamInvitationListPatch(patch), replace)
      }
    />
  )
}

/** Users only: no aggregation, every selected Team uses its existing exact listing route. */
function UsersScopeInvitations(
  scope: InvitationsPanelProps & { accountId: string; language: 'en' | 'id' },
) {
  const { t } = useAuthLanguage()
  const external = scope.onUsersTableSettingsChange
  const [localSettings, setLocalSettings] =
    useState<UserInvitationTableSettings>({})
  const settings = external ? (scope.usersTableSettings ?? {}) : localSettings
  const update = (patch: UserInvitationTableSettings, replace = false) => {
    if (external) external(patch, replace)
    else setLocalSettings((current) => ({ ...current, ...patch }))
  }
  const teamId = settings.inviteTeam ?? null
  const allow = scope.allowTeamScope === true
  const [teamSearch, setTeamSearch] = useState('')
  const teams = useFilteredQuery({
    filterScope: [scope.accountId, 'invitation-scope-picker'],
    queryKey: [
      'access-invitations',
      scope.accountId,
      'list-scope-teams',
      teamSearch,
    ],
    queryFn: ({ signal }) =>
      getTeams(
        {
          search: teamSearch,
          status: 'all',
          sort: 'name',
          direction: 'asc',
          page: 1,
        },
        signal,
      ),
    enabled: allow,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  })
  const team = useQuery({
    queryKey: [
      'access-invitations',
      scope.accountId,
      'list-scope-team',
      teamId,
    ],
    queryFn: ({ signal }) => getTeam(teamId!, signal),
    enabled: allow && teamId !== null,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  })
  const verifiedTeam =
    allow &&
    teamId &&
    team.isSuccess &&
    team.data.id === teamId &&
    team.data.capabilities.view
      ? team.data
      : null
  const appOption = {
    value: 'app',
    label: t('Application invitations', 'Undangan aplikasi'),
  }
  const options = [
    appOption,
    ...(allow && teams.isSuccess && !teams.isFetching
      ? teams.data.items
          .filter((item) => validTeamId(item.id))
          .map((item) => ({
            value: item.id,
            label: item.name,
            description: item.active
              ? t('Team invitations', 'Undangan tim')
              : t('Archived team', 'Tim diarsipkan'),
          }))
      : []),
  ]
  const picker =
    allow || teamId !== null ? (
      <SearchableOptionSelect
        label={t('Invitation scope', 'Cakupan undangan')}
        value={teamId ?? 'app'}
        options={options}
        allowClear={false}
        compact
        hideLabel
        responsiveSheet
        searchable
        className="min-w-0 max-w-full flex-[1_1_10rem] sm:flex-initial"
        remoteSearch={
          allow
            ? {
                onQueryChange: (value) => setTeamSearch(value.slice(0, 100)),
                pending: teams.isPending || teams.isFetching,
                selectedOption: verifiedTeam
                  ? { value: verifiedTeam.id, label: verifiedTeam.name }
                  : teamId === null
                    ? appOption
                    : undefined,
                loadingLabel: t('Finding teams…', 'Mencari tim…'),
              }
            : undefined
        }
        messages={{
          select: t('Invitation scope', 'Cakupan undangan'),
          search: t('Search teams…', 'Cari tim…'),
          clear: t('Clear', 'Hapus'),
          clearSearch: t('Clear search', 'Hapus pencarian'),
          current: t('Current selection', 'Pilihan saat ini'),
          empty: t('No matching teams.', 'Tidak ada tim yang sesuai.'),
          count: (count) => t(count + ' options', count + ' pilihan'),
          close: t('Close', 'Tutup'),
          expand: t('Expand options', 'Perluas pilihan'),
          collapse: t('Collapse options', 'Ciutkan pilihan'),
        }}
        onChange={(value) => {
          if (value === 'app')
            update({ inviteTeam: undefined, invitePage: undefined })
          else if (
            allow &&
            validTeamId(value) &&
            options.some((option) => option.value === value)
          )
            update({ inviteTeam: value, invitePage: undefined })
          else return
          scope.onIssueRequestHandled?.()
        }}
      />
    ) : undefined
  const unavailable =
    teamId !== null &&
    (!allow || team.isError || (team.isSuccess && !verifiedTeam))
  const onIssueRequestHandled = scope.onIssueRequestHandled
  const issueRequested = scope.issueRequested
  useEffect(() => {
    if (unavailable && issueRequested && onIssueRequestHandled)
      onIssueRequestHandled()
  }, [unavailable, issueRequested, onIssueRequestHandled])
  if (teamId !== null && !verifiedTeam)
    return (
      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">{picker}</div>
        {unavailable ? (
          <div className="rounded-lg border bg-card p-4 space-y-2 text-sm">
            <p className="text-muted-foreground">
              {t(
                'This invitation scope is not available.',
                'Cakupan undangan ini tidak tersedia.',
              )}
            </p>
            <Button
              variant="outline"
              onClick={() =>
                update({ inviteTeam: undefined, invitePage: undefined })
              }
            >
              {t('Application invitations', 'Undangan aplikasi')}
            </Button>
          </div>
        ) : (
          <AccessLoadState
            loading
            fallback={
              <DirectoryLoadingSkeleton
                label={t('Loading invitations', 'Memuat undangan')}
                variant="invitations"
                filters={2}
              />
            }
            error={null}
            onRetry={() => void team.refetch()}
          >
            {null}
          </AccessLoadState>
        )}
      </section>
    )
  return (
    <ScopedInvitationsPanel
      key={teamId ?? 'app'}
      {...scope}
      teamId={teamId}
      teamName={verifiedTeam?.name}
      scopePicker={picker}
      scopeReadOnly={verifiedTeam ? !verifiedTeam.active : false}
      usersSettings={settings}
      onUsersSettingsChange={update}
    />
  )
}

function ScopedInvitationsPanel({
  teamId,
  teamName,
  transport = 'console',
  accountId,
  language,
  allowTeamScope,
  issueRequested,
  externalIssueAction,
  onIssueRequestHandled,
  onOpenTeam,
  modeSelect,
  scopePicker,
  scopeReadOnly = false,
  usersSettings,
  onUsersSettingsChange,
  listSettings,
  onListSettingsChange,
}: InvitationScope & {
  allowTeamScope?: boolean
  issueRequested?: boolean
  externalIssueAction?: boolean
  onIssueRequestHandled?: () => void
  onOpenTeam?: (id: string) => void
  accountId: string
  language: 'en' | 'id'
  modeSelect?: ReactNode
  scopePicker?: ReactNode
  scopeReadOnly?: boolean
  usersSettings?: UserInvitationTableSettings
  listSettings?: InvitationListSettings
  onListSettingsChange?: (
    settings: InvitationListSettings,
    replace?: boolean,
  ) => void
  onUsersSettingsChange?: (
    settings: UserInvitationTableSettings,
    replace?: boolean,
  ) => void
}) {
  const session = useSessionIdentity()
  const authority = authBoundaryIdentity(session)
  const { t } = useAuthLanguage(),
    format = useAccessDate(),
    client = useQueryClient()
  const [localSettings, setLocalSettings] =
    useState<UserInvitationTableSettings>({})
  const settings = usersSettings ?? listSettings ?? localSettings
  const updateSettings = (
    patch: UserInvitationTableSettings,
    replace = false,
  ) => {
    if (usersSettings && onUsersSettingsChange)
      onUsersSettingsChange(patch, replace)
    else if (listSettings && onListSettingsChange)
      onListSettingsChange(patch, replace)
    else setLocalSettings((current) => ({ ...current, ...patch }))
  }
  const usersColumns = usersSettings
    ? safeInvitationColumns(usersSettings.inviteColumns)
    : undefined
  const search = settings.inviteQ ?? ''
  const state = settings.inviteStatus ?? 'all'
  const sort =
    settings.inviteSort ??
    (usersColumns?.includes('expires') ? 'recipient' : 'expires')
  const direction =
    settings.inviteDirection ?? (sort === 'recipient' ? 'asc' : 'desc')
  const page = settings.invitePage ?? 1
  const [action, setAction] = useState<Action | null>(null)
  const [outcome, setOutcome] = useState<InvitationRecord | null>(null)
  const [issuedTeam, setIssuedTeam] = useState<{
    id: string
    name: string
  } | null>(null)
  const [message, setMessage] = useState<'ambiguous' | 'revoked' | null>(null)
  // Only the private one-time result ref can hold a raw code. Query cache and
  // list, detail, status messages, route params and logs never receive it.
  const secret = useRef<string | null>(null),
    alive = useRef(false),
    activeAction = useRef<Action | null>(null)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      activeAction.current = null
      secret.current = null
    }
  }, [])
  const cacheKey = [
    invitationCacheNamespace(transport),
    accountId,
    teamId,
    'list',
  ] as const
  const listKey = [
    ...cacheKey,
    { search, state, sort, direction, page },
    authority,
  ] as const
  const query = useFilteredQuery<Awaited<ReturnType<typeof getInvitations>>>({
    filterScope: [accountId, teamId, transport, 'invitations'],
    queryKey: listKey,
    placeholderData: (previous, previousQuery) =>
      sameRetainedListAuthority(previousQuery?.queryKey, listKey, 4)
        ? previous
        : undefined,
    queryFn: ({ signal }) =>
      getInvitations(
        teamId,
        { search, state, sort, direction, page },
        signal,
        transport,
      ),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchInterval: (current) =>
      current.state.data?.items.some(
        (item) => item.state === 'pending' && item.delivery_state === 'queued',
      )
        ? 5000
        : false,
    refetchIntervalInBackground: false,
  })
  const correctedPage =
    query.isSuccess &&
    !query.isFetching &&
    !query.isPlaceholderData &&
    query.data.page !== page
      ? query.data.page
      : null
  const externalPage =
    (usersSettings && onUsersSettingsChange) ||
    (listSettings && onListSettingsChange)
  const corrected = correctedPage === 1 ? undefined : correctedPage
  if (
    !externalPage &&
    corrected !== null &&
    localSettings.invitePage !== corrected
  ) {
    setLocalSettings((current) => ({ ...current, invitePage: corrected }))
  }
  useEffect(() => {
    if (corrected === null) return
    if (usersSettings && onUsersSettingsChange)
      onUsersSettingsChange({ invitePage: corrected }, true)
    else if (listSettings && onListSettingsChange)
      onListSettingsChange({ invitePage: corrected }, true)
  }, [
    corrected,
    search,
    page,
    usersSettings,
    onUsersSettingsChange,
    listSettings,
    onListSettingsChange,
  ])
  const retainingResults = !!query.data && query.isPlaceholderData
  const denied =
    query.error instanceof ApiHttpError &&
    [401, 403, 404].includes(query.error.status)
  useEffect(() => {
    if (!denied) return
    activeAction.current = null
    secret.current = null
    queueMicrotask(() => {
      if (!alive.current) return
      setOutcome(null)
      setIssuedTeam(null)
      setAction(null)
    })
  }, [denied])
  const fresh = query.isSuccess && !query.isFetching && !query.isPlaceholderData
  const canIssue = fresh && query.data.can_issue
  const emailAvailable = query.isSuccess && query.data.email_available
  useEffect(() => {
    if (
      !issueRequested ||
      !onIssueRequestHandled ||
      query.isFetching ||
      query.isPending
    )
      return
    queueMicrotask(() => {
      if (!alive.current) return
      onIssueRequestHandled()
      if (!canIssue || activeAction.current) return
      const requestedAction: Action = { kind: 'issue' }
      activeAction.current = requestedAction
      setMessage(null)
      setIssuedTeam(null)
      setAction(requestedAction)
    })
  }, [
    issueRequested,
    onIssueRequestHandled,
    canIssue,
    query.isFetching,
    query.isPending,
  ])
  const refresh = () => {
    void client.invalidateQueries({ queryKey: cacheKey })
  }
  const clearSecret = useCallback(() => {
    secret.current = null
    setOutcome(null)
  }, [])
  const consumeCode = useCallback(() => {
    const code = secret.current
    secret.current = null
    return code
  }, [])
  const close = () => {
    activeAction.current = null
    setAction(null)
  }
  function receipt(result: InvitationReceipt) {
    if (!alive.current || !action || activeAction.current !== action) return
    secret.current = result.manual_code
    close()
    setMessage(null)
    setOutcome(result.invitation)
    if (
      teamId === null &&
      result.invitation.team_id !== null &&
      result.invitation.team_name !== null
    ) {
      setIssuedTeam({
        id: result.invitation.team_id,
        name: result.invitation.team_name,
      })
      void client.invalidateQueries({
        queryKey: ['access-invitations', accountId, result.invitation.team_id],
      })
    }
    refresh()
  }
  function ambiguous() {
    if (!alive.current || !action || activeAction.current !== action) return
    close()
    setMessage('ambiguous')
    refresh()
  }
  function revoked() {
    if (!alive.current || !action || activeAction.current !== action) return
    close()
    setMessage('revoked')
    refresh()
  }
  const open = (value: Action) => {
    activeAction.current = value
    setMessage(null)
    setIssuedTeam(null)
    setAction(value)
  }
  const columns: DataColumn<InvitationRecord>[] = [
    {
      id: 'recipient',
      skeleton: 'person',
      label: t('Recipient', 'Penerima'),
      sortable: true,
      required: true,
      cell: (r) => (
        <AccessIdentity
          name={r.recipient_name ?? t('New account', 'Akun baru')}
          secondary={r.recipient_email}
        />
      ),
    },
    {
      id: 'role',
      label: teamId
        ? t('Team role', 'Peran tim')
        : t('App role', 'Peran aplikasi'),
      cell: (r) => <span className="break-words">{r.role_name}</span>,
    },
    {
      id: 'delivery',
      skeleton: 'title',
      label: t('Delivery', 'Pengiriman'),
      cell: (r) => (
        <div className="space-y-1 text-sm">
          <p>
            {r.delivery_method === 'manual_code'
              ? t('Code', 'Kode')
              : t('Email', 'Email')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(...deliveryLabels[r.delivery_state])}
          </p>
        </div>
      ),
    },
    {
      id: 'state',
      skeleton: 'badge',
      label: t('Status', 'Status'),
      cell: (r) => (
        <Badge variant="outline">{t(...stateLabels[r.state])}</Badge>
      ),
    },
    {
      id: 'expires',
      skeleton: 'date',
      label: t('Expires', 'Kedaluwarsa'),
      sortable: true,
      cell: (r) => <time dateTime={r.expires_at}>{format(r.expires_at)}</time>,
    },
  ]
  const actions: DataRowAction<InvitationRecord>[] = [
    {
      label: t('View invitation', 'Lihat undangan'),
      icon: Eye,
      onSelect: (r) => open({ kind: 'view', invitation: r }),
    },
    {
      label: t('Rotate invitation', 'Ganti undangan'),
      icon: RefreshCw,
      available: (r) =>
        fresh &&
        !scopeReadOnly &&
        r.state === 'pending' &&
        r.can_rotate &&
        (r.delivery_method === 'manual_code' || emailAvailable),
      onSelect: (r) => open({ kind: 'rotate', invitation: r }),
    },
    {
      label: t('Revoke invitation', 'Cabut undangan'),
      icon: Ban,
      destructive: true,
      available: (r) =>
        fresh && !scopeReadOnly && r.state === 'pending' && r.can_revoke,
      onSelect: (r) => open({ kind: 'revoke', invitation: r }),
    },
  ]
  function sortBy(id: string, next: 'asc' | 'desc') {
    if (id !== 'recipient' && id !== 'expires') return
    updateSettings({
      inviteSort: id,
      inviteDirection: next,
      invitePage: undefined,
    })
  }
  const hiddenColumns = usersColumns ?? []
  const visibleColumns = columns.filter(
    (column) => !hiddenColumns.includes(column.id),
  )
  const canExport =
    usersColumns !== undefined &&
    session.capabilities.includes('users.export') &&
    session.capabilities.includes('users.view') &&
    session.capabilities.includes('users.invitations.manage') &&
    (teamId === null || allowTeamScope === true)
  const common = {
    accountId,
    authorityReady: fresh,
    teamId,
    teamName,
    transport,
    onClose: close,
    onReceipt: receipt,
    onAmbiguous: ambiguous,
  }
  return (
    <section className="min-w-0 space-y-3">
      <AccessToolbar
        search={search}
        onSearch={(value) => {
          updateSettings(
            {
              inviteQ: value.slice(0, 100) || undefined,
              invitePage: undefined,
            },
            true,
          )
        }}
        placeholder={t('Search recipient…', 'Cari penerima…')}
        filters={[
          {
            label: t('Status', 'Status'),
            value: state,
            options: [
              { value: 'all', label: t('All statuses', 'Semua status') },
              ...invitationStates.map((key) => ({
                value: key,
                label: t(...stateLabels[key]),
              })),
            ],
            onChange: (value) => {
              if (
                value === 'all' ||
                invitationStates.some((item) => item === value)
              ) {
                updateSettings({
                  inviteStatus:
                    value === 'all' ? undefined : (value as InvitationState),
                  invitePage: undefined,
                })
              }
            },
          },
        ]}
        facets={scopePicker}
        order={
          <DataTableOrder
            locale={language}
            columns={visibleColumns}
            columnId={sort}
            updating={retainingResults}
            direction={direction}
            label={t('Sort invitations', 'Urutkan undangan')}
            ascendingLabel={t('Ascending', 'Menaik')}
            descendingLabel={t('Descending', 'Menurun')}
            compact
            onSelect={sortBy}
          />
        }
        canClear={!!search || state !== 'all'}
        onClear={() => {
          updateSettings({
            inviteQ: undefined,
            inviteStatus: undefined,
            invitePage: undefined,
          })
        }}
        actions={
          <>
            {modeSelect}
            {usersColumns !== undefined && onUsersSettingsChange && (
              <div
                className={
                  'flex min-w-0 basis-full gap-2 sm:basis-auto sm:shrink-0 ' +
                  (canExport ? 'sm:w-60' : 'sm:w-28')
                }
              >
                <div className="min-w-0 flex-1">
                  <DataTableColumnsMenu
                    columns={columns}
                    hiddenColumns={hiddenColumns}
                    locale={language}
                    onColumnsChange={(value) => {
                      updateSettings(
                        {
                          inviteColumns: safeInvitationColumns(value),
                          ...(value.includes(sort)
                            ? {
                                inviteSort: 'recipient',
                                inviteDirection: 'asc',
                                invitePage: undefined,
                              }
                            : {}),
                        },
                        true,
                      )
                    }}
                  />
                </div>
                {canExport && (
                  <div className="min-w-0 flex-1">
                    <InvitationExportMenu
                      key={authority + ':' + (teamId ?? 'app')}
                      teamId={teamId}
                      query={{ search, state, sort, direction }}
                      hiddenColumns={hiddenColumns}
                      authorized={
                        query.isSuccess && !query.isPlaceholderData && !denied
                      }
                      rowCount={fresh ? query.data.total : null}
                    />
                  </div>
                )}
              </div>
            )}
            {!externalIssueAction && (
              <Button
                type="button"
                size="sm"
                className="min-h-(--portal-control-height-sm) flex-1 whitespace-nowrap sm:flex-none"
                disabled={!canIssue}
                onClick={() => open({ kind: 'issue' })}
              >
                <MailPlus aria-hidden />
                {t('Invite user', 'Undang pengguna')}
              </Button>
            )}
          </>
        }
      />
      {fresh && !query.data.can_issue && (
        <p className="text-sm text-muted-foreground">
          {t(
            'New invitations are unavailable for this scope. Existing invitations remain listed.',
            'Undangan baru tidak tersedia untuk cakupan ini. Undangan yang ada tetap ditampilkan.',
          )}
        </p>
      )}
      {!denied && issuedTeam && !outcome && (
        <div
          role="status"
          className="rounded-lg border p-3 flex flex-wrap items-center gap-2 text-sm"
        >
          <p className="min-w-0 flex-1 break-words">
            {t('Invitation issued for team: ', 'Undangan dibuat untuk tim: ')}
            {issuedTeam.name}.{' '}
            {t(
              'Manage it in that team’s Invitations tab.',
              'Kelola di tab Undangan tim tersebut.',
            )}
          </p>
          {onOpenTeam && allowTeamScope && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => onOpenTeam(issuedTeam.id)}
            >
              {t('Open team', 'Buka tim')}
            </Button>
          )}
        </div>
      )}
      {message && (
        <p
          role="status"
          className="rounded-lg border p-3 text-sm text-muted-foreground"
        >
          {message === 'revoked'
            ? t('Invitation revoked.', 'Undangan dicabut.')
            : t(
                'The result could not be confirmed. Refresh the invitation list before trying again.',
                'Hasil tidak dapat dikonfirmasi. Muat ulang daftar undangan sebelum mencoba lagi.',
              )}
        </p>
      )}
      <AccessLoadState
        loading={false}
        error={accessDenied(query.error) ? query.error : null}
        onRetry={() => void query.refetch()}
      >
        {
          <DataTable
            rows={query.data?.items ?? []}
            loading={query.isPending && !query.data}
            refreshing={query.isFetching || retainingResults}
            retainingResults={retainingResults}
            error={query.isError}
            onRetry={() => void query.refetch()}
            rowId={(r) => r.id}
            rowLabel={(r) => r.recipient_name ?? r.recipient_email}
            columns={columns}
            hiddenColumns={hiddenColumns}
            actions={actions}
            locale={language}
            emptyTitle={t('No invitations', 'Tidak ada undangan')}
            emptyDescription={
              search || state !== 'all'
                ? t(
                    'No invitations match these filters.',
                    'Tidak ada undangan yang sesuai filter.',
                  )
                : t(
                    'Issued invitations will appear here.',
                    'Undangan yang dibuat akan muncul di sini.',
                  )
            }
            compactMobile={{
              skeletonSummary: ['badge'],
              identity: (r) => (
                <AccessIdentity
                  name={r.recipient_name ?? t('New account', 'Akun baru')}
                  secondary={r.recipient_email}
                  compact
                />
              ),
              orderInToolbar: true,
              sortLabel: t('Sort invitations', 'Urutkan undangan'),
              ascendingLabel: t('Ascending', 'Menaik'),
              descendingLabel: t('Descending', 'Menurun'),
            }}
            sort={{
              columnId: sort,
              direction,
              onChange: (id) =>
                sortBy(id, id === sort && direction === 'asc' ? 'desc' : 'asc'),
              onSelect: sortBy,
            }}
            navigation={{
              mode: 'pagination',
              page: query.data?.page ?? page,
              pageSize: query.data?.per_page ?? 20,
              total: query.data?.total ?? 0,
              onPageChange: (value) =>
                updateSettings({ invitePage: value === 1 ? undefined : value }),
            }}
          />
        }
      </AccessLoadState>
      {!denied && action?.kind === 'issue' && (
        <InviteFlow
          {...common}
          authorityReady={canIssue}
          emailAvailable={emailAvailable}
          allowNewAccount={canIssue && query.data.can_issue_new_account}
          allowTeamScope={allowTeamScope}
        />
      )}
      {!denied && action?.kind === 'view' && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
        >
          <DialogContent size="lg" layout="scroll" showCloseButton={false}>
            <DialogHeader className="border-b px-5 py-4">
              <DialogTitle>
                {t('Invitation details', 'Detail undangan')}
              </DialogTitle>
              <DialogDescription>
                {t(
                  'Recipient, offered access and delivery.',
                  'Penerima, akses yang ditawarkan dan pengiriman.',
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <InvitationTarget invitation={action.invitation} />
              <OfferSummary
                facts={[
                  {
                    label: t('Status', 'Status'),
                    value: (
                      <Badge variant="outline">
                        {t(...stateLabels[action.invitation.state])}
                      </Badge>
                    ),
                  },
                  {
                    label: t('Delivery', 'Pengiriman'),
                    value: (
                      <>
                        {action.invitation.delivery_method === 'manual_code'
                          ? t('Manual code', 'Kode manual')
                          : t('Email link', 'Tautan email')}
                        <span className="block text-xs font-normal text-muted-foreground">
                          {t(
                            ...deliveryLabels[action.invitation.delivery_state],
                          )}
                        </span>
                      </>
                    ),
                  },
                  {
                    label: t('Created', 'Dibuat'),
                    value: format(action.invitation.created_at),
                  },
                  {
                    label: t('Expires', 'Kedaluwarsa'),
                    value: format(action.invitation.expires_at),
                  },
                  ...(action.invitation.sent_at
                    ? [
                        {
                          label: t('Sent', 'Dikirim'),
                          value: format(action.invitation.sent_at),
                        },
                      ]
                    : []),
                ]}
              />
              {action.invitation.delivery_method === 'manual_code' && (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Manual codes can only be shown on issuance. To replace a pending code, rotate the invitation.',
                    'Kode manual hanya ditampilkan saat dibuat. Untuk mengganti kode yang menunggu, ganti undangan.',
                  )}
                </p>
              )}
            </DialogBody>
            <DialogFooter layout="attached">
              <Button type="button" className="min-h-11" onClick={close}>
                {t('Close', 'Tutup')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {!denied && (action?.kind === 'revoke' || action?.kind === 'rotate') && (
        <InvitationChangeFlow
          {...common}
          invitation={action.invitation}
          kind={action.kind}
          onRevoked={revoked}
        />
      )}
      {!denied && outcome && (
        <InvitationReceiptDialog
          invitation={outcome}
          consumeCode={consumeCode}
          onClose={clearSecret}
        />
      )}
    </section>
  )
}
