import { useRef, useState } from 'react'
import { Mail, Monitor, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AuthError,
  useAuthLanguage,
  useAuthOptions,
  useSessionIdentity,
} from '@/features/auth'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { invitationAvailable } from '@/features/invitations/api/invitation-client'
import { AccountInvitationDialog } from '@/features/invitations/pages/invitation-page'
import { ApiHttpError } from '@/services/api/client'

export function AccountAccessSection({
  timezone,
  denied,
}: {
  timezone: string
  denied: boolean
}) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const options = useAuthOptions()
  // Both account shells already own this query, including the installation's
  // workspace availability probe. Observe the identical self-only cache.
  const ownTeams = useWorkspaceList(true)
  const [entry, setEntry] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const available = invitationAvailable(options.data) && !options.isError
  const appAvailable = session.state === 'authenticated'
  const noTeamsRoute =
    ownTeams.isError &&
    appAvailable &&
    ownTeams.error instanceof ApiHttpError &&
    ownTeams.error.status === 404

  if (entry && (!available || denied)) setEntry(false)

  if (denied) return null

  return (
    <Card
      className="min-w-0 gap-0 py-0 shadow-sm"
      role="region"
      aria-label={t('Access', 'Akses')}
    >
      <CardHeader className="flex min-w-0 flex-col gap-3 border-b px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0 space-y-1">
          <CardTitle
            role="heading"
            aria-level={2}
            className="text-base font-semibold"
          >
            {t('Access', 'Akses')}
          </CardTitle>
          <CardDescription>
            {t(
              'View the access available to your account.',
              'Lihat akses yang tersedia untuk akun Anda.',
            )}
          </CardDescription>
        </div>
        {available && (
          <Button
            ref={trigger}
            variant="outline"
            className="min-h-11 w-full whitespace-normal sm:w-auto sm:shrink-0"
            onClick={() => setEntry(true)}
          >
            <Mail aria-hidden="true" />
            {t('Enter invitation code', 'Masukkan kode undangan')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="min-w-0 divide-y p-0">
        <div className="flex min-w-0 items-center gap-3 px-4 py-3 sm:px-6">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Monitor className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t('App Console', 'Konsol aplikasi')}</p>
            <p className="text-sm text-muted-foreground">
              {t('Application-wide access', 'Akses seluruh aplikasi')}
            </p>
          </div>
          <Badge
            variant="secondary"
            className={
              appAvailable
                ? 'h-auto min-h-5 whitespace-normal bg-emerald-600/10 text-emerald-700 dark:text-emerald-300'
                : 'h-auto min-h-5 whitespace-normal'
            }
          >
            {appAvailable
              ? t('Available', 'Tersedia')
              : t('Not available', 'Tidak tersedia')}
          </Badge>
        </div>
        {ownTeams.isSuccess &&
          !ownTeams.isError &&
          (ownTeams.data.length > 0 ? (
            ownTeams.data.map((team) => (
              <div
                key={team.id}
                className="flex min-w-0 items-start gap-3 px-4 py-3 sm:px-6"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <UsersRound className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium [overflow-wrap:anywhere]">
                    {team.name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {team.team_admin
                      ? t('Team Admin', 'Admin tim')
                      : t('Team member', 'Anggota tim')}
                  </p>
                  {team.roles.length > 0 && (
                    <div className="flex min-w-0 flex-wrap gap-1.5">
                      {team.roles.map((role) => (
                        <Badge
                          key={role.id}
                          variant="outline"
                          className="h-auto min-h-5 max-w-full whitespace-normal [overflow-wrap:anywhere]"
                        >
                          {role.name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="px-4 py-3 sm:px-6 text-sm text-muted-foreground">
              {t(
                'No eligible team memberships.',
                'Tidak ada keanggotaan tim yang memenuhi syarat.',
              )}
            </div>
          ))}
        {ownTeams.isPending && (
          <div
            className="flex items-center gap-3 px-4 py-3 sm:px-6"
            role="status"
            aria-label={t('Checking access', 'Memeriksa akses')}
          >
            <Skeleton className="size-10 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        )}
        {ownTeams.isError && !noTeamsRoute && (
          <div className="space-y-3 px-4 py-3 sm:px-6">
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
