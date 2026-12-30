import { useRef, useState } from 'react'
import {
  ArrowLeft,
  Bold,
  Code,
  Italic,
  Link,
  List,
  Quote,
  Strikethrough,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import {
  pageActionDetail,
  pageActionLabels,
  pageActionState,
} from '@/components/shared/page-action-dock-state'
import { BadgeMultiSelect } from '@/components/shared/option-select'
import {
  Card,
  CardContent,
  CardSectionHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { useAuthLanguage } from '@/features/auth'
import {
  NEWS_BODY_MAX,
  NEWS_TITLE_MAX,
  NEWS_TEAM_MAX,
  newsDraftErrors,
  validNewsDraft,
  sameNewsScope,
  type NewsContext,
  type NewsDraft,
  type NewsStatus,
  type NewsTeamOption,
} from '../news-state'
import { NewsMarkdown } from './news-markdown'
export function NewsDraftEditor({
  draft,
  original,
  context,
  status,
  teams,
  canEdit,
  canPublish,
  dirty,
  busy = false,
  conflict = false,
  onChange,
  onSaveDraft,
  onReviewPublish,
  onCancel,
  formatDate,
  publishedExpiresAt = null,
  teamSearch,
}: {
  draft: NewsDraft
  original: NewsDraft
  context: NewsContext
  status: NewsStatus
  teams: readonly NewsTeamOption[]
  canEdit: boolean
  canPublish: boolean
  dirty: boolean
  busy?: boolean
  conflict?: boolean
  onChange: (draft: NewsDraft) => void
  onSaveDraft: () => void
  onReviewPublish: () => void
  onCancel: () => void
  formatDate: (value: string) => string
  publishedExpiresAt?: string | null
  teamSearch?: React.ComponentProps<typeof BadgeMultiSelect>['remoteSearch']
}) {
  const { t } = useAuthLanguage(),
    [pane, setPane] = useState<'write' | 'preview'>('write'),
    bodyRef = useRef<HTMLTextAreaElement>(null)
  const activeTeams = teams.filter((x) => x.active),
    errors = newsDraftErrors(
      draft,
      context,
      activeTeams.map((x) => x.id),
    ),
    mutableScope =
      status === 'draft' &&
      context.kind === 'console' &&
      context.teamsEnabled &&
      canEdit
  const editable =
    canEdit &&
    (status === 'draft' || status === 'published') &&
    !busy &&
    !conflict
  const valid =
    validNewsDraft({
      ...errors,
      audience:
        status === 'published'
          ? !sameNewsScope(original, draft) ||
            (context.kind === 'team' && errors.audience)
          : errors.audience,
    }) &&
    ((status === 'draft' && mutableScope) || sameNewsScope(original, draft)) &&
    (status === 'draft' || original.expiry_days === draft.expiry_days)
  const state = pageActionState({ dirty, valid, busy, conflict })
  const setBody = (body_markdown: string) =>
    onChange({ ...draft, body_markdown })
  function insert(before: string, after: string, placeholder = 'text') {
    if (!editable || pane !== 'write') return
    const node = bodyRef.current,
      start = node?.selectionStart ?? draft.body_markdown.length,
      end = node?.selectionEnd ?? start
    const next =
      draft.body_markdown.slice(0, start) +
      before +
      (draft.body_markdown.slice(start, end) || placeholder) +
      after +
      draft.body_markdown.slice(end)
    if (Array.from(next).length > NEWS_BODY_MAX) return
    setBody(next)
    requestAnimationFrame(() => {
      node?.focus({ preventScroll: true })
      node?.setSelectionRange(
        start + before.length,
        start + before.length + (end - start || placeholder.length),
      )
    })
  }
  return (
    <PageActionLayout
      enabled={canEdit || canPublish}
      dirty={dirty}
      valid={valid}
      busy={busy}
      conflict={conflict}
      labels={pageActionLabels(t)}
      left={
        <PageActionStatus
          title={
            status === 'draft'
              ? t('Announcement draft', 'Draft pengumuman')
              : t('Announcement', 'Pengumuman')
          }
          detail={pageActionDetail(t, state)}
          state={state}
        />
      }
      right={
        <>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            {t('Cancel', 'Batal')}
          </Button>
          {canEdit && (
            <Button
              variant={canPublish && status === 'draft' ? 'outline' : 'default'}
              disabled={!editable || !valid || !dirty}
              onClick={onSaveDraft}
            >
              {status === 'draft'
                ? t('Save draft', 'Simpan draft')
                : t('Save changes', 'Simpan perubahan')}
            </Button>
          )}
          {canPublish && status === 'draft' && (
            <Button
              disabled={!valid || busy || conflict}
              onClick={onReviewPublish}
            >
              {t('Review & publish', 'Tinjau & terbitkan')}
            </Button>
          )}
        </>
      }
      className="space-y-4"
    >
      <PageHeader
        back={
          <Button variant="text" size="sm" onClick={onCancel}>
            <ArrowLeft aria-hidden className="size-4" />
            {t('Back to announcements', 'Kembali ke pengumuman')}
          </Button>
        }
        title={
          context.kind === 'team'
            ? t('Team announcement', 'Pengumuman tim')
            : t('Edit announcement', 'Edit pengumuman')
        }
        description={t(
          'Compose safe text/Markdown and review the audience before publishing.',
          'Tulis teks/Markdown aman dan tinjau audiens sebelum diterbitkan.',
        )}
      />
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card className="gap-0 py-0">
          <CardSectionHeader>
            <CardTitle>{t('Announcement content', 'Isi pengumuman')}</CardTitle>
            <CardDescription>
              {t(
                'Safe text and Markdown only.',
                'Hanya teks dan Markdown yang aman.',
              )}
            </CardDescription>
          </CardSectionHeader>
          <CardContent className="space-y-4 p-4">
            <div className="space-y-2">
              <Label htmlFor="news-title">{t('Title', 'Judul')}</Label>
              <Input
                id="news-title"
                value={draft.title}
                onChange={(e) => onChange({ ...draft, title: e.target.value })}
                disabled={!editable}
                maxLength={NEWS_TITLE_MAX}
                aria-invalid={errors.title && dirty}
              />
              <p className="text-xs text-muted-foreground">
                {Array.from(draft.title).length}/{NEWS_TITLE_MAX}{' '}
                {t('characters', 'karakter')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="news-body">
                {t('Body (safe Markdown)', 'Isi (Markdown aman)')}
              </Label>
              <div className="overflow-hidden rounded-lg border">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 border-b bg-muted/30 p-1.5">
                  <div className="flex flex-wrap items-center gap-0.5">
                    {[
                      {
                        label: t('Bold', 'Tebal'),
                        icon: Bold,
                        b: '**',
                        a: '**',
                      },
                      {
                        label: t('Italic', 'Miring'),
                        icon: Italic,
                        b: '*',
                        a: '*',
                      },
                      { label: t('Code', 'Kode'), icon: Code, b: '`', a: '`' },
                      {
                        label: t('Strikethrough', 'Coret'),
                        icon: Strikethrough,
                        b: '~~',
                        a: '~~',
                      },
                      {
                        label: t('List', 'Daftar'),
                        icon: List,
                        b: '\n- ',
                        a: '',
                      },
                      {
                        label: t('Quote', 'Kutipan'),
                        icon: Quote,
                        b: '\n> ',
                        a: '',
                      },
                      {
                        label: t('HTTPS link', 'Tautan HTTPS'),
                        icon: Link,
                        b: '[',
                        a: '](https://example.test)',
                      },
                    ].map((x) => (
                      <Button
                        key={x.label}
                        type="button"
                        variant="text"
                        size="icon-sm"
                        className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
                        aria-label={x.label}
                        disabled={!editable || pane !== 'write'}
                        onClick={() => insert(x.b, x.a)}
                      >
                        <x.icon aria-hidden className="size-4" />
                      </Button>
                    ))}
                  </div>
                  <Tabs
                    value={pane}
                    onValueChange={(v) =>
                      setPane(v === 'preview' ? 'preview' : 'write')
                    }
                  >
                    <TabsList>
                      <TabsTrigger value="write">
                        {t('Write', 'Tulis')}
                      </TabsTrigger>
                      <TabsTrigger value="preview">
                        {t('Preview', 'Pratinjau')}
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
                {pane === 'write' ? (
                  <Textarea
                    ref={bodyRef}
                    id="news-body"
                    value={draft.body_markdown}
                    onChange={(e) => setBody(e.target.value)}
                    disabled={!editable}
                    maxLength={NEWS_BODY_MAX}
                    aria-invalid={errors.body && dirty}
                    className="min-h-56 resize-y rounded-none border-0 font-mono text-sm focus-visible:ring-inset"
                  />
                ) : (
                  <div className="min-h-56 p-4">
                    <NewsMarkdown value={draft.body_markdown} />
                  </div>
                )}
              </div>
              <p className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
                <span>
                  {t(
                    'Text only; no raw HTML, media or automatic embeds.',
                    'Teks saja; tanpa HTML mentah, media, atau embed otomatis.',
                  )}
                </span>
                <span>
                  {Array.from(draft.body_markdown).length}/{NEWS_BODY_MAX}
                </span>
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="min-w-0 self-start gap-0 py-0">
          <CardSectionHeader>
            <CardTitle>{t('Target audience', 'Target audiens')}</CardTitle>
            <CardDescription>
              {status === 'draft'
                ? t('Editable while in Draft.', 'Dapat diubah selama draft.')
                : t(
                    'Scope is immutable after publication.',
                    'Cakupan terkunci setelah terbit.',
                  )}
            </CardDescription>
          </CardSectionHeader>
          <CardContent className="space-y-4 p-4">
            {context.kind === 'team' ? (
              <div className="rounded-lg border bg-muted/40 p-3">
                <p className="font-medium text-sm">
                  {context.teamName}{' '}
                  <Badge variant="outline">{t('Team-only', 'Tim saja')}</Badge>
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Audience locked to this team.',
                    'Audiens terkunci ke tim ini.',
                  )}
                </p>
              </div>
            ) : context.teamsEnabled && mutableScope ? (
              <RadioGroup
                value={draft.scope_kind}
                disabled={!editable}
                onValueChange={(v) =>
                  onChange(
                    v === 'teams'
                      ? { ...draft, scope_kind: 'teams', team_ids: [] }
                      : { ...draft, scope_kind: 'global', team_ids: [] },
                  )
                }
              >
                {(['global', 'teams'] as const).map((value) => (
                  <label
                    key={value}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border p-3"
                  >
                    <RadioGroupItem value={value} />
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {value === 'global'
                          ? 'Global'
                          : t('Selected teams', 'Tim terpilih')}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {value === 'global'
                          ? t(
                              'Eligible accounts with read permission.',
                              'Akun yang memenuhi izin baca.',
                            )
                          : t(
                              'Restrict visibility to chosen active teams.',
                              'Batasi ke tim aktif terpilih.',
                            )}
                      </span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            ) : (
              <div className="rounded-lg border p-3 text-sm font-medium">
                {draft.scope_kind === 'global'
                  ? 'Global'
                  : t('Selected teams', 'Tim terpilih')}
              </div>
            )}
            {draft.scope_kind === 'teams' && context.kind === 'console' && (
              <>
                {mutableScope && editable ? (
                  <BadgeMultiSelect
                    label={t('Selected teams', 'Tim terpilih')}
                    selected={draft.team_ids}
                    remoteSearch={teamSearch}
                    options={[
                      ...activeTeams.map((x) => ({
                        value: x.id,
                        label: x.name,
                      })),
                      ...draft.team_ids
                        .filter((id) => !activeTeams.some((x) => x.id === id))
                        .map((id) => ({
                          value: id,
                          label: t('Unavailable team', 'Tim tidak tersedia'),
                          disabled: true,
                        })),
                    ]}
                    onChange={(team_ids) =>
                      onChange({
                        ...draft,
                        scope_kind: 'teams',
                        team_ids: team_ids.slice(0, NEWS_TEAM_MAX),
                      })
                    }
                  />
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {draft.team_ids.map((id) => (
                      <Badge key={id} variant="outline">
                        {teams.find((x) => x.id === id)?.name ??
                          t('Unavailable', 'Tidak tersedia')}
                      </Badge>
                    ))}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  {draft.team_ids.length}/{NEWS_TEAM_MAX}{' '}
                  {t('active teams', 'tim aktif')}
                </p>
              </>
            )}
            <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
              {t(
                'Overlapping eligible recipients are deduplicated. Audience cannot change after publication.',
                'Penerima yang tumpang tindih dideduplikasi. Audiens tidak dapat diubah setelah terbit.',
              )}
            </div>
            <div className="flex min-w-0 items-start justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="news-pinned">
                  {t('Pin announcement', 'Sematkan pengumuman')}
                </Label>
                <p
                  id="news-pin-description"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {t(
                    'Keep this announcement above others in the feed. Only one active pinned announcement per overlapping audience is allowed.',
                    'Tempatkan pengumuman ini di atas pengumuman lain. Hanya satu pengumuman aktif yang dapat disematkan per audiens yang tumpang tindih.',
                  )}
                </p>
              </div>
              <Switch
                id="news-pinned"
                aria-describedby="news-pin-description"
                checked={draft.pinned}
                disabled={!editable}
                onCheckedChange={(pinned) => onChange({ ...draft, pinned })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="news-expiry-days">
                {t('Expiry (days)', 'Kedaluwarsa (hari)')}
              </Label>
              <Input
                id="news-expiry-days"
                type="number"
                min={1}
                max={365}
                value={draft.expiry_days || ''}
                onChange={(e) =>
                  onChange({ ...draft, expiry_days: Number(e.target.value) })
                }
                disabled={!editable || status !== 'draft'}
                aria-invalid={errors.expiry && dirty}
              />
              <p className="text-xs text-muted-foreground">
                {status === 'draft'
                  ? t(
                      'Calculated when published.',
                      'Dihitung ketika diterbitkan.',
                    )
                  : publishedExpiresAt
                    ? formatDate(publishedExpiresAt)
                    : t('Unavailable', 'Tidak tersedia')}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </PageActionLayout>
  )
}
