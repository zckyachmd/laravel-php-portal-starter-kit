import { Pin } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

export function AnnouncementPinBadge({ label }: { label: string }) {
  return (
    <Badge
      variant="secondary"
      className="gap-1 border-transparent bg-muted text-muted-foreground"
    >
      <Pin aria-hidden className="size-3" />
      {label}
    </Badge>
  )
}
