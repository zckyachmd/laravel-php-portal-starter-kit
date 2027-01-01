import type { ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useAuthLanguage } from '@/features/auth'

export function SettingsAuditNote({ children }: { children?: ReactNode }) {
  const { t } = useAuthLanguage()
  return (
    <p
      data-settings-audit-note
      className="flex min-w-0 items-start gap-2 text-xs leading-relaxed text-muted-foreground"
    >
      <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 flex-1 wrap-break-word">
        {children ??
          t(
            'Changes are recorded in the audit trail.',
            'Perubahan dicatat dalam jejak audit.',
          )}
      </span>
    </p>
  )
}
