import { useState } from 'react'
import { useNavigate, useParams } from '@tanstack/react-router'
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
import { useDashboardIdentity } from '@/features/dashboard/components/dashboard-header'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { TeamContextShell } from '@/features/team-workspace/team-context-shell'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { eligibleWorkspace } from '@/features/team-workspace/workspace-state'
import { Button } from '@/components/ui/button'
import {
  NewsManagementPanel,
  type NewsManagementFilters,
} from '../components/news-management'
import { NewsDraftEditor } from '../components/news-editor'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
} from '@/components/ui/dialog'
import {
  NewsDeliverySummaryCard,
  NewsMutationReview,
} from '../components/news-review'
import {
  getNewsManagement,
  getNewsDelivery,
  getNewsManagementDetail,
  getNewsOptions,
  saveNewsDraft,
  reviewNewsMutation,
  commitNewsMutation,
  type NewsManagementDetail,
  type NewsCommitReview,
  type NewsMutationKind,
} from '../api/news-client'
import {
  defaultNewsScope,
  type NewsContext,
  type NewsDraft,
  type NewsManagementRow,
  type NewsView,
} from '../news-state'
import { validateNewsManagementSearch } from '../news-route-state'
function Management({
  team,
  teamName = '',
  eligible = true,
}: {
  team?: string
  teamName?: string
  eligible?: boolean
}) {
  const session = useSessionIdentity(),
    client = useQueryClient(),
    navigate = useNavigate(),
    { t, language } = useAuthLanguage(),
    { timezone } = useDashboardIdentity(),
    action = useAuthAction()
  const account = session.user?.id ?? '',
    identity = authBoundaryIdentity(session),
    authority = identity + ':' + (team ?? 'app')
  const enabled =
    eligible &&
    !!account &&
    (team
      ? ['authenticated', 'team_workspace'].includes(session.state)
      : session.state === 'authenticated' &&
        session.capabilities.includes('announcements.view') &&
        session.capabilities.includes('announcements.manage'))
  const route = usePageRouteState(validateNewsManagementSearch),
    filters: NewsManagementFilters = {
      search: route.value.search ?? '',
      status: route.value.status ?? 'all',
      audience: team ? 'all' : (route.value.audience ?? 'all'),
    },
    page = route.value.page ?? 1,
    prefix = ['news', account, authority, 'management']
  const queryOptions = {
    enabled,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always' as const,
    refetchOnReconnect: 'always' as const,
  }
  const opts = useQuery({
    queryKey: [...prefix, 'options'],
    queryFn: ({ signal }) => getNewsOptions(team, signal),
    ...queryOptions,
  })
  const query = useFilteredQuery({
    filterScope: prefix,
    queryKey: [...prefix, 'list', filters, page],
    queryFn: ({ signal }) =>
      getNewsManagement(team, { ...filters, page }, signal),
    placeholderData: (previous) => previous,
    ...queryOptions,
  })
  const current =
    enabled &&
    !opts.isError &&
    !query.isError &&
    opts.isSuccess &&
    query.isSuccess &&
    opts.data.policyVersion === query.data.policyVersion
      ? { opts: opts.data, list: query.data }
      : undefined
  const context: NewsContext = team
    ? { kind: 'team', teamId: team, teamName }
    : { kind: 'console', teamsEnabled: current?.opts.teamsEnabled ?? false }
  const [edit, setEdit] = useState<{
    authority: string
    version: number
    original: NewsDraft
    draft: NewsDraft
    row?: NewsManagementDetail
    readOnly: boolean
  } | null>(null)
  const [review, setReview] = useState<{
    authority: string
    value: NewsCommitReview
    proof: boolean
  } | null>(null)
  const activeEdit = edit?.authority === authority && current ? edit : null
  const [deliverySelection, setDeliverySelection] = useState<{
    authority: string
    id: string
  } | null>(null)
  const selectedDelivery =
    deliverySelection?.authority === authority &&
    current?.list.data.some(
      (row) =>
        row.id === deliverySelection.id && row.capabilities.canViewDelivery,
    )
      ? deliverySelection.id
      : null
  const delivery = useQuery({
    queryKey: [...prefix, 'delivery', selectedDelivery],
    queryFn: ({ signal }) =>
      getNewsDelivery(team, selectedDelivery ?? '', signal),
    ...queryOptions,
    enabled: enabled && !!selectedDelivery,
    refetchInterval: 15000,
  })

  const [teamLookup, setTeamLookup] = useState({ search: '', page: 1 })
  const selectedTeams = activeEdit?.draft.team_ids ?? []
  const remotePicker =
    !!activeEdit && !team && activeEdit.draft.scope_kind === 'teams'
  const teamChoices = useFilteredQuery({
    filterScope: [...prefix, 'team-picker', activeEdit?.row?.id ?? 'new'],
    queryKey: [...prefix, 'team-picker', teamLookup, selectedTeams],
    queryFn: ({ signal }) =>
      getNewsOptions(undefined, signal, {
        ...teamLookup,
        selected: selectedTeams,
      }),
    ...queryOptions,
    enabled: enabled && remotePicker,
    placeholderData: (previous) => previous,
  })
  const teams = remotePicker
    ? teamChoices.isError
      ? []
      : [
          ...new Map(
            [
              ...(teamChoices.data?.teams ?? current?.opts.teams ?? []),
              ...(teamChoices.data?.selected ?? []),
            ].map((row) => [row.id, row]),
          ).values(),
        ]
    : (current?.opts.teams ?? [])
  const activeReview =
    review?.authority === authority &&
    current &&
    review.value.policyVersion === current.opts.policyVersion
      ? review
      : null
  const view: NewsView<readonly NewsManagementRow[]> =
    !enabled || accessDenied(opts.error) || accessDenied(query.error)
      ? { kind: 'unavailable' }
      : opts.isError || query.isError
        ? { kind: 'error' }
        : !current
          ? { kind: 'loading' }
          : { kind: 'ready', data: current.list.data }
  const date = (value: string) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(value))
  const validIdentity = () =>
    authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) === identity
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['news', account] })
  const startCreate = () => {
    if (!current?.opts.canCreate) return
    setTeamLookup({ search: '', page: 1 })
    const draft: NewsDraft = {
      ...defaultNewsScope(context),
      title: '',
      body_markdown: '',
      pinned: false,
      expiry_days: current.opts.defaultExpiry,
    }
    setEdit({
      authority,
      version: current.opts.policyVersion,
      original: draft,
      draft,
      readOnly: false,
    })
  }
  const open = (row: NewsManagementRow, readOnly: boolean) =>
    void action.run(async () => {
      if (!current || !validIdentity()) return
      setTeamLookup({ search: '', page: 1 })
      const detail = await getNewsManagementDetail(team, row.id)
      if (!validIdentity() || detail.id !== row.id) return
      setEdit({
        authority,
        version: current.opts.policyVersion,
        original: detail.draft,
        draft: detail.draft,
        row: detail,
        readOnly: readOnly || !detail.capabilities.canEdit,
      })
    })
  const startReview = async (
    row: Pick<NewsManagementRow, 'id' | 'revision'>,
    kind: NewsMutationKind,
    version: number,
  ) => {
    if (!validIdentity() || query.isPlaceholderData) return
    const value = await reviewNewsMutation(team, row, version, kind)
    if (validIdentity()) setReview({ authority, value, proof: false })
  }
  const save = async (publish = false) => {
    if (
      !current ||
      !activeEdit ||
      activeEdit.readOnly ||
      activeEdit.version !== current.opts.policyVersion ||
      !validIdentity()
    )
      return
    const row = activeEdit.row,
      dirty =
        JSON.stringify(activeEdit.original) !== JSON.stringify(activeEdit.draft)
    const saved =
      !row || dirty
        ? await saveNewsDraft(team, activeEdit.draft, activeEdit.version, row)
        : row
    if (!validIdentity()) return
    setEdit(null)
    if (publish) await startReview(saved, 'publish', current.opts.policyVersion)
    await refresh()
  }
  const back = () =>
    team
      ? void navigate({
          to: '/workspace/$teamId/news',
          params: { teamId: team },
        })
      : void navigate({ to: '/news' })
  return (
    <div className="space-y-3">
      <Button variant="text" onClick={back}>
        {t('Back to announcements', 'Kembali ke pengumuman')}
      </Button>
      {activeEdit ? (
        <NewsDraftEditor
          draft={activeEdit.draft}
          original={activeEdit.original}
          context={context}
          status={activeEdit.row?.status ?? 'draft'}
          teams={teams}
          teamSearch={
            remotePicker
              ? {
                  onSearch: (search) =>
                    setTeamLookup({ search: search.slice(0, 120), page: 1 }),
                  page: teamLookup.page,
                  hasMore: teamChoices.data?.hasMore ?? false,
                  busy: teamChoices.isFetching,
                  pendingLabel: t('Searching teams…', 'Mencari tim…'),
                  previousLabel: t('Previous', 'Sebelumnya'),
                  nextLabel: t('Next', 'Selanjutnya'),
                  onPageChange: (page) =>
                    setTeamLookup({ ...teamLookup, page }),
                }
              : undefined
          }
          canEdit={!activeEdit.readOnly && !!current?.opts.canCreate}
          canPublish={
            !activeEdit.readOnly &&
            !!(
              activeEdit.row?.capabilities.canPublish ??
              current?.opts.canPublish
            )
          }
          dirty={
            JSON.stringify(activeEdit.original) !==
            JSON.stringify(activeEdit.draft)
          }
          busy={action.busy}
          conflict={activeEdit.version !== current?.opts.policyVersion}
          onChange={(draft) => setEdit({ ...activeEdit, draft })}
          onSaveDraft={() => void action.run(() => save())}
          onReviewPublish={() => void action.run(() => save(true))}
          onCancel={() => setEdit(null)}
          formatDate={date}
          publishedExpiresAt={activeEdit.row?.expires_at ?? null}
        />
      ) : (
        <NewsManagementPanel
          view={view}
          filters={filters}
          onFilters={(next) =>
            route.update(
              {
                ...next,
                status: next.status === 'all' ? undefined : next.status,
                audience: next.audience === 'all' ? undefined : next.audience,
                search: next.search || undefined,
                page: undefined,
              },
              { replace: next.search !== filters.search },
            )
          }
          teamsEnabled={!!current?.opts.teamsEnabled && !team}
          canCreate={
            !!current?.opts.canCreate &&
            !action.busy &&
            !query.isPlaceholderData
          }
          onCreate={startCreate}
          onDetail={(row) => {
            if (!query.isPlaceholderData) open(row, true)
          }}
          onEdit={(row) => {
            if (!query.isPlaceholderData) open(row, false)
          }}
          onPublish={(row) =>
            void action.run(() =>
              startReview(row, 'publish', current?.opts.policyVersion ?? 0),
            )
          }
          onArchive={(row) =>
            void action.run(() =>
              startReview(row, 'archive', current?.opts.policyVersion ?? 0),
            )
          }
          onDelivery={(row) => {
            if (!query.isPlaceholderData)
              setDeliverySelection({ authority, id: row.id })
          }}
          formatDate={date}
          pagination={{
            page: current?.list.page ?? page,
            pageSize: 20,
            total: current?.list.total ?? 0,
            onPageChange: (next) =>
              route.update({ page: next === 1 ? undefined : next }),
          }}
          onRetry={() => {
            void opts.refetch()
            void query.refetch()
          }}
        />
      )}
      <Dialog
        open={!!selectedDelivery}
        onOpenChange={(open) => {
          if (!open) setDeliverySelection(null)
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {t('Delivery summary', 'Ringkasan pengiriman')}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            {delivery.isSuccess && !delivery.isError ? (
              <NewsDeliverySummaryCard
                view={{ kind: 'ready', data: delivery.data }}
                onClose={() => setDeliverySelection(null)}
              />
            ) : (
              <p role="status" className="p-3 text-sm text-muted-foreground">
                {delivery.isError
                  ? t(
                      'Delivery summary unavailable.',
                      'Ringkasan pengiriman tidak tersedia.',
                    )
                  : t(
                      'Checking delivery status…',
                      'Memeriksa status pengiriman…',
                    )}
              </p>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
      <NewsMutationReview
        open={!!activeReview && !activeReview.proof}
        kind={activeReview?.value.action ?? 'publish'}
        review={activeReview?.value ?? null}
        canConfirm={!!activeReview}
        busy={action.busy}
        onClose={() => setReview(null)}
        onVerify={() =>
          activeReview && setReview({ ...activeReview, proof: true })
        }
        formatDate={date}
      />
      {activeReview?.proof && (
        <AccessProofDialog
          accountId={account}
          title={
            activeReview.value.action === 'publish'
              ? t('Publish announcement', 'Terbitkan pengumuman')
              : t('Archive announcement', 'Arsipkan pengumuman')
          }
          description={t(
            'Verify identity to commit the reviewed change.',
            'Verifikasi identitas untuk menyimpan perubahan yang ditinjau.',
          )}
          summary={
            <div className="space-y-1 rounded-lg border p-3 text-sm">
              <p className="font-medium">{activeReview.value.title}</p>
              <p>{activeReview.value.audienceLabel}</p>
              {activeReview.value.eligibleAccounts !== null && (
                <p>
                  {activeReview.value.eligibleAccounts}{' '}
                  {t('eligible accounts', 'akun memenuhi syarat')}
                </p>
              )}
            </div>
          }
          actionLabel={t('Confirm', 'Konfirmasi')}
          destructive={activeReview.value.action === 'archive'}
          authorityReady={
            !!activeReview && !opts.isFetching && !query.isFetching
          }
          onClose={() => setReview(null)}
          onCommit={async () => {
            if (!validIdentity()) throw new Error('Announcement access changed')
            await commitNewsMutation(team, activeReview.value)
            if (validIdentity()) {
              setReview(null)
              await refresh()
            }
          }}
          onError={() => {}}
        />
      )}
      <AuthOperationFeedback
        error={action.error}
        operationId="news.management"
      />
    </div>
  )
}
export function NewsManagementPage() {
  return <Management />
}
export function WorkspaceNewsManagementPage() {
  const { teamId } = useParams({ strict: false }),
    list = useWorkspaceList(),
    membership =
      !list.isError && list.data
        ? eligibleWorkspace(list.data, teamId)
        : undefined
  return (
    <TeamContextShell
      teams={!list.isError ? (list.data ?? []) : []}
      membership={membership}
    >
      <Management
        team={teamId ?? ''}
        teamName={membership?.name}
        eligible={!!membership}
      />
    </TeamContextShell>
  )
}
