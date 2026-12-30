import { useMemo, useRef, useState, type ReactNode } from 'react'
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
import { useIsMobile } from '@/hooks/use-mobile'
import { canonicalIconName, iconPage, moduleIconMatches } from './icon-search'
import { NavigationIcon } from './navigation-icon'
export function IconPicker({
  id,
  icons,
  value,
  onChange,
  onClear,
  emptyLabel,
  emptyPreview,
  disabled,
  t,
}: {
  id?: string
  icons: readonly string[]
  value: string | null
  onChange: (value: string) => void
  onClear?: () => void
  emptyLabel?: string
  emptyPreview?: ReactNode
  disabled: boolean
  t: (en: string, id: string) => string
}) {
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const mobile = useIsMobile()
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
        id={id}
        type="button"
        ref={triggerRef}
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
          {selected || !emptyPreview ? (
            <NavigationIcon iconKey={value} className="size-4 shrink-0" />
          ) : (
            emptyPreview
          )}
          <span className="truncate">
            {selected ?? emptyLabel ?? t('Choose an icon', 'Pilih ikon')}
          </span>
        </span>
        <ChevronDown className="shrink-0" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          size={mobile ? 'full' : 'wide'}
          layout="scroll"
          data-icon-picker
          data-module-icon-picker
          onCloseAutoFocus={(event) => {
            if (triggerRef.current?.isConnected) {
              event.preventDefault()
              triggerRef.current.focus({ preventScroll: true })
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('Choose an icon', 'Pilih ikon')}</DialogTitle>
            <DialogDescription>
              {t(
                'Browse the Lucide icons included with the application.',
                'Jelajahi ikon Lucide yang tersedia di aplikasi.',
              )}{' '}
              · {allCount.toLocaleString()} {t('icons', 'ikon')}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 py-3 sm:px-5">
            <Input
              className="min-h-11 shrink-0"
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
            <div className="flex min-w-0 shrink-0 items-center gap-3 rounded-lg border bg-muted/30 p-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-md border bg-background">
                {selected || !emptyPreview ? (
                  <NavigationIcon iconKey={value} className="size-5 shrink-0" />
                ) : (
                  emptyPreview
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {t('Selected icon', 'Ikon dipilih')}
                </p>
                <p className="break-words text-sm font-medium">
                  {selected ?? emptyLabel ?? '—'}
                </p>
              </div>
              {selected && (
                <Check
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
            </div>
            <div
              role="status"
              className="shrink-0 text-xs text-muted-foreground"
            >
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
              className="grid min-h-0 flex-1 content-start grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5 overflow-y-auto overscroll-contain p-0.5 md:max-h-[min(28rem,48dvh)] md:grid-cols-[repeat(auto-fill,minmax(52px,1fr))]"
            >
              {displayed.names.map((name) => {
                const key = 'lucide:' + name
                return (
                  <Button
                    key={key}
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-pressed={selected === name}
                    aria-label={name}
                    title={name}
                    data-icon-key={key}
                    className="relative aspect-square h-auto min-h-11 min-w-11 w-full rounded-md border-border/70 bg-card p-0 text-foreground hover:border-foreground/30 aria-pressed:border-primary/70 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                    onClick={() => {
                      onChange(key)
                      setOpen(false)
                    }}
                  >
                    <NavigationIcon
                      iconKey={key}
                      className="size-[22px] shrink-0"
                      strokeWidth={1.75}
                      fallback={null}
                    />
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
          </div>
          <DialogFooter className="flex-row flex-wrap items-center justify-between gap-2">
            {matches.length > 0 && (
              <nav
                aria-label={t('Icon pages', 'Halaman ikon')}
                data-module-icon-pagination
                className="flex min-w-0 shrink-0 items-center gap-1"
              >
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 shrink-0 rounded-lg"
                  disabled={displayed.index === 0}
                  onClick={() => changePage(displayed.index - 1)}
                  aria-label={t(
                    'Previous icon page',
                    'Halaman ikon sebelumnya',
                  )}
                >
                  <ChevronLeft />
                </Button>
                <span className="min-w-[3rem] text-center text-xs font-medium tabular-nums text-muted-foreground">
                  {displayed.index + 1} / {displayed.pageCount}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 shrink-0 rounded-lg"
                  disabled={displayed.index === displayed.pageCount - 1}
                  onClick={() => changePage(displayed.index + 1)}
                  aria-label={t('Next icon page', 'Halaman ikon berikutnya')}
                >
                  <ChevronRight />
                </Button>
              </nav>
            )}
            {onClear && selected && (
              <Button
                type="button"
                variant="text"
                className="min-h-11 flex-none"
                onClick={() => {
                  onClear()
                  setOpen(false)
                }}
              >
                {emptyLabel ?? t('Clear icon', 'Hapus ikon')}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="ml-auto min-h-11 shrink-0"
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
