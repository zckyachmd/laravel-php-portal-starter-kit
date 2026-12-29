import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useAuthLanguage } from '@/features/auth'

export function SettingsDiscardDialog({
  open,
  description,
  onKeepEditing,
  onDiscard,
}: {
  open: boolean
  description: string
  onKeepEditing: () => void
  onDiscard: () => void
}) {
  const { t } = useAuthLanguage()
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onKeepEditing()
      }}
    >
      <AlertDialogContent className="gap-4">
        <AlertDialogHeader className="place-items-start text-left">
          <AlertDialogTitle className="font-semibold">
            {t(
              'Discard unsaved changes?',
              'Buang perubahan yang belum disimpan?',
            )}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-wrap">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="grid grid-cols-2 gap-2 px-5 py-3.5 sm:flex sm:justify-end">
          <AlertDialogCancel
            className="h-auto min-h-11 min-w-0 whitespace-normal px-2.5 py-2"
            onClick={onKeepEditing}
          >
            {t('Keep editing', 'Lanjutkan edit')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="h-auto min-h-11 min-w-0 whitespace-normal px-2.5 py-2"
            onClick={onDiscard}
          >
            {t('Discard changes', 'Buang perubahan')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
