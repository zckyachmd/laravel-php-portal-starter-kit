import type { ReactNode, FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AuthError, useAuthLanguage } from '@/features/auth'

export function AccessActionDialog({
  title,
  description,
  submitLabel,
  busy,
  error,
  disabled,
  destructive,
  onClose,
  onSubmit,
  children,
}: {
  title: string
  description: string
  submitLabel: string
  busy: boolean
  error: unknown
  disabled?: boolean
  destructive?: boolean
  onClose: () => void
  onSubmit: () => void
  children: ReactNode
}) {
  const { t } = useAuthLanguage()
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!busy && !disabled) onSubmit()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent
        size="lg"
        layout="scroll"
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault()
        }}
        onPointerDownOutside={(e) => e.preventDefault()}
        showCloseButton={!busy}
      >
        <DialogHeader className="border-b px-5 py-4 pr-14">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {children}
            {error != null && <AuthError error={error} />}
          </div>
          <DialogFooter className="flex flex-wrap gap-2 border-t px-5 py-4 sm:flex-row">
            <Button
              variant="outline"
              className="min-h-11 flex-[1_1_8rem] whitespace-nowrap sm:flex-initial"
              type="button"
              onClick={onClose}
              disabled={busy}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              variant={destructive ? 'destructive' : 'default'}
              className="min-h-11 flex-[1_1_10.5rem] whitespace-nowrap sm:flex-initial"
              type="submit"
              disabled={busy || disabled}
            >
              {busy ? t('Saving…', 'Menyimpan…') : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
