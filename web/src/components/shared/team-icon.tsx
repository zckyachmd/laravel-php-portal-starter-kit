import { UsersRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { NavigationIcon } from './navigation-icon'
import { normalizedTeamIcon, teamInitials } from './team-icon-state'

export function TeamGlyph({
  name,
  icon,
  className = 'size-4 shrink-0',
}: {
  name: string
  icon?: string | null
  className?: string
}) {
  const key = normalizedTeamIcon(icon)
  return key ? (
    <NavigationIcon
      iconKey={key}
      fallback={UsersRound}
      className={className}
      data-team-icon={key}
      aria-hidden
    />
  ) : (
    <span aria-hidden="true" className="text-xs font-semibold">
      {teamInitials(name)}
    </span>
  )
}

export function TeamIcon({
  name,
  icon,
  className,
}: {
  name: string
  icon?: string | null
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/50 text-foreground',
        className,
      )}
    >
      <TeamGlyph name={name} icon={icon} />
    </span>
  )
}
