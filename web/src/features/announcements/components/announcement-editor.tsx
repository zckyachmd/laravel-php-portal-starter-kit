import { DateField } from '@/components/shared/date-field'
import {
  instantToWallMinute,
  wallTimeToInstant,
} from '@/components/shared/zoned-date-time'
import { useEffect, useRef, useState } from 'react'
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { announcementEditorActionState } from '../announcement-editor-action-state'
import { Input } from '@/components/ui/input'
import { AffixInput } from '@/components/shared/affix-input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { useAuthLanguage } from '@/features/auth'
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  ANNOUNCEMENT_TEAM_MAX,
  announcementDraftErrors,
  validAnnouncementDraft,
  validAnnouncementPin,
  sameAnnouncementScope,
  type AnnouncementContext,
  type AnnouncementDraft,
  type AnnouncementStatus,
  type AnnouncementTeamOption,
} from '../announcement-state'
import { AnnouncementMarkdown } from './announcement-markdown'
export function AnnouncementDraftEditor({
  mode = 'edit',
  draft,
  original,
  context,
  status,
  teams,
  canEdit,
  canPublish,
  canEmail = false,
  canSchedule = false,
  canCancelSchedule = false,
  dirty,
  busy = false,
  conflict = false,
  onChange,
  onSaveDraft,
  onReviewPublish,
  onReviewSchedule,
  onReviewCancelSchedule,
  onCancel,
  formatDate,
  timezone,
  publishedExpiresAt = null,
  teamSearch,
}: {
  mode?: 'create' | 'edit'
  draft: AnnouncementDraft
  original: AnnouncementDraft
  context: AnnouncementContext
  status: AnnouncementStatus
  teams: readonly AnnouncementTeamOption[]
  canEdit: boolean
  canPublish: boolean
  canEmail?: boolean
  canSchedule?: boolean
  canCancelSchedule?: boolean
  dirty: boolean
  busy?: boolean
  conflict?: boolean
  onChange: (draft: AnnouncementDraft) => void
  onSaveDraft: () => void
  onReviewPublish: () => void
  onReviewSchedule?: () => void
  onReviewCancelSchedule?: () => void
  onCancel: () => void
  formatDate: (value: string) => string
  timezone: string
  publishedExpiresAt?: string | null
  teamSearch?: React.ComponentProps<typeof BadgeMultiSelect>['remoteSearch']
}) {
  const { t } = useAuthLanguage(),
    [pane, setPane] = useState<'write' | 'preview'>('write'),
    bodyRef = useRef<HTMLTextAreaElement>(null),
    [pinMode, setPinMode] = useState<'permanent' | 'timed'>(
      draft.pinned_until ? 'timed' : 'permanent',
    ),
    [pinWall, setPinWall] = useState(() =>
      draft.pinned_until
        ? instantToWallMinute(new Date(draft.pinned_until), timezone)
        : '',
    ),
    [pinEdited, setPinEdited] = useState(false),
    [now, setNow] = useState(Date.now),
    [saveChoice, setSaveChoice] = useState(false),
    saveButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const activeTeams = teams.filter((x) => x.active),
    errors = announcementDraftErrors(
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
  const newPinValid =
    pinMode === 'timed' &&
    validAnnouncementPin(
      draft.pinned_until,
      publishedExpiresAt,
      draft.expiry_days,
      now,
    )
  const unchangedPin =
    !pinEdited &&
    original.pinned === draft.pinned &&
    original.pinned_until === draft.pinned_until &&
    original.expiry_days === draft.expiry_days
  const pinValid =
    !draft.pinned || pinMode === 'permanent' || newPinValid || unchangedPin
  const publishPinValid =
    !draft.pinned || pinMode === 'permanent' || newPinValid
  const valid =
    validAnnouncementDraft({
      ...errors,
      audience:
        status === 'published'
          ? !sameAnnouncementScope(original, draft) ||
            (context.kind === 'team' && errors.audience)
          : errors.audience,
    }) &&
    ((status === 'draft' && mutableScope) ||
      sameAnnouncementScope(original, draft)) &&
    (status === 'draft' || original.expiry_days === draft.expiry_days) &&
    pinValid
  const saveState = announcementEditorActionState({
    status,
    valid,
    dirty,
    pinEdited,
    publishPinValid,
    canPublish,
    canSchedule,
    editable,
  })
  const state = pageActionState({
    dirty,
    valid: saveState.dockValid,
    busy,
    conflict,
  })
  const chooseAction = saveState.choosePublish || saveState.chooseSchedule
  const scheduled = status === 'scheduled' || status === 'schedule_failed'
  if (saveChoice && (!chooseAction || !canEdit || conflict))
    setSaveChoice(false)
  function requestSave() {
    if (!saveState.saveEnabled) return
    if (chooseAction) setSaveChoice(true)
    else onSaveDraft()
  }
  function chooseSave(choice: 'draft' | 'publish' | 'schedule') {
    if (!saveState.saveEnabled || !chooseAction) return
    setSaveChoice(false)
    if (choice === 'publish' && saveState.choosePublish) onReviewPublish()
    else if (choice === 'schedule' && saveState.chooseSchedule)
      onReviewSchedule?.()
    else if (choice === 'draft') onSaveDraft()
  }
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
    if (Array.from(next).length > ANNOUNCEMENT_BODY_MAX) return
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
      enabled={canEdit || canPublish || canSchedule || canCancelSchedule}
      dirty={dirty}
      valid={saveState.dockValid}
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
          {scheduled && canCancelSchedule && (
            <Button
              variant="outline"
              disabled={busy || conflict}
              onClick={onReviewCancelSchedule}
            >
              {t('Cancel schedule', 'Batalkan jadwal')}
            </Button>
          )}
          {scheduled && canSchedule && (
            <Button disabled={busy || conflict} onClick={onReviewSchedule}>
              {t('Reschedule', 'Jadwalkan ulang')}
            </Button>
          )}
          {canEdit && !scheduled && (
            <Button
              ref={saveButton}
              disabled={!saveState.saveEnabled}
              onClick={requestSave}
            >
              {saveState.label === 'changes'
                ? t('Save changes', 'Simpan perubahan')
                : saveState.label === 'draft'
                  ? t('Save draft', 'Simpan draft')
                  : t('Save', 'Simpan')}
            </Button>
          )}
        </>
      }
      className="space-y-4"
    >
      <Dialog
        open={saveChoice && chooseAction && canEdit && !conflict}
        onOpenChange={setSaveChoice}
      >
        <DialogContent
          size="compact"
          layout="scroll"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            saveButton.current?.focus({ preventScroll: true })
          }}
        >
          <DialogHeader className="p-4 pr-12 md:p-5">
            <DialogTitle>
              {t('Save announcement', 'Simpan pengumuman')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Keep a draft, publish now, or schedule for later when available.',
                'Simpan draft, terbitkan sekarang, atau jadwalkan jika tersedia.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter layout="attached">
            <Button
              variant="outline"
              className="min-h-11 sm:min-h-9"
              disabled={!saveState.saveEnabled}
              onClick={() => chooseSave('draft')}
            >
              {t('Save as draft', 'Simpan sebagai draft')}
            </Button>
            {saveState.choosePublish && (
              <Button
                className="min-h-11 sm:min-h-9"
                disabled={!saveState.saveEnabled}
                onClick={() => chooseSave('publish')}
              >
                {t('Publish now', 'Terbitkan sekarang')}
              </Button>
            )}
            {saveState.chooseSchedule && (
              <Button
                variant="outline"
                className="min-h-11 sm:min-h-9"
                disabled={!saveState.saveEnabled}
                onClick={() => chooseSave('schedule')}
              >
                {t('Schedule', 'Jadwalkan')}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PageHeader
        back={
          <Button variant="text" size="sm" onClick={onCancel} disabled={busy}>
            <ArrowLeft aria-hidden className="size-4" />
            {t('Back to management', 'Kembali ke pengelolaan')}
          </Button>
        }
        title={
          mode === 'create'
            ? t('Create announcement', 'Buat pengumuman')
            : t('Edit announcement', 'Edit pengumuman')
        }
        description={t(
          'Compose safe text/Markdown and review the audience before publishing.',
          'Tulis teks/Markdown aman dan tinjau audiens sebelum diterbitkan.',
        )}
      />
      {scheduled && (
        <div
          role="status"
          className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground"
        >
          {t(
            'Cancel the schedule before changing the announcement content.',
            'Batalkan jadwal sebelum mengubah isi pengumuman.',
          )}
        </div>
      )}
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
                maxLength={ANNOUNCEMENT_TITLE_MAX}
                aria-invalid={errors.title && dirty}
              />
              <p className="text-xs text-muted-foreground">
                {Array.from(draft.title).length}/{ANNOUNCEMENT_TITLE_MAX}{' '}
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
                    maxLength={ANNOUNCEMENT_BODY_MAX}
                    aria-invalid={errors.body && dirty}
                    className="min-h-56 resize-y rounded-none border-0 font-mono text-sm focus-visible:ring-inset"
                  />
                ) : (
                  <div className="min-h-56 p-4">
                    <AnnouncementMarkdown value={draft.body_markdown} />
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
                  {Array.from(draft.body_markdown).length}/
                  {ANNOUNCEMENT_BODY_MAX}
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
                        team_ids: team_ids.slice(0, ANNOUNCEMENT_TEAM_MAX),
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
                  {draft.team_ids.length}/{ANNOUNCEMENT_TEAM_MAX}{' '}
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
                    'Keep this announcement above others. A global pin and one eligible team pin can appear together.',
                    'Tempatkan pengumuman ini di atas yang lain. Sematan global dan satu sematan tim yang berhak dapat tampil bersamaan.',
                  )}
                </p>
              </div>
              <Switch
                id="news-pinned"
                aria-describedby="news-pin-description"
                checked={draft.pinned}
                disabled={!editable}
                onCheckedChange={(pinned) => {
                  setNow(Date.now())
                  setPinEdited(true)
                  setPinMode('permanent')
                  setPinWall('')
                  onChange({ ...draft, pinned, pinned_until: null })
                }}
              />
            </div>
            {draft.pinned && (
              <div className="space-y-3 rounded-lg border p-3">
                <Label>{t('Pin duration', 'Durasi sematan')}</Label>
                <RadioGroup
                  value={pinMode}
                  disabled={!editable}
                  onValueChange={(mode) => {
                    if (mode !== 'permanent' && mode !== 'timed') return
                    setNow(Date.now())
                    setPinEdited(true)
                    setPinMode(mode)
                    setPinWall('')
                    onChange({ ...draft, pinned_until: null })
                  }}
                  className="grid gap-2 sm:grid-cols-2"
                >
                  <Label className="flex min-h-11 items-center gap-2 rounded-md border p-2">
                    <RadioGroupItem value="permanent" />
                    {t('Permanent', 'Permanen')}
                  </Label>
                  <Label className="flex min-h-11 items-center gap-2 rounded-md border p-2">
                    <RadioGroupItem value="timed" />
                    {t('Until date/time', 'Hingga tanggal/jam')}
                  </Label>
                </RadioGroup>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'A permanent pin lasts only while the announcement is active.',
                    'Sematan permanen berlaku selama pengumuman aktif.',
                  )}
                </p>
                {pinMode === 'timed' && (
                  <>
                    <DateField
                      kind="datetime-local"
                      label={t('Pin until', 'Sematkan hingga')}
                      value={pinWall}
                      timezone={timezone}
                      disabled={!editable}
                      min={instantToWallMinute(new Date(now), timezone)}
                      max={instantToWallMinute(
                        new Date(
                          publishedExpiresAt ??
                            now + draft.expiry_days * 86400000,
                        ),
                        timezone,
                      )}
                      onChange={(wall) => {
                        setPinEdited(true)
                        setPinWall(wall)
                        onChange({
                          ...draft,
                          pinned_until: wallTimeToInstant(wall, timezone),
                        })
                      }}
                    />
                    {!newPinValid && (
                      <p className="text-xs text-muted-foreground">
                        {unchangedPin
                          ? t(
                              'This timed pin is no longer active. Change the date or unpin to activate it again.',
                              'Sematan ini tidak lagi aktif. Ubah tanggal atau lepaskan untuk mengaktifkan kembali.',
                            )
                          : t(
                              'Choose a future time within the announcement expiry.',
                              'Pilih waktu mendatang sebelum pengumuman kedaluwarsa.',
                            )}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
            <div className="flex min-w-0 items-start justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="news-notify-recipients">
                  {t('Notify recipients', 'Beri tahu penerima')}
                </Label>
                <p
                  id="news-notify-description"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {status === 'draft'
                    ? t(
                        'Optional inbox alert and opted-in browser push. The announcement appears in feeds regardless.',
                        'Notifikasi kotak masuk dan push browser yang disetujui bersifat opsional. Pengumuman tetap tampil di feed.',
                      )
                    : t(
                        'Notification choice is locked after publication.',
                        'Pilihan notifikasi terkunci setelah penerbitan.',
                      )}
                </p>
              </div>
              <Switch
                id="news-notify-recipients"
                aria-describedby="news-notify-description"
                checked={draft.notify_recipients === true}
                disabled={!editable || status !== 'draft'}
                onCheckedChange={(notify_recipients) =>
                  onChange({
                    ...draft,
                    notify_recipients,
                    notify_email: notify_recipients
                      ? draft.notify_email
                      : false,
                  })
                }
              />
            </div>
            {(canEmail || draft.notify_email === true) && (
              <div className="flex items-center justify-between gap-3 border-t pt-3">
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="news-notify-email">
                    {t('Send email notification', 'Kirim notifikasi email')}
                  </Label>
                  <p
                    id="news-notify-email-description"
                    className="text-xs leading-relaxed text-muted-foreground"
                  >
                    {t(
                      'Off by default. Only recipients who opted in receive a generic announcement alert.',
                      'Nonaktif secara bawaan. Hanya penerima yang menyetujui akan mendapat pemberitahuan umum.',
                    )}
                  </p>
                </div>
                <Switch
                  id="news-notify-email"
                  aria-describedby="news-notify-email-description"
                  checked={draft.notify_email === true}
                  disabled={
                    !editable ||
                    status !== 'draft' ||
                    !draft.notify_recipients ||
                    (!canEmail && !draft.notify_email)
                  }
                  onCheckedChange={(notify_email) =>
                    onChange({ ...draft, notify_email })
                  }
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="news-expiry-days">
                {t('Expiry (days)', 'Kedaluwarsa (hari)')}
              </Label>
              <AffixInput
                trailing={t('days', 'hari')}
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
