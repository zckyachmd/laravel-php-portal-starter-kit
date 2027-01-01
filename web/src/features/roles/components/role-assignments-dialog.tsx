import { DataCellSkeleton } from '@/components/shared/data-cell-skeleton'
import { Search, ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthError, useAuthLanguage } from '@/features/auth'
import { useIsMobile } from '@/hooks/use-mobile'
export type RoleAssignedUser = {
  id: string
  name: string
  email?: string
  username?: string
  status: 'active' | 'inactive'
}
export type RoleAssignmentList = {
  items: RoleAssignedUser[]
  page: number
  per_page: number
  total: number
  role_id: string
}
export function RoleAssignmentsDialog({
  name,
  protectedRole,
  teamName,
  data,
  loading,
  error,
  search,
  onSearch,
  onPage,
  onRetry,
  onClose,
  onOpenUsers,
  onOpenUser,
}: {
  name: string
  protectedRole: boolean
  teamName?: string
  data?: RoleAssignmentList
  loading: boolean
  error: unknown
  search: string
  onSearch: (value: string) => void
  onPage: (value: number) => void
  onRetry: () => void
  onClose: () => void
  onOpenUsers?: () => void
  onOpenUser?: (id: string) => void
}) {
  const { t } = useAuthLanguage(),
    mobile = useIsMobile()
  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / data.per_page))
    : 1
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size={mobile ? 'full' : 'wide'}
        layout="scroll"
        showCloseButton={false}
        className="max-w-[min(560px,calc(100%-2rem))] max-sm:max-w-full"
      >
        <DialogHeader className="relative border-b p-5 pr-14">
          <DialogTitle>{t('Role assignments', 'Penetapan peran')}</DialogTitle>
          <DialogDescription>
            {name} · {teamName ?? t('Application role', 'Peran aplikasi')}
          </DialogDescription>
          <DialogClose asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-3 right-3 max-sm:size-11"
              aria-label={t('Close', 'Tutup')}
            >
              <X aria-hidden />
            </Button>
          </DialogClose>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto p-4 sm:p-5">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              className="min-h-11 pl-9"
              placeholder={t(
                'Search assigned users…',
                'Cari pengguna yang ditetapkan…',
              )}
              aria-label={t(
                'Search assigned users',
                'Cari pengguna yang ditetapkan',
              )}
            />
          </div>
          {error != null ? (
            <div className="space-y-3">
              <AuthError error={error} />
              <Button variant="outline" className="min-h-11" onClick={onRetry}>
                {t('Try again', 'Coba lagi')}
              </Button>
            </div>
          ) : loading && !data ? (
            <div
              role="status"
              aria-label={t('Loading assignments', 'Memuat penetapan')}
              aria-busy="true"
              className="space-y-2"
            >
              <div aria-hidden="true" className="space-y-2">
                <Skeleton className="h-3 w-28" />
                <div className="divide-y rounded-lg border">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="flex min-w-0 items-center gap-3 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <DataCellSkeleton shape="person" />
                      </div>
                      <DataCellSkeleton shape="badge" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : data ? (
            <>
              <p className="text-xs text-muted-foreground">
                {data.total} {t('assigned users', 'pengguna ditetapkan')}
              </p>
              <div className="divide-y rounded-lg border">
                {data.items.map((user) => (
                  <div
                    key={user.id}
                    className="flex min-w-0 flex-wrap items-center gap-3 p-3"
                  >
                    <Avatar className="size-9 shrink-0">
                      <AvatarFallback>
                        {user.name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((word) => word[0]?.toUpperCase())
                          .join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-[8rem] flex-1">
                      {onOpenUser ? (
                        <button
                          className="min-h-11 max-w-full text-left font-medium underline-offset-4 hover:underline"
                          onClick={() => onOpenUser(user.id)}
                        >
                          {user.name}
                        </button>
                      ) : (
                        <p className="break-words font-medium">{user.name}</p>
                      )}
                      <p className="break-all text-xs text-muted-foreground">
                        {user.email ??
                          (user.username ? '@' + user.username : '')}
                      </p>
                    </div>
                    <Badge variant="outline" className="shrink-0">
                      {user.status === 'active'
                        ? t('Active', 'Aktif')
                        : t('Inactive', 'Nonaktif')}
                    </Badge>
                  </div>
                ))}
                {data.items.length === 0 && (
                  <p className="p-4 text-center text-sm text-muted-foreground">
                    {t(
                      'No matching assigned users.',
                      'Tidak ada pengguna yang cocok.',
                    )}
                  </p>
                )}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3">
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11"
                    disabled={data.page === 1}
                    onClick={() => onPage(data.page - 1)}
                    aria-label={t('Previous page', 'Halaman sebelumnya')}
                  >
                    <ChevronLeft />
                  </Button>
                  <span className="text-sm">
                    {data.page} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11"
                    disabled={data.page >= totalPages}
                    onClick={() => onPage(data.page + 1)}
                    aria-label={t('Next page', 'Halaman berikutnya')}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              )}
            </>
          ) : null}
          <p className="text-sm text-muted-foreground">
            {protectedRole
              ? t(
                  'Protected role. Assignments are managed in Users; the final eligible administrator cannot be removed.',
                  'Peran dilindungi. Penetapan dikelola pada Pengguna; administrator terakhir yang memenuhi syarat tidak dapat dihapus.',
                )
              : teamName
                ? t(
                    'Assignments are managed in Team Members.',
                    'Penetapan dikelola pada Anggota Tim.',
                  )
                : t(
                    'Assignments are managed in Users.',
                    'Penetapan dikelola pada Pengguna.',
                  )}
          </p>
        </div>
        {onOpenUsers && (
          <DialogFooter className="border-t p-4">
            <Button
              variant="outline"
              className="min-h-11"
              onClick={onOpenUsers}
            >
              {t('Open Users', 'Buka Pengguna')}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
