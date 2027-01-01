import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** A consistent action row; callers own account-specific state and actions. */
export function AccountMethodRow({
  icon: Icon,
  title,
  description,
  status,
  action,
  children,
}: {
  icon: LucideIcon
  title: string
  description: string
  status?: ReactNode
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="py-4 first:pt-0 last:pb-0 min-w-0">
      <div className="flex items-start gap-3 min-w-0">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1 sm:flex-1 sm:basis-44">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-sm break-words">{title}</h3>
              {status}
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {description}
            </p>
          </div>
          {action && (
            <div className="account-action-row max-w-full sm:shrink-0">
              {action}
            </div>
          )}
        </div>
      </div>
      {children && <div className="mt-3 ml-[3.25rem] min-w-0">{children}</div>}
    </div>
  )
}
