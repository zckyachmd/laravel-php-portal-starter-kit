import { useState } from 'react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { AnnouncementPolicyPanel } from '@/features/announcements/components/announcement-policy'
import {
  AnnouncementFeed,
  type AnnouncementFeedFilters,
} from '@/features/announcements/components/announcement-feed'
import { AnnouncementDashboardCard } from '@/features/announcements/components/announcement-dashboard-card'
import {
  AnnouncementManagementPanel,
  type AnnouncementManagementFilters,
} from '@/features/announcements/components/announcement-management'
import { AnnouncementDraftEditor } from '@/features/announcements/components/announcement-editor'
import {
  AnnouncementMutationReview,
  AnnouncementPolicyReview,
  AnnouncementDeliverySummaryCard,
} from '@/features/announcements/components/announcement-review'
import {
  announcementPolicyDefaults,
  type AnnouncementContext,
  type AnnouncementDraft,
  type AnnouncementManagementRow,
  type AnnouncementPolicy,
  type AnnouncementReaderDetail,
  type AnnouncementReview,
  type AnnouncementStatus,
} from '@/features/announcements/announcement-state'
const now = Date.parse('2026-12-30T10:00:00Z')
const published = '2026-12-29T05:15:00Z',
  expires = '2027-01-28T05:15:00Z'
const teamId = '01a2c600-0000-7000-8000-000000000001',
  otherId = '01a2c600-0000-7000-8000-000000000002'
const contextTeam: AnnouncementContext = {
  kind: 'team',
  teamId,
  teamName: 'Operations',
}
const contextGlobal: AnnouncementContext = {
  kind: 'console',
  teamsEnabled: false,
}
const delivery = { push: 'unavailable', email: 'off' } as const
const draftSeed: AnnouncementDraft = {
  scope_kind: 'teams',
  team_ids: [teamId, otherId],
  title: 'Q1 deployment freeze and change-control window',
  body_markdown:
    'A **change-control freeze** applies from Jan 2 through Jan 6.\n- Emergency fixes require explicit sign-off.\nChecklist: [Read the notice](https://example.test/notice).',
  pinned: false,
  expiry_days: 30,
}
const teams = [
  { id: teamId, name: 'Operations', active: true },
  { id: otherId, name: 'Engineering', active: true },
]
const baseItem = {
  excerpt: 'Please review the updated operational guidance.',
  published_at: published,
  updated_at: published,
  expires_at: expires,
  actorLabel: 'Maya Fixture',
  unread: true,
  canDetail: true,
  body_markdown:
    'Please review the **updated guidance**.\n> Follow the scheduled operational window.\nSee [the notice](https://example.test/notice).',
}
const readerItems: AnnouncementReaderDetail[] = [
  {
    ...baseItem,
    id: 'fixture-team',
    title: 'Year-end on-call rotation and escalation handoff',
    scope: { kind: 'team', teamId, label: 'Operations' },
    pinned: true,
  },
  {
    ...baseItem,
    id: 'fixture-global',
    title: 'Planned maintenance window for identity sign-in',
    scope: { kind: 'global' },
    pinned: false,
  },
  {
    ...baseItem,
    id: 'fixture-global2',
    title: 'Updated backup retention policy effective Jan 1',
    scope: { kind: 'global' },
    pinned: false,
  },
]
const rows: AnnouncementManagementRow[] = [
  {
    id: 'fixture-draft',
    title: draftSeed.title,
    status: 'draft',
    scope_kind: 'teams',
    audienceLabel: 'Operations, Engineering',
    updated_at: published,
    published_at: null,
    archived_at: null,
    revision: 1,
    publish_generation: 0,
    expiry_days: draftSeed.expiry_days,
    expires_at: null,
    updatedAfterPublish: false,
    capabilities: {
      canDetail: true,
      canEdit: true,
      canPublish: true,
      canArchive: false,
      canViewDelivery: false,
    },
  },
  ...readerItems.map((item) => ({
    id: item.id,
    title: item.title,
    status: 'published' as const,
    scope_kind:
      item.scope.kind === 'global' ? ('global' as const) : ('teams' as const),
    audienceLabel: item.scope.kind === 'global' ? 'Global' : item.scope.label,
    updated_at: item.updated_at,
    published_at: item.published_at,
    archived_at: null,
    revision: 1,
    publish_generation: 1 as const,
    expiry_days: 30,
    expires_at: item.expires_at,
    updatedAfterPublish: false,
    capabilities: {
      canDetail: true,
      canEdit: true,
      canPublish: false,
      canArchive: true,
      canViewDelivery: true,
    },
  })),
]
const format = (value: string) =>
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
export function AnnouncementSpecimen() {
  const [mode, setMode] = useState('settings'),
    [policy, setPolicy] = useState<AnnouncementPolicy>(
      announcementPolicyDefaults,
    ),
    [policyDraft, setPolicyDraft] = useState<AnnouncementPolicy | null>(null),
    [policyReview, setPolicyReview] = useState(false),
    [notice, setNotice] = useState(''),
    [limited, setLimited] = useState(false),
    [global, setGlobal] = useState(false),
    [ownEditor, setOwnEditor] = useState(false),
    [editorReadOnly, setEditorReadOnly] = useState(false),
    [draft, setDraft] = useState<AnnouncementDraft>(draftSeed),
    [original, setOriginal] = useState<AnnouncementDraft>(draftSeed),
    [status, setStatus] = useState<AnnouncementStatus>('draft'),
    [feedFilters, setFeedFilters] = useState<AnnouncementFeedFilters>({
      search: '',
      audience: 'all',
      unread: false,
    }),
    [tableFilters, setTableFilters] = useState<AnnouncementManagementFilters>({
      search: '',
      status: 'all',
      audience: 'all',
    }),
    [selected, setSelected] = useState<string | null>(null),
    [review, setReview] = useState<{
      kind: 'publish' | 'archive'
      data: AnnouncementReview
    } | null>(null),
    [marked, setMarked] = useState<string[]>([])
  const context = global ? contextGlobal : contextTeam
  const detail = readerItems.find((x) => x.id === selected)
  const filtered = readerItems
    .filter(
      (x) =>
        (!feedFilters.search ||
          x.title.toLowerCase().includes(feedFilters.search.toLowerCase())) &&
        (!feedFilters.unread || !marked.includes(x.id)) &&
        (feedFilters.audience === 'all' ||
          feedFilters.audience === x.scope.kind),
    )
    .map((x) => ({ ...x, unread: !marked.includes(x.id) }))
  const tableRows = rows.filter(
    (r) =>
      (!global || r.scope_kind === 'global') &&
      (!tableFilters.search ||
        r.title.toLowerCase().includes(tableFilters.search.toLowerCase())) &&
      (tableFilters.status === 'all' || r.status === tableFilters.status) &&
      (tableFilters.audience === 'all' ||
        (tableFilters.audience === 'global'
          ? r.audienceLabel === 'Global'
          : r.audienceLabel !== 'Global')),
  )
  const noticeOnly = () => {
    setNotice('Preview only: server verification and commit are not connected.')
    setReview(null)
    setPolicyReview(false)
  }
  const reviewRow = (
    kind: 'publish' | 'archive',
    row: AnnouncementManagementRow,
  ) =>
    setReview({
      kind,
      data: {
        id: row.id,
        revision: row.revision,
        publish_generation: row.publish_generation,
        title: row.title,
        audienceLabel: row.audienceLabel,
        eligibleAccounts: 42,
        pinned: false,
        pinnedUntil: null,
        notifyRecipients: false,
        notificationAccounts: kind === 'publish' ? 0 : null,
        expiresAt:
          kind === 'publish'
            ? new Date(now + row.expiry_days * 86400000).toISOString()
            : row.expires_at,
        delivery,
      },
    })
  const modeSwitch = (next: string) => {
    setMode(next)
    setNotice('')
  }
  const openRowEditor = (row: AnnouncementManagementRow, readonly: boolean) => {
    const item = readerItems.find((x) => x.id === row.id)
    const next: AnnouncementDraft = item
      ? ({
          scope_kind: item.scope.kind === 'global' ? 'global' : 'teams',
          team_ids: item.scope.kind === 'global' ? [] : [item.scope.teamId],
          title: item.title,
          body_markdown: item.body_markdown,
          pinned: item.pinned,
          expiry_days: row.expiry_days,
        } as AnnouncementDraft)
      : draftSeed
    setDraft(next)
    setOriginal(next)
    setStatus(row.status)
    setOwnEditor(false)
    setEditorReadOnly(readonly)
    setMode('editor')
  }
  return (
    <div className="min-w-0 space-y-4">
      <div className="rounded-lg border border-amber-600/30 bg-amber-500/5 p-3 text-sm">
        <p className="font-semibold">
          News foundation · development-only synthetic fixture
        </p>
        <p className="text-xs text-muted-foreground">
          No API, permission grants, publication, notification, or live data.
          Controls edit only this local specimen.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="outline"
            aria-pressed={limited}
            onClick={() => setLimited(!limited)}
          >
            {limited ? 'Unavailable / limited' : 'Authorized example'}
          </Button>
          <Button
            variant="outline"
            aria-pressed={global}
            onClick={() => {
              setGlobal(!global)
              setOwnEditor(false)
              setSelected(null)
              const next: AnnouncementDraft = !global
                ? { ...draftSeed, scope_kind: 'global', team_ids: [] }
                : draftSeed
              setDraft(next)
              setOriginal(next)
              setStatus('draft')
              setEditorReadOnly(false)
            }}
          >
            {global ? 'Teams OFF / global' : 'Team Workspace'}
          </Button>
          {!global && (
            <Button
              variant="outline"
              aria-pressed={ownEditor}
              onClick={() => {
                const next: AnnouncementDraft = {
                  ...draftSeed,
                  scope_kind: 'teams',
                  team_ids: [teamId],
                  title: 'Shift handoff checklist update',
                }
                setOwnEditor(true)
                setEditorReadOnly(false)
                setStatus('draft')
                setDraft(next)
                setOriginal(next)
                setMode('editor')
              }}
            >
              Own-team draft example
            </Button>
          )}
        </div>
        {notice && (
          <p role="status" className="mt-2 font-medium">
            {notice}
          </p>
        )}
      </div>
      <Tabs value={mode} onValueChange={modeSwitch}>
        <TabsList
          variant="line"
          className="w-full justify-start overflow-x-auto border-b"
        >
          {[
            'settings',
            'feed',
            'management',
            'editor',
            'dashboard',
            'delivery',
          ].map((v) => (
            <TabsTrigger key={v} value={v} className="min-h-11 capitalize">
              {v}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {mode === 'settings' && (
        <>
          <AnnouncementPolicyPanel
            view={{ kind: 'ready', data: policy }}
            draft={policyDraft}
            capabilities={{
              canView: true,
              canManage: !limited,
              canActivate: !limited,
            }}
            delivery={delivery}
            onChange={setPolicyDraft}
            onDiscard={() => setPolicyDraft(null)}
            onReview={() => setPolicyReview(true)}
          />
          <AnnouncementPolicyReview
            open={policyReview}
            current={policy}
            draft={policyDraft}
            canConfirm={!limited}
            onClose={() => setPolicyReview(false)}
            onVerify={noticeOnly}
          />
          <Button
            variant="text"
            onClick={() => {
              setPolicy({
                ...announcementPolicyDefaults,
                enabled: !policy.enabled,
              })
              setPolicyDraft(null)
            }}
          >
            Switch synthetic saved policy example (no write)
          </Button>
        </>
      )}
      {mode === 'feed' && (
        <AnnouncementFeed
          view={
            limited
              ? { kind: 'unavailable' }
              : { kind: 'ready', data: filtered }
          }
          detail={detail ? { kind: 'ready', data: detail } : null}
          selectedId={selected}
          context={context}
          now={now}
          filters={feedFilters}
          onFilters={setFeedFilters}
          onOpen={setSelected}
          onBack={() => setSelected(null)}
          formatDate={format}
          canMarkVisibleRead={!limited}
          onMarkVisibleRead={(ids) =>
            setMarked([...new Set([...marked, ...ids])])
          }
        />
      )}
      {mode === 'management' && (
        <AnnouncementManagementPanel
          view={
            limited
              ? { kind: 'unavailable' }
              : { kind: 'ready', data: tableRows }
          }
          filters={tableFilters}
          onFilters={setTableFilters}
          context={context}
          canCreate={!limited}
          onCreate={() => {
            setOwnEditor(false)
            setEditorReadOnly(false)
            setDraft(
              global
                ? { ...draftSeed, scope_kind: 'global', team_ids: [] }
                : draftSeed,
            )
            setOriginal(
              global
                ? { ...draftSeed, scope_kind: 'global', team_ids: [] }
                : draftSeed,
            )
            setStatus('draft')
            setMode('editor')
          }}
          onDetail={(r) => openRowEditor(r, true)}
          onEdit={(r) => openRowEditor(r, false)}
          onPublish={(r) => reviewRow('publish', r)}
          onArchive={(r) => reviewRow('archive', r)}
          onDelivery={() => setMode('delivery')}
          pagination={{
            page: 1,
            pageSize: 20,
            total: tableRows.length,
            onPageChange: () => {},
          }}
          formatDate={format}
        />
      )}
      {mode === 'editor' && (
        <AnnouncementDraftEditor
          timezone="Asia/Jakarta"
          draft={draft}
          original={original}
          context={
            global
              ? contextGlobal
              : ownEditor
                ? contextTeam
                : { kind: 'console', teamsEnabled: true }
          }
          status={status}
          teams={teams}
          canEdit={!limited && !editorReadOnly}
          canPublish={!limited && !editorReadOnly}
          dirty={JSON.stringify(draft) !== JSON.stringify(original)}
          onChange={setDraft}
          onSaveDraft={() => {
            setOriginal(draft)
            setNotice('Local preview draft staged. No server write.')
          }}
          onReviewPublish={() =>
            setReview({
              kind: 'publish',
              data: {
                id: 'fixture-draft',
                revision: 1,
                publish_generation: 0,
                title: draft.title,
                audienceLabel:
                  draft.scope_kind === 'global'
                    ? 'Global'
                    : teams
                        .filter((x) => draft.team_ids.includes(x.id))
                        .map((x) => x.name)
                        .join(', '),
                eligibleAccounts: 42,
                pinned: draft.pinned,
                pinnedUntil: draft.pinned_until ?? null,
                notifyRecipients: draft.notify_recipients === true,
                notificationAccounts: draft.notify_recipients ? 42 : 0,
                expiresAt: new Date(
                  now + draft.expiry_days * 86400000,
                ).toISOString(),
                delivery,
              },
            })
          }
          onCancel={() => setMode('management')}
          publishedExpiresAt={status === 'published' ? expires : null}
          formatDate={format}
        />
      )}
      {mode === 'dashboard' && (
        <AnnouncementDashboardCard
          view={
            limited
              ? { kind: 'unavailable' }
              : { kind: 'ready', data: readerItems }
          }
          context={context}
          now={now}
          formatDate={format}
          onOpen={(id) => {
            setSelected(id)
            setMode('feed')
          }}
          onViewAll={() => setMode('feed')}
        />
      )}
      {mode === 'delivery' && (
        <AnnouncementDeliverySummaryCard
          view={
            limited
              ? { kind: 'unavailable' }
              : {
                  kind: 'ready',
                  data: {
                    eligible: 24,
                    inboxCreated: 24,
                    queued: 0,
                    accepted: 8,
                    skipped: 12,
                    failed: 0,
                    unknown: 1,
                    pending: 3,
                  },
                }
          }
          onClose={() => setMode('management')}
        />
      )}
      {review && (
        <AnnouncementMutationReview
          open
          kind={review.kind}
          review={review.data}
          canConfirm={!limited}
          onClose={() => setReview(null)}
          onVerify={noticeOnly}
          formatDate={format}
        />
      )}
    </div>
  )
}
