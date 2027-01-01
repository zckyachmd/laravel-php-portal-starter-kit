import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useAuthLanguage } from '@/features/auth'
import { cn } from '@/lib/utils'

type AssignedRole = { id: string; name: string; active?: boolean }

/** Keep dense directory rows readable without replacing actual role names with
 * an ambiguous count. The overflow control is keyboard and touch reachable. */
export function AssignedRoleChips({
  roles,
  emptyLabel,
  hideEmpty = false,
}: {
  roles: readonly AssignedRole[]
  emptyLabel: string
  hideEmpty?: boolean
}) {
  const { t } = useAuthLanguage()
  if (roles.length === 0)
    return hideEmpty ? null : <span aria-label={emptyLabel}>—</span>

  const preview = roles.slice(0, 2)
  const extra = roles.length - preview.length
  const summary = t('Assigned roles', 'Peran yang ditetapkan')
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1 sm:max-w-64">
      {preview.map((role) => (
        <Badge
          key={role.id}
          variant="outline"
          aria-label={
            role.active === false
              ? role.name + ' · ' + t('Archived role', 'Peran diarsipkan')
              : undefined
          }
          className={cn(
            'h-auto min-h-5 max-w-full whitespace-normal text-left font-normal [overflow-wrap:anywhere]',
            role.active === false && 'text-muted-foreground line-through',
          )}
        >
          {role.name}
        </Badge>
      ))}
      {extra > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="xs"
              variant="text"
              data-row-action-ignore
              className="h-auto min-h-11 min-w-11 px-0 sm:min-h-6 sm:min-w-0"
              aria-label={
                t('View all assigned roles', 'Lihat semua peran') +
                ' (' +
                roles.length +
                ')'
              }
            >
              <Badge variant="secondary" className="font-normal">
                +{extra}
              </Badge>
            </Button>
          </PopoverTrigger>
          <PopoverContent
            aria-label={summary}
            className="w-64 max-w-[calc(100vw-2rem)] p-3"
          >
            <p className="mb-2 text-sm font-medium">
              {summary} ({roles.length})
            </p>
            <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
              {roles.map((role) => (
                <li
                  key={role.id}
                  className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5 [overflow-wrap:anywhere]"
                >
                  {role.name}
                  {role.active === false && (
                    <span className="text-xs text-muted-foreground">
                      {' · '}
                      {t('Archived', 'Diarsipkan')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
