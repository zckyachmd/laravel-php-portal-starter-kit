import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { avatarSource } from './avatar-state'
export function OwnAvatar({
  name,
  revision,
  draft,
  className,
  fallbackClassName,
}: {
  name: string
  revision?: string | null
  draft?: string | null
  className?: string
  fallbackClassName?: string
}) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0]?.toUpperCase())
      .join('') || '?'
  const src = avatarSource(revision, draft)
  return (
    <Avatar className={className}>
      {src && (
        <AvatarImage key={src} src={src} alt="" referrerPolicy="no-referrer" />
      )}
      <AvatarFallback
        className={cn(
          'bg-accent text-accent-foreground font-semibold',
          fallbackClassName,
        )}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  )
}
