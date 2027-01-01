import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useEffect, useState, useRef } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select'
import type { ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { DateField } from '@/components/shared/date-field'
import { useIsMobile } from '@/hooks/use-mobile'
import { useAuthLanguage } from '@/features/auth'
import { useAccountPreferences } from '@/features/account/api/account-queries'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import type { InvitationTransport } from '../access-management/api/invitations-client'
import {
  countJoinConditions,
  emptyEligibility,
  joinRuleTypes,
  normalizeJoinEligibility,
  testJoinEmail,
  validateJoinEligibility,
  type JoinCondition,
  type JoinEligibility,
  type JoinRuleGroup,
  type RuleType,
  type MatchMode,
} from './eligibility'
import { joinExpiryInstant, joinExpiryWall, validJoinExpiry } from './expiry'
import {
  getJoinCodeRoles,
  joinCodesKey,
  type CreateJoinCode,
  type JoinCodeRole,
} from './join-codes-client'

const ruleLabels: Record<RuleType, [string, string]> = {
  exact_email: ['Exact email', 'Email tepat'],
  domain: ['Email domain', 'Domain email'],
  local_prefix: ['Local-part starts with', 'Bagian lokal diawali'],
  local_suffix: ['Local-part ends with', 'Bagian lokal diakhiri'],
  local_contains: ['Local-part contains', 'Bagian lokal memuat'],
  email_pattern: ['Email pattern', 'Pola email'],
}
function newCondition(type: RuleType = 'domain'): JoinCondition {
  return type === 'domain'
    ? { type, value: '', include_subdomains: false }
    : { type, value: '' }
}
function RuleRows({
  group,
  id,
  onChange,
  count,
  interaction,
  trailing,
  heading,
  removeGroup,
}: {
  group: JoinRuleGroup
  id: string
  onChange: (value: JoinRuleGroup) => void
  count: number
  interaction: boolean
  trailing?: ReactNode
  heading: string
  removeGroup?: ReactNode
}) {
  const { t } = useAuthLanguage()
  function setCondition(index: number, value: JoinCondition) {
    onChange({
      ...group,
      conditions: group.conditions.map((item, i) =>
        i === index ? value : item,
      ),
    })
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 text-sm font-medium">{heading}</p>
        <div className="flex shrink-0 items-center gap-2">
          <ToggleGroup
            type="single"
            value={group.match}
            variant="outline"
            spacing={0}
            aria-label={
              heading + ' · ' + t('Match conditions', 'Kecocokan kondisi')
            }
            disabled={!interaction}
            onValueChange={(value) => {
              if (value === 'all' || value === 'any')
                onChange({ ...group, match: value as MatchMode })
            }}
          >
            <ToggleGroupItem
              value="all"
              aria-label={t('Match all (AND)', 'Cocok semua (AND)')}
              className="min-h-11 min-w-14 sm:min-h-9"
            >
              AND
            </ToggleGroupItem>
            <ToggleGroupItem
              value="any"
              aria-label={t('Match any (OR)', 'Cocok salah satu (OR)')}
              className="min-h-11 min-w-14 sm:min-h-9"
            >
              OR
            </ToggleGroupItem>
          </ToggleGroup>
          {removeGroup}
        </div>
      </div>
      {group.conditions.map((condition, index) => (
        <div key={index} className="space-y-2">
          {index > 0 && (
            <p className="text-center text-xs font-semibold text-muted-foreground">
              {group.match === 'all' ? 'AND' : 'OR'}
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] sm:items-center">
            <Select
              value={condition.type}
              disabled={!interaction}
              onValueChange={(value) => {
                if (joinRuleTypes.some((type) => type === value))
                  setCondition(index, newCondition(value as RuleType))
              }}
            >
              <SelectTrigger
                id={id + '-type-' + index}
                aria-label={
                  t('Condition type', 'Jenis kondisi') + ' ' + (index + 1)
                }
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {joinRuleTypes.map((type) => (
                  <SelectItem key={type} value={type}>
                    {t(...ruleLabels[type])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex min-w-0 items-center gap-2">
              <Input
                id={id + '-value-' + index}
                aria-label={
                  t('Condition value', 'Nilai kondisi') + ' ' + (index + 1)
                }
                value={condition.value}
                maxLength={254}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(event) =>
                  setCondition(index, {
                    ...condition,
                    value: event.target.value,
                  })
                }
                disabled={!interaction}
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                variant="ghost"
                className="size-11 shrink-0 sm:size-9"
                aria-label={t('Remove condition', 'Hapus kondisi')}
                disabled={!interaction}
                onClick={() =>
                  onChange({
                    ...group,
                    conditions: group.conditions.filter((_, i) => i !== index),
                  })
                }
              >
                <X aria-hidden />
              </Button>
            </div>
          </div>
          {condition.type === 'domain' && (
            <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
              <Checkbox
                checked={condition.include_subdomains}
                disabled={!interaction}
                onCheckedChange={(checked) =>
                  setCondition(index, {
                    ...condition,
                    include_subdomains: checked === true,
                  })
                }
              />
              {t('Include subdomains', 'Sertakan subdomain')}
            </label>
          )}
          {condition.type === 'email_pattern' && (
            <p className="text-xs text-muted-foreground">
              {t(
                'Use one * before @ with an exact domain.',
                'Gunakan satu * sebelum @ dengan domain tepat.',
              )}
            </p>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!interaction || count >= 6}
          onClick={() =>
            onChange({
              ...group,
              conditions: [...group.conditions, newCondition()],
            })
          }
        >
          <Plus aria-hidden />
          {t('Add condition', 'Tambah kondisi')}
        </Button>
        {trailing}
      </div>
    </div>
  )
}
export function JoinCodeForm({
  accountId,
  teamId,
  teamName,
  transport,
  authorityReady,
  onClose,
  onConfirm,
}: {
  accountId: string
  teamId: string
  teamName: string
  transport: InvitationTransport
  authorityReady: boolean
  onClose: () => void
  onConfirm: (value: CreateJoinCode, roleName: string) => void
}) {
  const { t } = useAuthLanguage(),
    mobile = useIsMobile()
  const [name, setName] = useState(''),
    [limit, setLimit] = useState('1'),
    [rules, setRules] = useState<JoinEligibility>(emptyEligibility),
    [testEmail, setTestEmail] = useState(''),
    [expiry, setExpiry] = useState<string | null>(null),
    [role, setRole] = useState<JoinCodeRole | null>(null),
    [search, setSearch] = useState('')
  const formHeader = useRef<HTMLDivElement>(null)
  const [initialNow] = useState(Date.now)
  const [now, setNow] = useState(initialNow)
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const prefs = useAccountPreferences(accountId),
    descriptor = useApplicationDescriptor()
  const zone = descriptor.isSuccess
    ? descriptor.data.timezone_locked
      ? descriptor.data.default_timezone
      : prefs.isSuccess
        ? prefs.data.timezone
        : undefined
    : undefined
  const effectiveExpiry =
    expiry ??
    (zone ? joinExpiryWall(new Date(initialNow + 24 * 3600000), zone) : '')
  const utcExpiry = zone ? joinExpiryInstant(effectiveExpiry, zone) : null
  const roles = useFilteredQuery({
    filterScope: [accountId, teamId, transport, 'join-code-roles'],
    queryKey: [...joinCodesKey(accountId, teamId, transport), 'roles', search],
    queryFn: ({ signal }) =>
      getJoinCodeRoles(teamId, transport, search, signal),
    enabled: authorityReady,
    gcTime: 0,
    retry: false,
    staleTime: 0,
  })
  const count = countJoinConditions(rules),
    joinLimit = Number(limit),
    validLimit =
      /^\d+$/.test(limit) &&
      Number.isInteger(joinLimit) &&
      joinLimit >= 1 &&
      joinLimit <= 100
  const error = validateJoinEligibility(rules, validLimit ? joinLimit : 1)
  const test = validLimit ? testJoinEmail(rules, joinLimit, testEmail) : null
  const ready =
    authorityReady &&
    zone &&
    name.trim() &&
    name.trim().length <= 100 &&
    validLimit &&
    !error &&
    role &&
    roles.isSuccess &&
    !roles.isFetching &&
    validJoinExpiry(utcExpiry, now)
  const errorMessage =
    error === 'local_requires_domain'
      ? t(
          'Each reusable local-part rule needs a domain in the same AND branch.',
          'Setiap aturan bagian lokal yang dapat digunakan ulang memerlukan domain di cabang AND yang sama.',
        )
      : error === 'unrestricted_reuse'
        ? t(
            'Add an eligibility restriction for more than one join.',
            'Tambahkan pembatas kelayakan jika lebih dari satu pengguna dapat bergabung.',
          )
        : error === 'empty_group'
          ? t(
              'Add a condition to every group.',
              'Tambahkan kondisi pada setiap grup.',
            )
          : error === 'limit'
            ? t(
                'Use at most six conditions and three groups.',
                'Gunakan maksimal enam kondisi dan tiga grup.',
              )
            : error
              ? t(
                  'Complete every condition with a valid value.',
                  'Lengkapi setiap kondisi dengan nilai valid.',
                )
              : null
  function submit() {
    const submittedAt = Date.now()
    setNow(submittedAt)
    if (
      !ready ||
      !role ||
      !utcExpiry ||
      !validJoinExpiry(utcExpiry, submittedAt)
    )
      return
    onConfirm(
      {
        name: name.trim(),
        role_id: role.id,
        role_definition_version: role.version,
        expires_at: utcExpiry,
        join_limit: joinLimit,
        eligibility: normalizeJoinEligibility(rules),
      },
      role.name,
    )
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size={mobile ? 'full' : 'xl'}
        layout="scroll"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          formHeader.current?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader
          ref={formHeader}
          tabIndex={-1}
          className="shrink-0 border-b px-4 py-4 pr-14 outline-none sm:px-5"
        >
          <DialogTitle>
            {t('Create join code', 'Buat kode bergabung')}
          </DialogTitle>
          <DialogDescription>
            {teamName} · {t('Team membership', 'Keanggotaan tim')}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="join-code-name">{t('Name', 'Nama')}</Label>
              <Input
                id="join-code-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                disabled={!authorityReady}
              />
            </div>
            <SearchableOptionSelect
              label={t('Team role', 'Peran tim')}
              value={role?.id ?? ''}
              options={(roles.data ?? []).map((r) => ({
                value: r.id,
                label: r.name,
              }))}
              onChange={(id) =>
                setRole(roles.data?.find((r) => r.id === id) ?? null)
              }
              allowClear={false}
              disabled={!authorityReady || roles.isError}
              remoteSearch={{
                onQueryChange: setSearch,
                pending: roles.isFetching,
                selectedOption: role
                  ? { value: role.id, label: role.name }
                  : undefined,
                loadingLabel: t('Loading roles…', 'Memuat peran…'),
              }}
              messages={{
                select: t('Choose role', 'Pilih peran'),
                search: t('Search roles…', 'Cari peran…'),
                clear: t('Clear', 'Hapus'),
                clearSearch: t('Clear search', 'Hapus pencarian'),
                current: t('Current selection', 'Pilihan saat ini'),
                empty: t(
                  'No eligible roles.',
                  'Tidak ada peran yang memenuhi syarat.',
                ),
                count: (n) => String(n),
                close: t('Close', 'Tutup'),
              }}
            />
            <div className="min-w-0 min-[360px]:col-span-2 sm:col-span-1">
              <DateField
                label={t('Expires', 'Kedaluwarsa')}
                kind="datetime-local"
                value={effectiveExpiry}
                onChange={(value) => {
                  setNow(Date.now())
                  setExpiry(value)
                }}
                timezone={zone}
                min={zone ? joinExpiryWall(new Date(now), zone) : undefined}
                max={
                  zone
                    ? joinExpiryWall(new Date(now + 168 * 3600000), zone)
                    : undefined
                }
                disabled={!zone || !authorityReady}
              />
            </div>
            <div className="min-w-0 space-y-2 min-[360px]:col-span-2 sm:col-span-1">
              <Label htmlFor="join-code-limit">
                {t('Join limit', 'Batas bergabung')}
              </Label>
              <Input
                id="join-code-limit"
                inputMode="numeric"
                type="text"
                value={limit}
                onChange={(event) => setLimit(event.target.value.slice(0, 3))}
                aria-invalid={limit !== '' && !validLimit}
                disabled={!authorityReady}
              />
              <p className="text-xs text-muted-foreground">
                {t('1–100 accounts', '1–100 akun')}
              </p>
            </div>
          </div>
          {roles.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t(
                'Could not load eligible roles.',
                'Peran yang memenuhi syarat tidak dapat dimuat.',
              )}
            </p>
          )}
          <section className="space-y-3 border-t pt-3">
            <h3 className="text-sm font-semibold">
              {t('Verified email · required', 'Email terverifikasi · wajib')}
            </h3>
            <p className="text-xs text-muted-foreground">
              {t(
                'Match all (AND) or any (OR) conditions. Groups can use a different match rule.',
                'Cocokkan semua (AND) atau salah satu (OR) kondisi. Grup dapat menggunakan aturan berbeda.',
              )}
            </p>
            <RuleRows
              group={rules}
              id="join-rule"
              heading={t('Conditions', 'Kondisi')}
              onChange={(group) => setRules((old) => ({ ...old, ...group }))}
              count={count}
              interaction={authorityReady}
              trailing={
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={
                    !authorityReady || rules.groups.length >= 3 || count >= 6
                  }
                  onClick={() =>
                    setRules((old) => ({
                      ...old,
                      groups: [
                        ...old.groups,
                        { match: 'all', conditions: [newCondition()] },
                      ],
                    }))
                  }
                >
                  <Plus aria-hidden />
                  {t('Add group', 'Tambah grup')}
                </Button>
              }
            />
            {rules.groups.map((group, index) => (
              <div key={index} className="space-y-2">
                {(rules.conditions.length > 0 || index > 0) && (
                  <p className="text-xs font-semibold text-muted-foreground">
                    {rules.match === 'all' ? 'AND' : 'OR'}
                  </p>
                )}
                <div className="rounded-lg border bg-muted/20 p-3">
                  <RuleRows
                    group={group}
                    id={'join-group-' + index}
                    heading={t('Group', 'Grup') + ' ' + (index + 1)}
                    count={count}
                    interaction={authorityReady}
                    removeGroup={
                      <Button
                        type="button"
                        variant="ghost"
                        className="size-11 shrink-0 sm:size-9"
                        aria-label={t('Remove group', 'Hapus grup')}
                        disabled={!authorityReady}
                        onClick={() =>
                          setRules((old) => ({
                            ...old,
                            groups: old.groups.filter((_, i) => i !== index),
                          }))
                        }
                      >
                        <X aria-hidden />
                      </Button>
                    }
                    onChange={(next) =>
                      setRules((old) => ({
                        ...old,
                        groups: old.groups.map((g, i) =>
                          i === index ? next : g,
                        ),
                      }))
                    }
                  />
                </div>
              </div>
            ))}
            {errorMessage && (
              <p className="text-xs text-muted-foreground" role="status">
                {errorMessage}
              </p>
            )}
          </section>
          <section className="space-y-2 border-t pt-3">
            <Label htmlFor="join-test-email">
              {t('Test email', 'Uji email')}{' '}
              <span className="font-normal text-muted-foreground">
                {t('(optional)', '(opsional)')}
              </span>
            </Label>
            <Input
              id="join-test-email"
              type="email"
              value={testEmail}
              onChange={(event) => setTestEmail(event.target.value)}
              maxLength={254}
              autoComplete="off"
              spellCheck={false}
            />
            {test !== null && (
              <p
                role="status"
                className={
                  test
                    ? 'text-sm font-medium text-success'
                    : 'text-sm font-medium text-destructive'
                }
              >
                {test
                  ? t('Matches conditions', 'Sesuai kondisi')
                  : t('Does not match conditions', 'Tidak sesuai kondisi')}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {t(
                'Checks only the conditions above, not whether the account exists or is verified.',
                'Hanya memeriksa kondisi di atas, bukan keberadaan atau verifikasi akun.',
              )}
            </p>
          </section>
        </DialogBody>
        <DialogFooter layout="attached" className="grid grid-cols-2 sm:flex">
          <Button
            variant="outline"
            type="button"
            className="min-h-11"
            onClick={onClose}
          >
            {t('Cancel', 'Batal')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={!ready}
            onClick={submit}
          >
            {t('Create code', 'Buat kode')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
