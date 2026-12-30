import { UsersRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { NavigationIcon } from './navigation-icon'
import { normalizedTeamIcon, teamInitials } from './team-icon-state'

export function TeamGlyph({
  name,
  icon,
  className = 'size-4 shrink-0',
  initialsClassName,
}: {
  name: string
  icon?: string | null
  className?: string
  initialsClassName?: string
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
    <span
      aria-hidden="true"
      className={cn('text-xs font-semibold', initialsClassName)}
    >
      {teamInitials(name)}
    </span>
  )
}

export function TeamIcon({
  name,
  icon,
  className,
  variant = 'default',
}: {
  name: string
  icon?: string | null
  className?: string
  variant?: 'default' | 'header'
}) {
  const header = variant === 'header'
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/50 text-foreground',
        header && 'size-14 sm:size-16 rounded-xl',
        className,
      )}
    >
      <TeamGlyph
        name={name}
        icon={icon}
        className={header ? 'size-6 sm:size-7 shrink-0' : undefined}
        initialsClassName={header ? 'text-lg sm:text-xl' : undefined}
      />
    </span>
  )
}
