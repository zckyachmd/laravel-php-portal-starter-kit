import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { validateTeamTabSearch } from '@/features/teams/team-tab-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { validateTeamOfferSearch } from '@/features/access-management/team-offer-filter-state'
import { Ban, Copy, Eye, Plus, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DataTable,
  DataTableOrder,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { useAuthLanguage } from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import {
  AccessToolbar,
  AccessLoadState,
} from '../access-management/components/access-presentation'
import { AccessProofDialog } from '../access-management/components/access-proof-dialog'
import { useAccessDate } from '../access-management/components/access-date'
import {
  AccessTargetSummary,
  OfferSummary,
} from '../access-management/components/offer-summary'
import { accessDenied } from '../access-management/api/use-access-list'
import type { InvitationTransport } from '../access-management/api/invitations-client'
import {
  joinEligibilitySummary,
  type JoinCondition,
  type JoinRuleGroup,
} from './eligibility'
import { JoinCodeForm } from './join-code-form'
import {
  createJoinCode,
  getJoinCodes,
  joinCodeStates,
  joinCodesKey,
  revokeJoinCode,
  rotateJoinCode,
  type CreateJoinCode,
  type JoinCodeRecord,
  type JoinCodeReceipt,
  type JoinCodeState,
} from './join-codes-client'

const statusLabels: Record<JoinCodeState, [string, string]> = {
  active: ['Active', 'Aktif'],
  exhausted: ['Exhausted', 'Habis'],
  expired: ['Expired', 'Kedaluwarsa'],
  revoked: ['Revoked', 'Dicabut'],
  invalidated: ['Invalidated', 'Tidak berlaku'],
}
type Action =
  | { kind: 'create' }
  | { kind: 'detail' | 'rotate' | 'revoke'; code: JoinCodeRecord }
  | { kind: 'issue-proof'; input: CreateJoinCode; roleName: string }
  | { kind: 'rotate-proof'; code: JoinCodeRecord }
  | { kind: 'revoke-proof'; code: JoinCodeRecord; reason: string }
function useEligibilityLabel() {
  const { t } = useAuthLanguage()
  return (record: JoinCodeRecord) =>
    joinEligibilitySummary(record.eligibility, {
      all: 'AND',
      any: 'OR',
      unrestricted: t('Verified email only', 'Hanya email terverifikasi'),
      subdomains: t('incl. subdomains', 'termasuk subdomain'),
    })
}
function CodeStatus({ state }: { state: JoinCodeState }) {
  const { t } = useAuthLanguage()
  return (
    <Badge
      variant="outline"
      className={
        state === 'active'
          ? 'bg-success-surface text-success'
          : state === 'revoked'
            ? 'bg-destructive/10 text-destructive'
            : ''
      }
    >
      {t(...statusLabels[state])}
    </Badge>
  )
}
function CodeFacts({
  code,
  teamName,
  reason,
}: {
  code: JoinCodeRecord
  teamName?: string
  reason?: string
}) {
  const { t } = useAuthLanguage()
  const format = useAccessDate()
  const labels: Record<JoinCondition['type'], string> = {
    exact_email: t('Exact email', 'Email persis'),
    domain: t('Domain', 'Domain'),
    local_prefix: t('Email prefix', 'Awalan email'),
    local_suffix: t('Email suffix', 'Akhiran email'),
    local_contains: t('Email contains', 'Email memuat'),
    email_pattern: t('Email pattern', 'Pola email'),
  }
  const matchLabel = (match: JoinRuleGroup['match']) =>
    match === 'all'
      ? t('Match all (AND)', 'Cocokkan semua (AND)')
      : t('Match any (OR)', 'Cocokkan salah satu (OR)')
  function conditions(group: JoinRuleGroup) {
    return (
      <ul className="space-y-2">
        {group.conditions.map((condition, i) => (
          <li key={i} className="min-w-0 text-sm">
            <span className="block text-xs text-muted-foreground">
              {labels[condition.type]}
            </span>
            <span className="block font-medium [overflow-wrap:anywhere]">
              {condition.value}
            </span>
            {condition.type === 'domain' && condition.include_subdomains && (
              <span className="text-xs text-muted-foreground">
                {t('Includes subdomains', 'Termasuk subdomain')}
              </span>
            )}
          </li>
        ))}
      </ul>
    )
  }
  const eligibility = code.eligibility
  const hasRules =
    eligibility.conditions.length > 0 || eligibility.groups.length > 0
  return (
    <OfferSummary
      identity={
        <p className="font-semibold [overflow-wrap:anywhere]">{code.name}</p>
      }
      facts={[
        ...(teamName ? [{ label: t('Team', 'Tim'), value: teamName }] : []),
        {
          label: t('Status', 'Status'),
          value: <CodeStatus state={code.state} />,
        },
        { label: t('Role', 'Peran'), value: code.role_name },
        { label: t('Expires', 'Kedaluwarsa'), value: format(code.expires_at) },
        {
          label: t('Joins used / limit', 'Bergabung / batas'),
          value: (
            <>
              {code.used_count} / {code.join_limit}
              <span className="block text-xs font-normal text-muted-foreground">
                {code.remaining} {t('remaining', 'tersisa')}
              </span>
            </>
          ),
        },
      ]}
    >
      <div className="space-y-3 min-w-0">
        {reason && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              {t('Reason', 'Alasan')}
            </p>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {reason}
            </p>
          </div>
        )}
        <div className="space-y-1">
          <p className="text-sm font-medium">{t('Eligibility', 'Kelayakan')}</p>
          <p className="text-xs text-muted-foreground">
            {t('Verified email required.', 'Email terverifikasi wajib.')}
          </p>
        </div>
        {hasRules && (
          <div className="rounded-md border p-3 space-y-3">
            <p className="text-xs font-semibold">
              {matchLabel(eligibility.match)}
            </p>
            {conditions(eligibility)}
            {eligibility.groups.map((group, i) => (
              <div
                key={i}
                className="min-w-0 rounded-md bg-muted/35 p-3 space-y-2"
              >
                <p className="text-xs font-semibold">
                  {t('Group', 'Grup')} {i + 1} · {matchLabel(group.match)}
                </p>
                {conditions(group)}
              </div>
            ))}
          </div>
        )}
      </div>
    </OfferSummary>
  )
}
function CodeReceipt({
  code,
  consume,
  onClose,
}: {
  code: JoinCodeRecord
  consume: () => string | null
  onClose: () => void
}) {
  const { t } = useAuthLanguage()
  const [visible, setVisible] = useState<string | null>(null),
    [copied, setCopied] = useState(false),
    [failure, setFailure] = useState(false)
  const retained = useRef<string | null>(null),
    busy = useRef(false),
    alive = useRef(true)
  const close = useCallback(() => {
    alive.current = false
    retained.current = null
    setVisible(null)
    onClose()
  }, [onClose])
  useEffect(() => {
    alive.current = true
    const hidden = () => {
      if (document.hidden) close()
    }
    const timeout = window.setTimeout(close, 60000)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', close)
    return () => {
      alive.current = false
      retained.current = null
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', close)
    }
  }, [close])
  const obtain = () => retained.current ?? (retained.current = consume())
  async function copy() {
    if (copied || busy.current) return
    const secret = obtain()
    if (!secret) {
      close()
      return
    }
    busy.current = true
    try {
      await navigator.clipboard.writeText(secret)
      if (alive.current) {
        setCopied(true)
        retained.current = null
        setVisible(null)
        setFailure(false)
      }
    } catch {
      if (alive.current) setFailure(true)
    } finally {
      busy.current = false
    }
  }
  function show() {
    const secret = obtain()
    if (secret && !copied) setVisible(secret)
    else close()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent size="standard" layout="scroll">
        <DialogHeader className="border-b px-5 py-4 pr-14">
          <DialogTitle>
            {t('Join code created', 'Kode bergabung dibuat')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Share privately with eligible recipients.',
              'Bagikan secara privat kepada penerima yang memenuhi syarat.',
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <p
            role="status"
            className="rounded-lg border bg-success-surface p-3 text-sm text-success"
          >
            {t(
              'Copy it now; the full code will not be shown again.',
              'Salin sekarang; kode lengkap tidak dapat ditampilkan kembali.',
            )}
          </p>
          <div className="space-y-2">
            <p className="text-sm font-medium">
              {t('Join code', 'Kode bergabung')}
            </p>
            <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border p-2">
              <span className="min-w-0 flex-1 break-all font-mono text-sm">
                {visible ?? '••••••••••••••••••••'}
              </span>
              <Button
                type="button"
                className="min-h-11"
                disabled={copied}
                onClick={() => void copy()}
              >
                <Copy aria-hidden />
                {copied ? t('Copied', 'Disalin') : t('Copy code', 'Salin kode')}
              </Button>
            </div>
            {!copied && !visible && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={show}
              >
                <Eye aria-hidden />
                {t('Show code', 'Tampilkan kode')}
              </Button>
            )}
            {failure && (
              <p role="alert" className="text-xs text-destructive">
                {t(
                  'Could not copy. Show and copy it manually before closing.',
                  'Tidak dapat menyalin. Tampilkan dan salin manual sebelum menutup.',
                )}
              </p>
            )}
          </div>
          <CodeFacts code={code} />
        </DialogBody>
        <DialogFooter layout="attached">
          <Button type="button" className="min-h-11" onClick={close}>
            {t('Done', 'Selesai')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
function ChangeDialog({
  action,
  onClose,
  onConfirm,
}: {
  action: { kind: 'rotate' | 'revoke' | 'detail'; code: JoinCodeRecord }
  onClose: () => void
  onConfirm: (action: Action) => void
}) {
  const { t } = useAuthLanguage()
  const [reason, setReason] = useState('')
  const { code, kind } = action
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size="lg"
        layout="scroll"
        showCloseButton={kind !== 'detail'}
      >
        <DialogHeader className="border-b px-5 py-4 pr-14">
          <DialogTitle>
            {kind === 'detail'
              ? t('Join code details', 'Detail kode bergabung')
              : kind === 'rotate'
                ? t('Rotate join code?', 'Ganti kode bergabung?')
                : t('Revoke join code?', 'Cabut kode bergabung?')}
          </DialogTitle>
          <DialogDescription>
            {kind === 'detail'
              ? t(
                  'Offered access, usage and eligibility.',
                  'Akses yang ditawarkan, penggunaan dan kelayakan.',
                )
              : kind === 'rotate'
                ? t(
                    'Replace the secret for this offer.',
                    'Ganti kode rahasia untuk penawaran ini.',
                  )
                : t(
                    'End future claims for this offer.',
                    'Akhiri klaim baru untuk penawaran ini.',
                  )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          {kind === 'detail' ? (
            <>
              <CodeFacts code={code} />
              <p className="text-xs text-muted-foreground">
                {t(
                  'The secret is only available on issuance or rotation.',
                  'Kode rahasia hanya tersedia saat pembuatan atau penggantian.',
                )}
              </p>
            </>
          ) : kind === 'rotate' ? (
            <>
              <p className="text-sm">
                {t(
                  'Create a new secret for the same offer. Previously shared codes and prepared reviews stop working.',
                  'Buat kode rahasia baru untuk penawaran yang sama. Kode lama dan peninjauan yang sudah disiapkan tidak lagi berlaku.',
                )}
              </p>
              <CodeFacts code={code} />
              <p className="text-xs text-muted-foreground">
                {t(
                  'Rotation does not reset usage or extend expiry.',
                  'Penggantian tidak mengatur ulang penggunaan atau memperpanjang kedaluwarsa.',
                )}
              </p>
            </>
          ) : (
            <>
              <CodeFacts code={code} />
              <p className="text-sm">
                {t(
                  'New claims and pending reviews can no longer join. Existing accepted memberships stay unchanged.',
                  'Klaim baru dan peninjauan tertunda tidak dapat bergabung. Keanggotaan yang sudah diterima tetap sama.',
                )}
              </p>
              <div className="space-y-2">
                <Label htmlFor="join-revoke-reason">
                  {t('Reason', 'Alasan')}
                </Label>
                <Input
                  id="join-revoke-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground">
                  {t('Required for audit.', 'Wajib untuk audit.')}
                </p>
              </div>
            </>
          )}
        </DialogBody>
        <DialogFooter layout="attached">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onClose}
          >
            {kind === 'detail' ? t('Close', 'Tutup') : t('Cancel', 'Batal')}
          </Button>
          {kind === 'rotate' && (
            <Button
              type="button"
              className="min-h-11"
              onClick={() => onConfirm({ kind: 'rotate-proof', code })}
            >
              {t('Rotate', 'Ganti')}
            </Button>
          )}
          {kind === 'revoke' && (
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={!reason.trim()}
              onClick={() =>
                onConfirm({ kind: 'revoke-proof', code, reason: reason.trim() })
              }
            >
              {t('Revoke code', 'Cabut kode')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export function JoinCodesPanel({
  accountId,
  teamId,
  teamName,
  transport,
  modeSelect,
  authority,
}: {
  accountId: string
  teamId: string
  teamName: string
  transport: InvitationTransport
  modeSelect?: ReactNode
  authority: boolean
}) {
  const { t, language } = useAuthLanguage(),
    format = useAccessDate(),
    summary = useEligibilityLabel(),
    qc = useQueryClient()
  const { value: route, update } = usePageRouteState(validateTeamTabSearch)
  const settings = validateTeamOfferSearch(route)
  const search = settings.joinQ ?? ''
  const state: JoinCodeState | 'all' = settings.joinStatus ?? 'all'
  const sort = settings.joinSort ?? 'name'
  const direction = settings.joinDirection ?? 'asc'
  const page = settings.joinPage ?? 1
  const updateFilters = useCallback(
    (patch: Record<string, unknown>, replace = false) =>
      update({ ...patch, tab: 'invitations', inviteMode: 'join' }, { replace }),
    [update],
  )
  const [action, setAction] = useState<Action | null>(null),
    [result, setResult] = useState<JoinCodeRecord | null>(null),
    [notice, setNotice] = useState<'ambiguous' | 'revoked' | null>(null)
  const secret = useRef<string | null>(null),
    alive = useRef(false),
    active = useRef<Action | null>(null)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      secret.current = null
      active.current = null
    }
  }, [])
  const key = joinCodesKey(accountId, teamId, transport)
  const q = useFilteredQuery({
    filterScope: [accountId, teamId, transport, 'join-codes'],
    queryKey: [...key, 'list', { search, state, sort, direction, page }],
    queryFn: ({ signal }) =>
      getJoinCodes(
        teamId,
        transport,
        { search, state, sort, direction, page },
        signal,
      ),
    enabled: authority,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  useEffect(() => {
    if (q.isSuccess && !q.isFetching && q.data.page !== page) {
      updateFilters({ joinPage: q.data.page }, true)
    }
  }, [q.isSuccess, q.isFetching, q.data?.page, search, page, updateFilters])
  const denied = !authority || accessDenied(q.error)
  const fresh = !denied && q.isSuccess && !q.isFetching
  const createAllowed = fresh && q.data.can_create
  const refresh = () => void qc.invalidateQueries({ queryKey: key })
  const closeReceipt = useCallback(() => {
    secret.current = null
    setResult(null)
  }, [])
  const consume = useCallback(() => {
    const value = secret.current
    secret.current = null
    return value
  }, [])
  const open = (next: Action | null) => {
    active.current = next
    setAction(next)
    setNotice(null)
  }
  useEffect(() => {
    if (!denied) return
    secret.current = null
    active.current = null
    queueMicrotask(() => {
      if (alive.current) {
        setAction(null)
        setResult(null)
      }
    })
  }, [denied])
  function receipt(value: JoinCodeReceipt, current: Action) {
    if (!alive.current || active.current !== current) return
    secret.current = value.manual_code
    open(null)
    setResult(value.join_code)
    refresh()
  }
  function proofError(error: unknown) {
    if (
      error instanceof ApiHttpError &&
      [401, 403, 409, 404, 410].includes(error.status)
    ) {
      open(null)
      refresh()
    } else if (!(error instanceof ApiHttpError)) {
      open(null)
      setNotice('ambiguous')
      refresh()
    }
  }
  const columns: DataColumn<JoinCodeRecord>[] = [
    {
      id: 'name',
      skeleton: 'title',
      label: t('Code name', 'Nama kode'),
      required: true,
      sortable: true,
      cell: (r) => (
        <div className="min-w-0">
          <p className="break-words font-medium">{r.name}</p>
          <p className="text-xs text-muted-foreground">{r.role_name}</p>
        </div>
      ),
    },
    {
      id: 'eligibility',
      label: t('Eligibility', 'Kelayakan'),
      cell: (r) => (
        <span className="break-words whitespace-normal">{summary(r)}</span>
      ),
    },
    {
      id: 'joins',
      skeleton: 'title',
      label: t('Joins', 'Bergabung'),
      cell: (r) => (
        <div>
          <p className="font-medium tabular-nums">
            {r.used_count} / {r.join_limit}
          </p>
          <p className="text-xs text-muted-foreground">
            {r.remaining} {t('left', 'tersisa')}
          </p>
        </div>
      ),
    },
    {
      id: 'expires',
      skeleton: 'date',
      label: t('Expires', 'Kedaluwarsa'),
      sortable: true,
      cell: (r) => <time dateTime={r.expires_at}>{format(r.expires_at)}</time>,
    },
    {
      id: 'state',
      skeleton: 'badge',
      label: t('Status', 'Status'),
      cell: (r) => <CodeStatus state={r.state} />,
    },
  ]
  const actions: DataRowAction<JoinCodeRecord>[] = [
    {
      label: t('View details', 'Lihat detail'),
      icon: Eye,
      onSelect: (code) => open({ kind: 'detail', code }),
    },
    {
      label: t('Rotate code', 'Ganti kode'),
      icon: RefreshCw,
      available: (code) => fresh && code.can_rotate,
      onSelect: (code) => open({ kind: 'rotate', code }),
    },
    {
      label: t('Revoke code', 'Cabut kode'),
      icon: Ban,
      destructive: true,
      available: (code) => fresh && code.can_revoke,
      onSelect: (code) => open({ kind: 'revoke', code }),
    },
  ]
  function sortBy(id: string, next: 'asc' | 'desc') {
    if (id === 'name' || id === 'expires') {
      updateFilters({ joinSort: id, joinDirection: next, joinPage: undefined })
    }
  }
  const proof =
    action?.kind === 'issue-proof' ||
    action?.kind === 'rotate-proof' ||
    action?.kind === 'revoke-proof'
      ? action
      : null
  return (
    <section className="min-w-0 space-y-3">
      <AccessToolbar
        search={search}
        onSearch={(value) => {
          updateFilters(
            { joinQ: value.slice(0, 100), joinPage: undefined },
            true,
          )
        }}
        placeholder={t('Search join codes…', 'Cari kode bergabung…')}
        filters={[
          {
            label: t('Status', 'Status'),
            value: state,
            options: [
              { value: 'all', label: t('All statuses', 'Semua status') },
              ...joinCodeStates.map((key) => ({
                value: key,
                label: t(...statusLabels[key]),
              })),
            ],
            onChange: (value) => {
              if (
                value === 'all' ||
                joinCodeStates.some((key) => key === value)
              ) {
                updateFilters({
                  joinStatus: value === 'all' ? undefined : value,
                  joinPage: undefined,
                })
              }
            },
          },
        ]}
        order={
          <DataTableOrder
            locale={language}
            columns={columns}
            columnId={sort}
            direction={direction}
            label={t('Sort join codes', 'Urutkan kode bergabung')}
            ascendingLabel={t('Ascending', 'Menaik')}
            descendingLabel={t('Descending', 'Menurun')}
            compact
            onSelect={sortBy}
          />
        }
        canClear={!!search || state !== 'all'}
        onClear={() => {
          updateFilters({
            joinQ: undefined,
            joinStatus: undefined,
            joinPage: undefined,
          })
        }}
        actions={
          <>
            {modeSelect}
            <Button
              size="sm"
              className="min-h-(--portal-control-height-sm) flex-1 whitespace-nowrap sm:flex-none"
              disabled={!createAllowed}
              onClick={() => open({ kind: 'create' })}
            >
              <Plus aria-hidden />
              {t('Create code', 'Buat kode')}
            </Button>
          </>
        }
      />
      {notice && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {notice === 'revoked'
            ? t('Join code revoked.', 'Kode bergabung dicabut.')
            : t(
                'The result could not be confirmed. Refresh the list before trying again.',
                'Hasil tidak dapat dikonfirmasi. Muat ulang daftar sebelum mencoba lagi.',
              )}
        </p>
      )}
      <AccessLoadState
        loading={false}
        error={accessDenied(q.error) ? q.error : null}
        onRetry={() => void q.refetch()}
      >
        <DataTable
          rows={denied ? [] : (q.data?.items ?? [])}
          rowId={(r) => r.id}
          rowLabel={(r) => r.name}
          columns={columns}
          hiddenColumns={[]}
          actions={actions}
          locale={language}
          loading={q.isPending}
          refreshing={q.isFetching}
          error={q.isError}
          onRetry={() => void q.refetch()}
          emptyTitle={t('No join codes', 'Belum ada kode bergabung')}
          emptyDescription={t(
            'Created join codes will appear here.',
            'Kode bergabung yang dibuat akan muncul di sini.',
          )}
          compactMobile={{
            skeletonSummary: ['badge'],
            identity: (r) => (
              <div className="min-w-0 text-left">
                <p className="break-words font-medium">{r.name}</p>
                <p className="break-words text-xs text-muted-foreground">
                  {r.role_name} · {summary(r)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {r.used_count} / {r.join_limit} {t('used', 'digunakan')} ·{' '}
                  {r.remaining} {t('left', 'tersisa')}
                </p>
              </div>
            ),
            summary: (r) => (
              <>
                <CodeStatus state={r.state} />
                <time>{format(r.expires_at)}</time>
              </>
            ),
            summaryColumnIds: ['state', 'expires', 'eligibility', 'joins'],
            orderInToolbar: true,
            sortLabel: t('Sort join codes', 'Urutkan kode bergabung'),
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
            page: q.data?.page ?? page,
            pageSize: q.data?.per_page ?? 20,
            total: q.data?.total ?? 0,
            onPageChange: (joinPage) => updateFilters({ joinPage }),
          }}
        />
      </AccessLoadState>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck aria-hidden className="size-4 shrink-0" />
        {t(
          'One ordinary team role per code. Only eligible verified accounts can join.',
          'Satu peran tim biasa per kode. Hanya akun terverifikasi yang memenuhi syarat dapat bergabung.',
        )}
      </p>
      {!denied && action?.kind === 'create' && (
        <JoinCodeForm
          accountId={accountId}
          teamId={teamId}
          teamName={teamName}
          transport={transport}
          authorityReady={createAllowed}
          onClose={() => open(null)}
          onConfirm={(input, roleName) =>
            open({ kind: 'issue-proof', input, roleName })
          }
        />
      )}
      {!denied &&
        action &&
        (action.kind === 'detail' ||
          action.kind === 'rotate' ||
          action.kind === 'revoke') && (
          <ChangeDialog
            key={action.kind + action.code.id}
            action={action}
            onClose={() => open(null)}
            onConfirm={open}
          />
        )}
      {!denied && proof && (
        <AccessProofDialog
          accountId={accountId}
          authorityReady={
            proof.kind === 'issue-proof'
              ? createAllowed
              : fresh &&
                (proof.kind === 'rotate-proof'
                  ? proof.code.can_rotate
                  : proof.code.can_revoke)
          }
          title={
            proof.kind === 'issue-proof'
              ? t('Confirm join code', 'Konfirmasi kode bergabung')
              : proof.kind === 'rotate-proof'
                ? t('Rotate join code', 'Ganti kode bergabung')
                : t('Revoke join code', 'Cabut kode bergabung')
          }
          description={
            proof.kind === 'issue-proof'
              ? t(
                  'Review the join code and its exact team before creating.',
                  'Tinjau kode bergabung dan timnya sebelum membuat.',
                )
              : t(
                  'Confirm the selected offer.',
                  'Konfirmasi penawaran yang dipilih.',
                )
          }
          summary={
            proof.kind === 'issue-proof' ? (
              <AccessTargetSummary
                target={{
                  label: t('Join code', 'Kode bergabung'),
                  name: proof.input.name,
                }}
                facts={[
                  { label: t('Team', 'Tim'), value: teamName },
                  { label: t('Role', 'Peran'), value: proof.roleName },
                  {
                    label: t('Join limit', 'Batas bergabung'),
                    value: proof.input.join_limit,
                  },
                  {
                    label: t('Expires', 'Kedaluwarsa'),
                    value: format(proof.input.expires_at),
                  },
                ]}
              />
            ) : (
              <CodeFacts
                code={proof.code}
                teamName={teamName}
                reason={
                  proof.kind === 'revoke-proof' ? proof.reason : undefined
                }
              />
            )
          }
          actionLabel={
            proof.kind === 'issue-proof'
              ? t('Verify and create', 'Verifikasi dan buat')
              : proof.kind === 'rotate-proof'
                ? t('Verify and rotate', 'Verifikasi dan ganti')
                : t('Verify and revoke', 'Verifikasi dan cabut')
          }
          destructive={proof.kind === 'revoke-proof'}
          onClose={() => open(null)}
          onError={proofError}
          onCommit={async () => {
            if (!fresh || active.current !== proof) throw new ApiHttpError(403)
            if (proof.kind === 'issue-proof') {
              if (!createAllowed) throw new ApiHttpError(403)
              receipt(
                await createJoinCode(teamId, transport, proof.input),
                proof,
              )
            } else if (proof.kind === 'rotate-proof')
              receipt(
                await rotateJoinCode(teamId, transport, proof.code),
                proof,
              )
            else {
              await revokeJoinCode(teamId, transport, proof.code, proof.reason)
              if (alive.current && active.current === proof) {
                open(null)
                setNotice('revoked')
                refresh()
              }
            }
          }}
        />
      )}
      {!denied && result && (
        <CodeReceipt code={result} consume={consume} onClose={closeReceipt} />
      )}
    </section>
  )
}
