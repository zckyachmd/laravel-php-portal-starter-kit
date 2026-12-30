import { useRef, useState } from 'react'
import { useNavigate, useRouter } from '@tanstack/react-router'
import {
  ChevronLeft,
  ChevronRight,
  Mail,
  Monitor,
  UsersRound,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AuthError,
  useAuthLanguage,
  useAuthOptions,
  useSessionIdentity,
} from '@/features/auth'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { eligibleWorkspace } from '@/features/team-workspace/workspace-state'
import { requestContextSwitch } from '@/features/team-workspace/context-switch-feedback'
import { invitationAvailable } from '@/features/invitations/api/invitation-client'
import { AccountInvitationDialog } from '@/features/invitations/pages/invitation-page'
import { ApiHttpError } from '@/services/api/client'
const pageSize = 4
export function AccountAccessSection({
  timezone,
  denied,
}: {
  timezone: string
  denied: boolean
}) {
  const { t } = useAuthLanguage(),
    session = useSessionIdentity(),
    options = useAuthOptions()
  const navigate = useNavigate(),
    router = useRouter()
  const ownTeams = useWorkspaceList(true)
  const [entry, setEntry] = useState(false),
    [requestedPage, setRequestedPage] = useState(0),
    [switching, setSwitching] = useState<string | null>(null)
  const switchPending = useRef(false),
    trigger = useRef<HTMLButtonElement>(null)
  const appAvailable = session.state === 'authenticated'
  const admitted = appAvailable || session.state === 'team_workspace'
  const unavailable =
    ownTeams.isError &&
    ownTeams.error instanceof ApiHttpError &&
    [401, 403].includes(ownTeams.error.status)
  const noTeamsRoute =
    appAvailable &&
    ownTeams.isError &&
    ownTeams.error instanceof ApiHttpError &&
    ownTeams.error.status === 404
  const available =
    admitted &&
    invitationAvailable(options.data) &&
    !options.isError &&
    !unavailable
  const teams = ownTeams.isSuccess && !ownTeams.isError ? ownTeams.data : []
  const totalPages = Math.max(1, Math.ceil(teams.length / pageSize)),
    page = Math.min(requestedPage, totalPages - 1)
  if (entry && (!available || denied)) setEntry(false)
  if (denied || !admitted || unavailable) return null
  async function switchTeam(id: string) {
    if (
      switchPending.current ||
      ownTeams.isFetching ||
      ownTeams.isError ||
      !eligibleWorkspace(teams, id) ||
      !session.user
    )
      return
    switchPending.current = true
    setSwitching(id)
    try {
      await requestContextSwitch(
        session.user.id,
        id,
        '/workspace/' + id,
        () => navigate({ to: '/workspace/$teamId', params: { teamId: id } }),
        () => router.state.location.pathname,
      )
    } finally {
      switchPending.current = false
      setSwitching(null)
    }
  }
  return (
    <Card
      className="min-w-0 gap-0 py-0 shadow-sm"
      role="region"
      aria-label={t('Access', 'Akses')}
    >
      <CardHeader variant="section" className="px-4 py-4 sm:px-6">
        <CardTitle role="heading" aria-level={2} className="font-semibold">
          {t('Access', 'Akses')}
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y min-w-0 p-0">
        {appAvailable && (
          <div className="flex min-w-0 items-center gap-3 px-4 py-3 sm:px-6">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <Monitor className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">
                  {t('App Console', 'Konsol aplikasi')}
                </p>
                <Badge
                  variant="secondary"
                  className="bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"
                >
                  {t('Available', 'Tersedia')}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('Application-wide access', 'Akses seluruh aplikasi')}
              </p>
            </div>
          </div>
        )}
        {!noTeamsRoute && (
          <section
            className="min-w-0 px-4 py-3 sm:px-6"
            aria-label={t('Team memberships', 'Keanggotaan tim')}
          >
            <h3 className="text-sm font-medium pb-2">
              {t('Team memberships', 'Keanggotaan tim')}
            </h3>
            {ownTeams.isPending ? (
              <div
                className="flex items-center gap-3 py-2"
                role="status"
                aria-label={t('Checking access', 'Memeriksa akses')}
              >
                <Skeleton className="size-9 shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ) : ownTeams.isError ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {t(
                    'Unable to check team memberships',
                    'Tidak dapat memeriksa keanggotaan tim',
                  )}
                </p>
                <AuthError error={ownTeams.error} />
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => void ownTeams.refetch()}
                >
                  {t('Try again', 'Coba lagi')}
                </Button>
              </div>
            ) : teams.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t(
                  'No eligible team memberships.',
                  'Tidak ada keanggotaan tim yang memenuhi syarat.',
                )}
              </p>
            ) : (
              <>
                <div className="divide-y">
                  {teams
                    .slice(page * pageSize, page * pageSize + pageSize)
                    .map((team) => (
                      <button
                        type="button"
                        key={team.id}
                        aria-label={
                          t('Open team workspace: ', 'Buka ruang kerja tim: ') +
                          team.name
                        }
                        disabled={ownTeams.isFetching || switching !== null}
                        onClick={() => void switchTeam(team.id)}
                        className="flex w-full min-w-0 min-h-11 items-center gap-3 rounded-md py-2.5 text-left hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-65"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                          <UsersRound className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="block text-sm font-medium [overflow-wrap:anywhere]">
                            {team.name}
                          </span>
                          <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                            {team.team_admin
                              ? t('Team Admin', 'Admin tim')
                              : t('Team member', 'Anggota tim')}
                            {team.roles.length
                              ? ' · ' +
                                team.roles.map((role) => role.name).join(', ')
                              : ''}
                          </span>
                        </span>
                        <ChevronRight
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                </div>
                {totalPages > 1 && (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <span
                      className="text-xs text-muted-foreground"
                      aria-live="polite"
                    >
                      {t('Page', 'Halaman')} {page + 1} / {totalPages}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11 sm:min-h-9"
                        disabled={page === 0}
                        onClick={() => setRequestedPage(page - 1)}
                        aria-label={t('Previous page', 'Halaman sebelumnya')}
                      >
                        <ChevronLeft aria-hidden="true" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11 sm:min-h-9"
                        disabled={page === totalPages - 1}
                        onClick={() => setRequestedPage(page + 1)}
                        aria-label={t('Next page', 'Halaman berikutnya')}
                      >
                        <ChevronRight aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}
        {available && (
          <div className="flex min-w-0 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">
                {t('Have an invitation?', 'Punya undangan?')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'Enter the code to review the access offered to you.',
                  'Masukkan kode untuk meninjau akses yang ditawarkan.',
                )}
              </p>
            </div>
            <Button
              ref={trigger}
              variant="outline"
              className="min-h-11 w-full whitespace-normal sm:w-auto sm:shrink-0"
              onClick={() => setEntry(true)}
            >
              <Mail aria-hidden="true" />
              {t('Enter invitation code', 'Masukkan kode undangan')}
            </Button>
          </div>
        )}
      </CardContent>
      {entry && available && (
        <AccountInvitationDialog
          onDismiss={() => setEntry(false)}
          trigger={trigger}
          timezone={timezone}
        />
      )}
    </Card>
  )
}
