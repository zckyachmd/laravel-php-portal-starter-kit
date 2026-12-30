import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { validateTeamTabSearch } from '@/features/teams/team-tab-state'
import { validateUsersSearch } from '../route-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { ClipboardCheck, Eye } from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { validateRequestPageSearch } from '../team-offer-filter-state'
import { Badge } from '@/components/ui/badge'
import {
  DataTable,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  AccessIdentity,
  AccessSelect,
  AccessLoadState,
} from './access-presentation'
import { AccessActionDialog } from './access-action-dialog'
import { AccessProofDialog } from './access-proof-dialog'
import { AccessTargetSummary } from './offer-summary'
import { useAccessDate } from './access-date'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import {
  getAccessRequests,
  makeRequestDecision,
  reviewAccessRequest,
  type AccessRequest,
  type AdmissionRole,
} from '../api/admission-client'
export type RequestRoleLoader = (
  team: string | null,
  request: AccessRequest,
  signal?: AbortSignal,
) => Promise<AdmissionRole[]>
export function AccessRequestsPanel({
  teamId = null,
  loadRoles,
  scoped = false,
}: {
  teamId?: string | null
  loadRoles?: RequestRoleLoader
  scoped?: boolean
}) {
  const { t, language } = useAuthLanguage(),
    session = useSessionIdentity(),
    accountId = session.user?.id ?? '',
    format = useAccessDate(),
    client = useQueryClient()
  const { value: route, update } = usePageRouteState<Record<string, unknown>>(
    teamId ? validateTeamTabSearch : validateUsersSearch,
  )
  const page = validateRequestPageSearch(route).requestPage ?? 1
  function setPage(value: number) {
    const requestPage = validateRequestPageSearch({
      requestPage: value,
    }).requestPage
    update({ tab: 'requests', requestPage })
  }
  const [action, setAction] = useState<{
    kind: 'view' | 'review'
    request: AccessRequest
  } | null>(null)
  const query = useFilteredQuery({
    filterScope: [accountId, teamId, scoped, 'access-requests'],
    queryKey: [
      scoped ? 'workspace-admission' : 'access-admission',
      accountId,
      teamId,
      'requests',
      page,
    ],
    queryFn: ({ signal }) => getAccessRequests(teamId, page, signal, scoped),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const denied = accessDenied(query.error)
  const fresh = query.isSuccess && !query.isFetching
  useEffect(() => {
    if (denied) queueMicrotask(() => setAction(null))
  }, [denied])
  const label = (r: AccessRequest) => r.user_name ?? r.user_email ?? r.user_id
  const status = (r: AccessRequest) => {
    const names: Record<AccessRequest['state'], [string, string]> = {
      pending: ['Pending', 'Menunggu'],
      approved: ['Approved', 'Disetujui'],
      rejected: ['Rejected', 'Ditolak'],
      cancelled: ['Cancelled', 'Dibatalkan'],
      superseded: [
        'Resolved by another grant',
        'Diselesaikan melalui pemberian lain',
      ],
    }
    return t(...names[r.state])
  }
  const columns: DataColumn<AccessRequest>[] = [
    {
      id: 'recipient',
      skeleton: 'person',
      label: t('Requester', 'Pemohon'),
      required: true,
      cell: (r) => <AccessIdentity name={label(r)} secondary={r.user_email} />,
    },
    {
      id: 'state',
      skeleton: 'badge',
      label: t('Status', 'Status'),
      cell: (r) => <Badge variant="outline">{status(r)}</Badge>,
    },
    { id: 'role', label: t('Role', 'Peran'), cell: (r) => r.role_name ?? '—' },
    {
      id: 'date',
      skeleton: 'date',
      label: t('Requested', 'Diajukan'),
      cell: (r) => <time dateTime={r.created_at}>{format(r.created_at)}</time>,
    },
  ]
  const actions: DataRowAction<AccessRequest>[] = [
    {
      label: t('View request', 'Lihat permintaan'),
      icon: Eye,
      onSelect: (request) => setAction({ kind: 'view', request }),
    },
    {
      label: t('Review request', 'Tinjau permintaan'),
      icon: ClipboardCheck,
      available: (r) =>
        fresh && r.state === 'pending' && r.user_id !== accountId,
      onSelect: (request) => setAction({ kind: 'review', request }),
    },
  ]
  const close = () => setAction(null)
  const saved = async () => {
    close()
    await client.invalidateQueries({
      queryKey: [
        scoped ? 'workspace-admission' : 'access-admission',
        accountId,
      ],
    })
    await client.invalidateQueries({
      queryKey: [scoped ? 'team-workspace' : 'team-admin', accountId],
    })
    if (!scoped)
      await client.invalidateQueries({ queryKey: ['user-admin', accountId] })
  }
  return (
    <section className="space-y-3 min-w-0">
      <AccessLoadState
        loading={false}
        error={accessDenied(query.error) ? query.error : null}
        onRetry={() => void query.refetch()}
      >
        {
          <DataTable
            rows={query.data?.items ?? []}
            loading={query.isPending}
            refreshing={query.isFetching}
            error={query.isError}
            onRetry={() => void query.refetch()}
            emptyTitle={t('No access requests', 'Tidak ada permintaan akses')}
            emptyDescription={t(
              'Requests will appear here when submitted.',
              'Permintaan akan muncul di sini setelah diajukan.',
            )}
            rowId={(r) => r.id}
            rowLabel={label}
            columns={columns}
            hiddenColumns={[]}
            actions={actions}
            locale={language}
            navigation={{
              mode: 'pagination',
              page: query.data?.page ?? page,
              pageSize: query.data?.per_page ?? 20,
              total: query.data?.total ?? 0,
              onPageChange: setPage,
            }}
          />
        }
      </AccessLoadState>
      {!denied && action?.kind === 'view' && (
        <AccessActionDialog
          title={t('Access request', 'Permintaan akses')}
          description={label(action.request)}
          submitLabel={t('Close', 'Tutup')}
          busy={false}
          error={null}
          onClose={close}
          onSubmit={close}
        >
          <p className="break-words text-sm font-medium">
            {status(action.request)}
          </p>
          <p className="whitespace-pre-wrap break-words text-sm">
            {action.request.request_reason ?? '—'}
          </p>
          {action.request.review_reason && (
            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {action.request.review_reason}
            </p>
          )}
        </AccessActionDialog>
      )}
      {!denied && action?.kind === 'review' && (
        <RequestReview
          accountId={accountId}
          authorityReady={fresh}
          request={action.request}
          teamId={teamId}
          loadRoles={loadRoles}
          scoped={scoped}
          onClose={close}
          onSaved={saved}
        />
      )}
    </section>
  )
}
function RequestReview({
  accountId,
  authorityReady,
  request,
  teamId,
  loadRoles,
  scoped,
  onClose,
  onSaved,
}: {
  accountId: string
  authorityReady: boolean
  request: AccessRequest
  teamId: string | null
  loadRoles?: RequestRoleLoader
  scoped: boolean
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const { t } = useAuthLanguage(),
    [decision, setDecision] = useState<'approve' | 'reject'>(
      loadRoles ? 'approve' : 'reject',
    ),
    [role, setRole] = useState<AdmissionRole | null>(null),
    [reason, setReason] = useState(''),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const roles = useQuery({
    queryKey: [
      scoped ? 'workspace-admission' : 'access-admission',
      accountId,
      teamId,
      'request-roles',
      request.id,
      request.version,
    ],
    queryFn: ({ signal }) => loadRoles!(teamId, request, signal),
    enabled: !!loadRoles && decision === 'approve',
    retry: false,
    staleTime: 0,
  })
  const valid =
    decision === 'reject'
      ? !!reason.trim()
      : !!(
          roles.isSuccess &&
          role &&
          roles.data.some((r) => r.id === role.id && r.version === role.version)
        )
  const title =
    decision === 'approve'
      ? t('Approve request', 'Setujui permintaan')
      : t('Reject request', 'Tolak permintaan')
  const target = request.user_name ?? request.user_email ?? request.user_id
  const targetAccount = {
    label: t('Target account', 'Akun target'),
    name: target,
    ...(request.user_name || request.user_email
      ? {
          account: {
            secondary: request.user_name ? request.user_email : undefined,
          },
        }
      : {}),
    facts: [
      {
        label:
          request.scope === 'team' ? t('Team', 'Tim') : t('Scope', 'Cakupan'),
        value:
          request.scope === 'team'
            ? (request.team_name ?? request.team_id ?? teamId)
            : t('Application access', 'Akses aplikasi'),
      },
    ],
  }
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        authorityReady={authorityReady && valid && !roles.isFetching}
        title={title}
        description={
          decision === 'reject'
            ? t(
                'No role or access is granted.',
                'Tidak ada peran atau akses yang diberikan.',
              )
            : t(
                'Confirm the selected role and recipient.',
                'Konfirmasi peran dan penerima yang dipilih.',
              )
        }
        summary={
          <AccessTargetSummary
            target={targetAccount}
            facts={[
              decision === 'approve'
                ? { label: t('Role', 'Peran'), value: role?.name }
                : {
                    label: t('Reason', 'Alasan'),
                    fullWidth: true,
                    value: (
                      <span className="whitespace-pre-wrap">
                        {reason.trim()}
                      </span>
                    ),
                  },
            ]}
          />
        }
        actionLabel={title}
        destructive={decision === 'reject'}
        onClose={() => setProof(false)}
        onCommit={async () => {
          await reviewAccessRequest(
            teamId,
            request.id,
            makeRequestDecision(request.version, decision, role, reason),
            scoped,
          )
          await onSaved()
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={t('Review access request', 'Tinjau permintaan akses')}
      description={t(
        'Review the account and choose its access decision.',
        'Tinjau akun dan pilih keputusan aksesnya.',
      )}
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={error ?? (decision === 'approve' ? roles.error : null)}
      disabled={!valid || !authorityReady || roles.isFetching}
      onClose={onClose}
      onSubmit={() => {
        setError(null)
        setProof(true)
      }}
    >
      <AccessTargetSummary target={targetAccount} />
      {request.request_reason && (
        <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
          {request.request_reason}
        </p>
      )}
      <AccessSelect
        id="request-decision"
        label={t('Decision', 'Keputusan')}
        value={decision}
        choices={[
          ...(loadRoles
            ? [{ id: 'approve', label: t('Approve', 'Setujui') }]
            : []),
          { id: 'reject', label: t('Reject', 'Tolak') },
        ]}
        onChange={(value) => {
          if (value === 'approve' || value === 'reject') {
            setDecision(value)
            setRole(null)
          }
        }}
      />
      {decision === 'approve' && (
        <AccessSelect
          id="request-role"
          label={t('Eligible role', 'Peran yang memenuhi syarat')}
          value={role?.id ?? ''}
          choices={(roles.data ?? []).map((r) => ({ id: r.id, label: r.name }))}
          onChange={(value) =>
            setRole(roles.data?.find((r) => r.id === value) ?? null)
          }
          pending={roles.isFetching || roles.isPending}
          disabled={!roles.isSuccess || roles.isFetching}
        />
      )}
      <div className="space-y-1.5">
        <Label htmlFor="request-reason">
          {decision === 'reject'
            ? t('Reason required', 'Alasan wajib')
            : t('Reason (optional)', 'Alasan (opsional)')}
        </Label>
        <Textarea
          id="request-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          required={decision === 'reject'}
          rows={3}
        />
      </div>
      {decision === 'reject' && (
        <p className="text-sm text-muted-foreground">
          {t(
            'Rejecting does not grant any role or access.',
            'Penolakan tidak memberikan peran atau akses apa pun.',
          )}
        </p>
      )}
    </AccessActionDialog>
  )
}
