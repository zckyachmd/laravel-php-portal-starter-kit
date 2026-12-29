import { useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAuthLanguage } from '@/features/auth'
import { canonicalIconName, iconPage, moduleIconMatches } from '../icon-search'
import { ModuleIcon } from './module-icons'
export function ModuleIconPicker({
  icons,
  value,
  onChange,
  disabled,
}: {
  icons: string[]
  value: string | null
  onChange: (value: string) => void
  disabled: boolean
}) {
  const { t } = useAuthLanguage(),
    [open, setOpen] = useState(false),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  const matches = useMemo(
    () => (open ? moduleIconMatches(icons, search) : []),
    [open, icons, search],
  )
  const allCount = useMemo(() => moduleIconMatches(icons, '').length, [icons])
  const selected = canonicalIconName(value)
  const displayed = iconPage(matches, page)
  const changePage = (next: number) => {
    setPage(next)
    grid.current?.scrollTo({ top: 0 })
  }
  return (
    <>
      <Button
        variant="outline"
        disabled={disabled}
        className="min-h-11 w-full justify-between"
        title={selected ?? undefined}
        onClick={() => {
          setSearch('')
          setPage(0)
          setOpen(true)
        }}
      >
        <span className="flex min-w-0 items-center gap-2">
          <ModuleIcon name={value} />
          <span className="truncate">
            {selected ?? t('Choose an icon', 'Pilih ikon')}
          </span>
        </span>
        <ChevronDown className="shrink-0" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          size="wide"
          layout="scroll"
          className="max-w-[min(600px,calc(100%-2rem))]"
        >
          <DialogHeader className="p-4">
            <DialogTitle>{t('Choose an icon', 'Pilih ikon')}</DialogTitle>
            <DialogDescription>
              {t(
                'Browse the Lucide icons included with the application.',
                'Jelajahi ikon Lucide yang tersedia di aplikasi.',
              )}{' '}
              · {allCount.toLocaleString()} {t('icons', 'ikon')}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-3 overflow-y-auto px-4 pb-1">
            <Input
              className="min-h-11"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                changePage(0)
              }}
              placeholder={t(
                'Search icon names or aliases',
                'Cari nama ikon atau alias',
              )}
              aria-label={t('Search icons', 'Cari ikon')}
            />
            <div className="flex min-w-0 items-center gap-3 rounded-lg border bg-muted/30 p-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-md border bg-background">
                <ModuleIcon name={value} className="size-5 shrink-0" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {t('Selected icon', 'Ikon dipilih')}
                </p>
                <p className="break-words text-sm font-medium">
                  {selected ?? '—'}
                </p>
              </div>
              {selected && (
                <Check
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
            </div>
            <div role="status" className="text-xs text-muted-foreground">
              {matches.length
                ? displayed.start +
                  1 +
                  '–' +
                  (displayed.start + displayed.names.length) +
                  ' ' +
                  t('of', 'dari') +
                  ' ' +
                  matches.length +
                  ' ' +
                  t('icons', 'ikon')
                : t('No matching icons.', 'Tidak ada ikon yang cocok.')}
            </div>
            <div
              ref={grid}
              data-module-icon-grid
              className="grid max-h-[260px] grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5 overflow-y-auto p-1 sm:max-h-[288px]"
            >
              {displayed.names.map((name) => {
                const key = 'lucide:' + name
                return (
                  <Button
                    key={key}
                    variant="outline"
                    aria-pressed={selected === name}
                    aria-label={name}
                    title={name}
                    data-icon-key={key}
                    className="relative aspect-square h-auto min-h-11 min-w-11 w-full p-0"
                    onClick={() => {
                      onChange(key)
                      setOpen(false)
                    }}
                  >
                    <ModuleIcon name={key} className="size-5 shrink-0" />
                    {selected === name && (
                      <Check
                        aria-hidden="true"
                        className="absolute top-0.5 right-0.5 size-3 shrink-0"
                      />
                    )}
                  </Button>
                )
              })}
            </div>
            {matches.length > 0 && (
              <div className="flex items-center justify-center gap-4">
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11 shrink-0"
                  disabled={displayed.index === 0}
                  onClick={() => changePage(displayed.index - 1)}
                  aria-label={t(
                    'Previous icon page',
                    'Halaman ikon sebelumnya',
                  )}
                >
                  <ChevronLeft />
                </Button>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {displayed.index + 1} / {displayed.pageCount}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11 shrink-0"
                  disabled={displayed.index === displayed.pageCount - 1}
                  onClick={() => changePage(displayed.index + 1)}
                  aria-label={t('Next icon page', 'Halaman ikon berikutnya')}
                >
                  <ChevronRight />
                </Button>
              </div>
            )}
          </div>
          <DialogFooter className="p-4">
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => setOpen(false)}
            >
              {t('Cancel', 'Batal')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
