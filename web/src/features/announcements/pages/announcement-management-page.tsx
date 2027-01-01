import { PortalSessionPending } from '@/components/shared/portal-session-pending'
import { AnnouncementEditorLoadingAnatomy } from '@/components/shared/announcement-loading-anatomy'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useBlocker, useNavigate, useParams } from '@tanstack/react-router'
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
import { useDashboardIdentity } from '@/features/dashboard/components/use-dashboard-identity'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { TeamContextShell } from '@/features/team-workspace/team-context-shell'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { eligibleWorkspace } from '@/features/team-workspace/workspace-state'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/page-header'
import { SettingsDiscardDialog } from '@/features/settings/components/settings-discard-dialog'
import { ArrowLeft } from 'lucide-react'
import {
  AnnouncementManagementPanel,
  type AnnouncementManagementFilters,
} from '../components/announcement-management'
import { AnnouncementDraftEditor } from '../components/announcement-editor'
import {
  AnnouncementManagementDetailDialog,
  type AnnouncementManagementDetailTab,
} from '../components/announcement-management-detail-dialog'
import { AnnouncementScheduleDialog } from '../components/announcement-schedule-dialog'
import type { AnnouncementScheduleInput } from '../announcement-schedule-state'
import { authorizedManagementDetail } from '../announcement-management-detail-state'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
} from '@/components/ui/dialog'
import {
  AnnouncementDeliverySummaryCard,
  AnnouncementMutationReview,
} from '../components/announcement-review'
import {
  getAnnouncementManagement,
  isAnnouncementId,
  getAnnouncementDelivery,
  getAnnouncementReaders,
  getAnnouncementManagementDetail,
  getAnnouncementOptions,
  saveAnnouncementDraft,
  reviewAnnouncementMutation,
  commitAnnouncementMutation,
  reviewAnnouncementSchedule,
  commitAnnouncementSchedule,
  type AnnouncementScheduleAction,
  type AnnouncementScheduleReview,
  type AnnouncementManagementDetail,
  type AnnouncementReaderReceiptPage,
  type AnnouncementCommitReview,
  type AnnouncementMutationKind,
} from '../api/announcement-client'
import {
  defaultAnnouncementScope,
  type AnnouncementContext,
  type AnnouncementDeliverySummary,
  type AnnouncementDraft,
  type AnnouncementManagementRow,
  type AnnouncementView,
} from '../announcement-state'
import {
  validateAnnouncementManagementSearch,
  validateAnnouncementEditorSearch,
} from '../announcement-route-state'
import type { AnnouncementManagementMode } from '../announcement-management-path'
function Management({
  team,
  teamName = '',
  eligible = true,
  mode = 'index',
  announcementId,
}: {
  team?: string
  teamName?: string
  eligible?: boolean
  mode?: AnnouncementManagementMode
  announcementId?: string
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
  const route = usePageRouteState(validateAnnouncementEditorSearch),
    filters: AnnouncementManagementFilters = {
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
    queryFn: ({ signal }) => getAnnouncementOptions(team, signal),
    ...queryOptions,
  })
  const query = useFilteredQuery({
    filterScope: prefix,
    queryKey: [...prefix, 'list', filters, page],
    queryFn: ({ signal }) =>
      getAnnouncementManagement(team, { ...filters, page }, signal),
    placeholderData: (previous) => previous,
    ...queryOptions,
    enabled: enabled && mode === 'index',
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
  const optionData =
    enabled && opts.isSuccess && !opts.isError ? opts.data : undefined
  const validId = isAnnouncementId(announcementId) ? announcementId : null
  const detail = useQuery({
    queryKey: [...prefix, 'detail', validId],
    queryFn: ({ signal }) =>
      getAnnouncementManagementDetail(team, validId!, signal),
    ...queryOptions,
    enabled: enabled && mode === 'edit' && !!validId,
  })
  const detailData =
    enabled && detail.isSuccess && !detail.isError && detail.data.id === validId
      ? detail.data
      : undefined
  const context: AnnouncementContext = team
    ? { kind: 'team', teamId: team, teamName }
    : { kind: 'console', teamsEnabled: optionData?.teamsEnabled ?? false }
  const routeKey = mode + ':' + (validId ?? '')
  const [edit, setEdit] = useState<{
    authority: string
    routeKey: string
    version: number
    original: AnnouncementDraft
    draft: AnnouncementDraft
    row?: AnnouncementManagementDetail
  } | null>(null)
  const [review, setReview] = useState<{
    authority: string
    value: AnnouncementCommitReview
    proof: boolean
  } | null>(null)
  const [schedule, setSchedule] = useState<{
    authority: string
    row: AnnouncementManagementRow
    policyVersion: number
    action: AnnouncementScheduleAction
    review?: AnnouncementScheduleReview
    proof: boolean
  } | null>(null)
  const createDraft: AnnouncementDraft | undefined =
    mode === 'create' && optionData?.canCreate
      ? {
          ...defaultAnnouncementScope(context),
          title: '',
          body_markdown: '',
          pinned: false,
          pinned_until: null,
          notify_recipients: true,
          notify_email: false,
          expiry_days: optionData.defaultExpiry,
        }
      : undefined
  const exactDetail =
    detailData?.capabilities.canDetail &&
    mode === 'edit' &&
    detailData.capabilities.canEdit &&
    ['draft', 'published', 'scheduled', 'schedule_failed'].includes(
      detailData.status,
    )
      ? detailData
      : undefined
  const editorUnavailable =
    !enabled ||
    accessDenied(opts.error) ||
    accessDenied(detail.error) ||
    (mode !== 'create' && !validId) ||
    (optionData && mode === 'create' && !optionData.canCreate) ||
    (detailData && !exactDetail)
  const editorPending = !editorUnavailable && !opts.isError && !detail.isError
  const initial =
    optionData && (createDraft || exactDetail)
      ? {
          authority,
          routeKey,
          version: optionData.policyVersion,
          original: createDraft ?? exactDetail!.draft,
          draft: createDraft ?? exactDetail!.draft,
          row: exactDetail,
        }
      : null
  const activeEdit =
    initial && edit?.authority === authority && edit.routeKey === routeKey
      ? edit
      : initial
  const dirty =
    !!activeEdit &&
    JSON.stringify(activeEdit.original) !== JSON.stringify(activeEdit.draft)
  const editorConflict =
    !!activeEdit &&
    (activeEdit.version !== optionData?.policyVersion ||
      (!!activeEdit.row && activeEdit.row.revision !== detailData?.revision))
  const allowNavigation = useRef(false)
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !allowNavigation.current,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })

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
      getAnnouncementDelivery(team, selectedDelivery ?? '', signal),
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
      getAnnouncementOptions(undefined, signal, {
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
              ...(teamChoices.data?.teams ?? optionData?.teams ?? []),
              ...(teamChoices.data?.selected ?? []),
            ].map((row) => [row.id, row]),
          ).values(),
        ]
    : (optionData?.teams ?? [])
  const activeReview =
    review?.authority === authority &&
    optionData &&
    review.value.policyVersion === optionData.policyVersion
      ? review
      : null
  const scheduleRow =
    schedule?.authority === authority
      ? mode === 'index'
        ? !query.isPlaceholderData
          ? current?.list.data.find(
              (row) =>
                row.id === schedule.row.id &&
                row.revision === schedule.row.revision,
            )
          : undefined
        : detailData?.id === schedule.row.id &&
            detailData.revision === schedule.row.revision
          ? detailData
          : undefined
      : undefined
  const activeSchedule =
    schedule &&
    scheduleRow &&
    optionData?.policyVersion === schedule.policyVersion &&
    (schedule.action === 'schedule'
      ? scheduleRow.capabilities.canSchedule === true
      : scheduleRow.capabilities.canCancelSchedule === true)
      ? schedule
      : null
  const view: AnnouncementView<readonly AnnouncementManagementRow[]> =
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
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const validIdentity = () =>
    mounted.current &&
    authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) === identity
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['news', account] })
  const listSearch = () => validateAnnouncementManagementSearch(route.value)
  const backToManagement = () =>
    team
      ? navigate({
          to: '/workspace/$teamId/announcements/manage',
          params: { teamId: team },
          search: listSearch(),
        })
      : navigate({ to: '/announcements/manage', search: listSearch() })
  const startCreate = () => {
    if (!current?.opts.canCreate) return
    if (team)
      void navigate({
        to: '/workspace/$teamId/announcements/manage/create',
        params: { teamId: team },
        search: listSearch(),
      })
    else
      void navigate({
        to: '/announcements/manage/create',
        search: listSearch(),
      })
  }
  const [detailSelection, setDetailSelection] = useState<{
    authority: string
    id: string
    tab: AnnouncementManagementDetailTab
    readersPage: number
  } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const lastViewed = useRef<string | null>(null)
  const selectedId =
    mode === 'index' && detailSelection?.authority === authority
      ? detailSelection.id
      : null
  const selectedRow = query.isPlaceholderData
    ? undefined
    : current?.list.data.find(
        (row) => row.id === selectedId && row.capabilities.canDetail,
      )
  const viewDetail = useQuery({
    queryKey: [...prefix, 'view-dialog', selectedId],
    queryFn: ({ signal }) =>
      getAnnouncementManagementDetail(team, selectedId!, signal),
    ...queryOptions,
    enabled: enabled && !!selectedId && !!selectedRow,
    staleTime: 0,
  })
  const authorized = authorizedManagementDetail(
    selectedRow,
    viewDetail.isSuccess && !viewDetail.isError ? viewDetail.data : undefined,
    context,
  )
  const dialogView: AnnouncementView<AnnouncementManagementDetail> =
    !enabled || !selectedRow || accessDenied(viewDetail.error)
      ? { kind: 'unavailable' }
      : viewDetail.isError
        ? { kind: 'error' }
        : viewDetail.isFetching || !viewDetail.isSuccess
          ? { kind: 'loading' }
          : authorized
            ? { kind: 'ready', data: authorized }
            : { kind: 'unavailable' }
  const activeDetailTab =
    detailSelection?.authority === authority &&
    detailSelection.id === selectedId
      ? detailSelection.tab
      : 'overview'
  const admittedDelivery = Boolean(
    enabled &&
    selectedId &&
    activeDetailTab === 'delivery' &&
    dialogView.kind === 'ready' &&
    dialogView.data.capabilities.canViewDelivery,
  )
  const embeddedDelivery = useQuery({
    queryKey: [...prefix, 'view-dialog-delivery', selectedId],
    queryFn: ({ signal }) => getAnnouncementDelivery(team, selectedId!, signal),
    ...queryOptions,
    enabled: admittedDelivery,
    refetchInterval: 15000,
  })
  const deliveryView: AnnouncementView<AnnouncementDeliverySummary> =
    !admittedDelivery || accessDenied(embeddedDelivery.error)
      ? { kind: 'unavailable' }
      : embeddedDelivery.isError
        ? { kind: 'error' }
        : embeddedDelivery.isSuccess
          ? { kind: 'ready', data: embeddedDelivery.data }
          : { kind: 'loading' }
  const activeReadersPage =
    detailSelection?.authority === authority &&
    detailSelection.id === selectedId
      ? detailSelection.readersPage
      : 1
  const readersPageSize = 20
  const admittedReaders = Boolean(
    enabled &&
    selectedId &&
    activeDetailTab === 'readers' &&
    dialogView.kind === 'ready' &&
    dialogView.data.capabilities.canViewReaders === true,
  )
  const readers = useQuery({
    queryKey: [...prefix, 'view-dialog-readers', selectedId, activeReadersPage],
    queryFn: ({ signal }) =>
      getAnnouncementReaders(
        team,
        selectedId!,
        activeReadersPage,
        readersPageSize,
        signal,
      ),
    ...queryOptions,
    enabled: admittedReaders,
  })
  const readersView: AnnouncementView<AnnouncementReaderReceiptPage> =
    !admittedReaders || accessDenied(readers.error)
      ? { kind: 'unavailable' }
      : readers.isError
        ? { kind: 'error' }
        : readers.isSuccess && !readers.isFetching
          ? { kind: 'ready', data: readers.data }
          : { kind: 'loading' }
  const openDetail = (
    row: AnnouncementManagementRow,
    tab: AnnouncementManagementDetailTab = 'overview',
  ) => {
    if (
      !current ||
      query.isPlaceholderData ||
      !validIdentity() ||
      !isAnnouncementId(row.id) ||
      !row.capabilities.canDetail
    )
      return
    lastViewed.current = row.id
    setDetailSelection({ authority, id: row.id, tab, readersPage: 1 })
  }
  const returnFromDetail = (event: Event) => {
    event.preventDefault()
    const row = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[data-row-id]') ?? [],
    ).find(
      (element) =>
        element.dataset.rowId === lastViewed.current &&
        element.getClientRects().length > 0,
    )
    const target =
      row?.tabIndex === 0
        ? row
        : row?.querySelector<HTMLElement>('button:not(:disabled)')
    const focusTarget = target ?? listRef.current
    focusTarget?.focus({ preventScroll: true })
  }
  const openEdit = (row: AnnouncementManagementRow) => {
    if (
      !current ||
      query.isPlaceholderData ||
      !validIdentity() ||
      !isAnnouncementId(row.id) ||
      !row.capabilities.canEdit
    )
      return
    if (team)
      void navigate({
        to: '/workspace/$teamId/announcements/manage/$announcementId/edit',
        params: { teamId: team, announcementId: row.id },
        search: listSearch(),
      })
    else
      void navigate({
        to: '/announcements/manage/$announcementId/edit',
        params: { announcementId: row.id },
        search: listSearch(),
      })
  }
  const startReview = async (
    row: Pick<AnnouncementManagementRow, 'id' | 'revision'>,
    kind: AnnouncementMutationKind,
    version: number,
  ) => {
    if (!validIdentity() || (mode === 'index' && query.isPlaceholderData))
      return
    const value = await reviewAnnouncementMutation(team, row, version, kind)
    if (validIdentity()) setReview({ authority, value, proof: false })
  }
  const openSchedule = async (
    row: AnnouncementManagementRow,
    kind: AnnouncementScheduleAction = 'schedule',
  ) => {
    if (
      !optionData ||
      opts.isFetching ||
      !validIdentity() ||
      (mode === 'index' && (query.isPlaceholderData || query.isFetching)) ||
      (mode === 'edit' && detail.isFetching) ||
      (kind === 'schedule'
        ? row.capabilities.canSchedule !== true
        : row.capabilities.canCancelSchedule !== true)
    )
      return
    const pending = {
      authority,
      row,
      policyVersion: optionData.policyVersion,
      action: kind,
      proof: false,
    }
    if (kind === 'cancel-schedule') {
      const review = await reviewAnnouncementSchedule(
        team,
        row,
        pending.policyVersion,
        kind,
      )
      if (validIdentity()) setSchedule({ ...pending, review })
    } else setSchedule(pending)
  }
  const submitScheduleTime = async (input: AnnouncementScheduleInput) => {
    if (
      !activeSchedule ||
      activeSchedule.action !== 'schedule' ||
      !validIdentity()
    )
      return
    const current = activeSchedule
    const review = await reviewAnnouncementSchedule(
      team,
      current.row,
      current.policyVersion,
      'schedule',
      input,
    )
    if (validIdentity())
      setSchedule((state) =>
        state?.authority === current.authority &&
        state.row.id === current.row.id &&
        state.row.revision === current.row.revision
          ? { ...state, review, proof: false }
          : state,
      )
  }
  const save = async (
    reviewKind: 'draft' | 'publish' | 'schedule' = 'draft',
  ) => {
    if (
      !optionData ||
      !activeEdit ||
      editorConflict ||
      !validIdentity() ||
      opts.isFetching ||
      (mode === 'edit' && detail.isFetching)
    )
      return
    const row = activeEdit.row
    if (
      reviewKind !== 'draft' &&
      (row
        ? row.status !== 'draft' ||
          (reviewKind === 'publish'
            ? detailData?.capabilities.canPublish !== true
            : detailData?.capabilities.canSchedule !== true)
        : reviewKind === 'publish'
          ? !optionData.canPublish
          : optionData.canSchedule !== true)
    )
      return
    const saved =
      !row || dirty
        ? await saveAnnouncementDraft(
            team,
            activeEdit.draft,
            activeEdit.version,
            row,
          )
        : row
    if (!validIdentity()) return
    await refresh()
    if (!validIdentity()) return
    allowNavigation.current = true
    setEdit(null)
    try {
      if (reviewKind !== 'draft') {
        const search = { ...listSearch(), review: reviewKind }
        if (team)
          await navigate({
            to: '/workspace/$teamId/announcements/manage/$announcementId/edit',
            params: { teamId: team, announcementId: saved.id },
            search,
            replace: mode === 'create',
          })
        else
          await navigate({
            to: '/announcements/manage/$announcementId/edit',
            params: { announcementId: saved.id },
            search,
            replace: mode === 'create',
          })
      } else await backToManagement()
    } finally {
      allowNavigation.current = false
    }
  }
  // The URL's one-time review marker opens a dry-run only after fresh exact detail and options.
  const startedReview = useRef<string | null>(null)
  const reviewMarker = useEffectEvent(() => {
    if (mode !== 'edit' || !route.value.review) {
      startedReview.current = null
      return
    }
    if (
      !optionData ||
      !detailData ||
      opts.isFetching ||
      detail.isFetching ||
      action.busy ||
      !validIdentity()
    )
      return
    const key = `${authority}:${detailData.id}:${detailData.revision}:${optionData.policyVersion}:${route.value.review}`
    if (startedReview.current === key) return
    startedReview.current = key
    if (
      route.value.review === 'publish' &&
      detailData.capabilities.canPublish &&
      detailData.status === 'draft'
    ) {
      void action.run(async () => {
        try {
          await startReview(detailData, 'publish', optionData.policyVersion)
        } finally {
          if (validIdentity())
            route.update({ review: undefined }, { replace: true })
        }
      })
    } else if (
      route.value.review === 'schedule' &&
      detailData.capabilities.canSchedule === true &&
      detailData.status === 'draft'
    ) {
      void action.run(async () => {
        try {
          await openSchedule(detailData)
        } finally {
          if (validIdentity())
            route.update({ review: undefined }, { replace: true })
        }
      })
    } else route.update({ review: undefined }, { replace: true })
  })
  useEffect(() => {
    reviewMarker()
  }, [
    mode,
    route.value.review,
    optionData,
    detailData,
    opts.isFetching,
    detail.isFetching,
    action.busy,
    authority,
  ])
  return (
    <div className="space-y-3">
      {mode !== 'index' && activeEdit ? (
        <AnnouncementDraftEditor
          key={routeKey + ':' + timezone}
          mode={mode}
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
          canEdit={
            mode === 'create'
              ? !!optionData?.canCreate
              : !!detailData?.capabilities.canEdit
          }
          canPublish={
            !!(activeEdit.row
              ? detailData?.capabilities.canPublish
              : optionData?.canPublish)
          }
          canEmail={optionData?.canEmail === true}
          canSchedule={
            activeEdit.row
              ? detailData?.capabilities.canSchedule === true
              : optionData?.canSchedule === true
          }
          canCancelSchedule={
            detailData?.capabilities.canCancelSchedule === true
          }
          dirty={dirty}
          busy={
            action.busy ||
            opts.isFetching ||
            (mode === 'edit' && detail.isFetching)
          }
          conflict={editorConflict}
          onChange={(draft) => setEdit({ ...activeEdit, draft })}
          onSaveDraft={() => void action.run(() => save())}
          onReviewPublish={() => void action.run(() => save('publish'))}
          onReviewSchedule={() =>
            void action.run(() =>
              activeEdit.row &&
              (activeEdit.row.status === 'scheduled' ||
                activeEdit.row.status === 'schedule_failed')
                ? openSchedule(activeEdit.row)
                : save('schedule'),
            )
          }
          onReviewCancelSchedule={() =>
            void action.run(async () => {
              if (activeEdit.row)
                await openSchedule(activeEdit.row, 'cancel-schedule')
            })
          }
          onCancel={() => void backToManagement()}
          formatDate={date}
          timezone={timezone}
          publishedExpiresAt={activeEdit.row?.expires_at ?? null}
        />
      ) : mode === 'index' ? (
        <div ref={listRef} tabIndex={-1} className="outline-none">
          <AnnouncementManagementPanel
            view={view}
            filters={filters}
            onFilters={(next, replace = false) =>
              route.update(
                {
                  ...next,
                  status: next.status === 'all' ? undefined : next.status,
                  audience: next.audience === 'all' ? undefined : next.audience,
                  search: next.search || undefined,
                  page: undefined,
                },
                { replace },
              )
            }
            context={context}
            canCreate={
              !!current?.opts.canCreate &&
              !action.busy &&
              !query.isPlaceholderData
            }
            onCreate={startCreate}
            onDetail={openDetail}
            onEdit={openEdit}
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
            onSchedule={(row) => void action.run(() => openSchedule(row))}
            onCancelSchedule={(row) =>
              void action.run(() => openSchedule(row, 'cancel-schedule'))
            }
            scheduleAvailable={optionData?.canSchedule !== undefined}
            onDelivery={(row) => {
              if (
                query.isPlaceholderData ||
                !validIdentity() ||
                !row.capabilities.canViewDelivery
              )
                return
              if (row.capabilities.canDetail) openDetail(row, 'delivery')
              else setDeliverySelection({ authority, id: row.id })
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
        </div>
      ) : (
        <div className="space-y-4">
          <PageHeader
            back={
              <Button
                variant="text"
                size="sm"
                onClick={() => void backToManagement()}
              >
                <ArrowLeft aria-hidden className="size-4" />
                {t('Back to management', 'Kembali ke pengelolaan')}
              </Button>
            }
            title={
              mode === 'create'
                ? t('Create announcement', 'Buat pengumuman')
                : t('Edit announcement', 'Edit pengumuman')
            }
            description={
              editorPending
                ? t(
                    'Compose safe text/Markdown and review the audience before publishing.',
                    'Tulis teks/Markdown aman dan tinjau audiens sebelum diterbitkan.',
                  )
                : undefined
            }
          />
          {editorPending ? (
            <AnnouncementEditorLoadingAnatomy
              label={t('Loading announcement', 'Memuat pengumuman')}
            />
          ) : (
            <p
              role="status"
              className="rounded-lg border p-4 text-sm text-muted-foreground"
            >
              {editorUnavailable
                ? t('Announcement unavailable.', 'Pengumuman tidak tersedia.')
                : t(
                    'Could not load the announcement.',
                    'Gagal memuat pengumuman.',
                  )}
            </p>
          )}
          {(opts.isError || detail.isError) &&
            !accessDenied(opts.error) &&
            !accessDenied(detail.error) && (
              <Button
                variant="outline"
                onClick={() => {
                  void opts.refetch()
                  if (validId) void detail.refetch()
                }}
              >
                {t('Retry', 'Coba lagi')}
              </Button>
            )}
        </div>
      )}
      {selectedId && (
        <AnnouncementManagementDetailDialog
          view={dialogView}
          deliveryView={deliveryView}
          readersView={readersView}
          readersTeamId={team}
          readersPage={activeReadersPage}
          readersPageSize={readersPageSize}
          onReadersPage={(page) => {
            if (!admittedReaders || !Number.isSafeInteger(page) || page < 1)
              return
            setDetailSelection((current) =>
              current?.id === selectedId && current.authority === authority
                ? { ...current, readersPage: page }
                : current,
            )
          }}
          onReadersRetry={() => {
            if (admittedReaders) void readers.refetch()
          }}
          activeTab={activeDetailTab}
          onTabChange={(tab) => {
            if (
              dialogView.kind !== 'ready' ||
              (tab === 'delivery' &&
                !dialogView.data.capabilities.canViewDelivery) ||
              (tab === 'readers' &&
                dialogView.data.capabilities.canViewReaders !== true)
            )
              return
            setDetailSelection((current) =>
              current?.id === selectedId && current.authority === authority
                ? { ...current, tab }
                : current,
            )
          }}
          formatDate={date}
          onClose={() => setDetailSelection(null)}
          onCloseAutoFocus={returnFromDetail}
          onRetry={() => {
            void viewDetail.refetch()
          }}
        />
      )}
      <SettingsDiscardDialog
        open={blocker.status === 'blocked'}
        description={t(
          'Your announcement changes have not been saved.',
          'Perubahan pengumuman belum disimpan.',
        )}
        onKeepEditing={() => {
          if (blocker.status === 'blocked') blocker.reset()
        }}
        onDiscard={() => {
          setEdit(null)
          if (blocker.status === 'blocked') blocker.proceed()
        }}
      />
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
              <AnnouncementDeliverySummaryCard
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
      {activeSchedule && !activeSchedule.proof && (
        <AnnouncementScheduleDialog
          key={activeSchedule.row.id + ':' + activeSchedule.row.revision}
          row={activeSchedule.row}
          timezone={timezone}
          review={activeSchedule.review}
          busy={action.busy}
          onClose={() => setSchedule(null)}
          onReview={(input) => void action.run(() => submitScheduleTime(input))}
          onReset={() =>
            setSchedule((state) =>
              state ? { ...state, review: undefined, proof: false } : null,
            )
          }
          onVerify={() =>
            setSchedule((state) =>
              state?.review ? { ...state, proof: true } : state,
            )
          }
        />
      )}
      {activeSchedule?.proof && activeSchedule.review && (
        <AccessProofDialog
          accountId={account}
          title={
            activeSchedule.action === 'schedule'
              ? t('Schedule announcement', 'Jadwalkan pengumuman')
              : t('Cancel schedule', 'Batalkan jadwal')
          }
          description={t(
            'Verify identity to commit the reviewed change.',
            'Verifikasi identitas untuk menyimpan perubahan yang ditinjau.',
          )}
          summary={
            <div className="space-y-1 rounded-lg border p-3 text-sm">
              <p className="font-medium">{activeSchedule.row.title}</p>
              <p>{activeSchedule.row.audienceLabel}</p>
              <p>
                {new Intl.DateTimeFormat(language, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: activeSchedule.review.timezone,
                }).format(new Date(activeSchedule.review.scheduledAt))}{' '}
                · {activeSchedule.review.timezone}
              </p>
            </div>
          }
          actionLabel={t('Confirm', 'Konfirmasi')}
          destructive={activeSchedule.action === 'cancel-schedule'}
          authorityReady={
            !!activeSchedule &&
            !opts.isFetching &&
            (mode === 'index' ? !query.isFetching : !detail.isFetching)
          }
          onClose={() => setSchedule(null)}
          onCommit={async () => {
            if (!validIdentity() || !activeSchedule.review)
              throw new Error('Announcement access changed')
            await commitAnnouncementSchedule(team, activeSchedule.review)
            if (validIdentity()) {
              setSchedule(null)
              await refresh()
              if (mode !== 'index') {
                allowNavigation.current = true
                try {
                  await backToManagement()
                } finally {
                  allowNavigation.current = false
                }
              }
            }
          }}
          onError={() => {}}
        />
      )}
      <AnnouncementMutationReview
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
            !!activeReview &&
            !opts.isFetching &&
            (mode === 'index' ? !query.isFetching : !detail.isFetching)
          }
          onClose={() => setReview(null)}
          onCommit={async () => {
            if (!validIdentity()) throw new Error('Announcement access changed')
            await commitAnnouncementMutation(team, activeReview.value)
            if (validIdentity()) {
              setReview(null)
              await refresh()
              if (mode !== 'index') {
                allowNavigation.current = true
                try {
                  await backToManagement()
                } finally {
                  allowNavigation.current = false
                }
              }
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
export function AnnouncementManagementPage() {
  return <Management mode="index" />
}
export function AnnouncementCreatePage() {
  return <Management mode="create" />
}
export function AnnouncementEditPage() {
  const { announcementId } = useParams({ strict: false })
  return (
    <Management
      key={announcementId}
      mode="edit"
      announcementId={announcementId}
    />
  )
}
function WorkspaceManagement({ mode }: { mode: AnnouncementManagementMode }) {
  const { t } = useAuthLanguage()
  const { teamId, announcementId } = useParams({ strict: false }),
    list = useWorkspaceList(),
    membership =
      !list.isError && list.data
        ? eligibleWorkspace(list.data, teamId)
        : undefined
  // Membership is not a negative admission while its first read is pending.
  // Do not mount the scoped editor (or reveal a team) until that read settles.
  if (list.isPending)
    return (
      <PortalSessionPending
        label={t('Checking workspace access', 'Memeriksa akses ruang kerja')}
      />
    )
  return (
    <TeamContextShell
      teams={!list.isError ? (list.data ?? []) : []}
      membership={membership}
    >
      <Management
        key={`${teamId}:${mode}:${announcementId ?? ''}`}
        team={teamId ?? ''}
        teamName={membership?.name}
        eligible={!!membership}
        mode={mode}
        announcementId={announcementId}
      />
    </TeamContextShell>
  )
}
export function WorkspaceAnnouncementManagementPage() {
  return <WorkspaceManagement mode="index" />
}
export function WorkspaceAnnouncementCreatePage() {
  return <WorkspaceManagement mode="create" />
}
export function WorkspaceAnnouncementEditPage() {
  return <WorkspaceManagement mode="edit" />
}
