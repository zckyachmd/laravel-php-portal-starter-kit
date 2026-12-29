import { useRef, type ReactNode, type FormEvent } from 'react'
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
  review = false,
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
  review?: boolean
  onClose: () => void
  onSubmit: () => void
  children: ReactNode
}) {
  const { t } = useAuthLanguage()
  const heading = useRef<HTMLDivElement>(null)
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
        onOpenAutoFocus={(event) => {
          if (review) {
            event.preventDefault()
            heading.current?.focus({ preventScroll: true })
          }
        }}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault()
        }}
        onPointerDownOutside={(e) => e.preventDefault()}
        showCloseButton={!busy}
      >
        <DialogHeader
          ref={heading}
          tabIndex={-1}
          className="border-b px-5 py-4 pr-14 outline-none"
        >
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {children}
            {error != null && <AuthError error={error} />}
          </div>
          <DialogFooter className="mx-0 mb-0 shrink-0 flex-col-reverse gap-2 border-t px-5 py-4 sm:flex-row sm:flex-wrap">
            <Button
              variant="outline"
              className="h-auto min-h-11 w-full flex-none whitespace-normal sm:w-auto"
              type="button"
              onClick={onClose}
              disabled={busy}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              variant={destructive ? 'destructive' : 'default'}
              className="h-auto min-h-11 w-full flex-none whitespace-normal sm:w-auto"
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
