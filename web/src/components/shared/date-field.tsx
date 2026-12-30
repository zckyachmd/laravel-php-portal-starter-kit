import {
  useCallback,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
  type KeyboardEvent,
  type MouseEvent,
  type ChangeEvent,
} from 'react'
import { CalendarDays, ChevronDown, Clock, X } from 'lucide-react'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import '@/styles/date-picker.css'
import {
  canonicalTime,
  calendarNavigationBounds,
  comparableDateValue,
  compareRange,
  formatDateOnly,
  isDateValue,
  normalizeTimePart,
  normalizeDateSelection,
  normalizeTypedDateValue,
  parseDateOnly,
  rangeDateInBounds,
  resolveDateTimeRangeDraft,
  splitDateTime,
  type DateKind,
  type TimePrecision,
} from './date-value'

const pad = (value: number) => String(value).padStart(2, '0')
const hours = Array.from({ length: 24 }, (_, i) => pad(i))
const minutes = Array.from({ length: 60 }, (_, i) => pad(i))
function formatLabel(kind: DateKind, precision: TimePrecision) {
  if (kind === 'date') return 'YYYY-MM-DD'
  return (
    (kind === 'datetime-local' ? 'YYYY-MM-DD ' : '') +
    (precision === 'second' ? 'HH:mm:ss' : 'HH:mm')
  )
}
function subscribeMedia(callback: () => void) {
  const mq = window.matchMedia('(min-width: 768px)')
  mq.addEventListener('change', callback)
  return () => mq.removeEventListener('change', callback)
}
function useDesktopCalendar() {
  return useSyncExternalStore(
    subscribeMedia,
    () => window.matchMedia('(min-width: 768px)').matches,
    () => false,
  )
}

/** Follow real picker content rather than reserving a phantom calendar row or
 * inactive pane. Keep month navigation and pane changes a smooth sheet resize;
 * the existing max-height and scrollport remain a constrained-viewport fallback. */
function PickerBody({
  children,
  calendarSurface,
}: {
  children: ReactNode
  calendarSurface: boolean
}) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const body = bodyRef.current
    const content = contentRef.current
    if (!body || !content) return
    let previous = 0
    const measure = () => {
      const style = getComputedStyle(body)
      const height = Math.ceil(
        content.getBoundingClientRect().height +
          parseFloat(style.paddingTop) +
          parseFloat(style.paddingBottom),
      )
      if (height === previous) return
      previous = height
      body.style.setProperty('--portal-picker-body-size', `${height}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(content)
    window.addEventListener('resize', measure)
    window.visualViewport?.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.visualViewport?.removeEventListener('resize', measure)
    }
  }, [])
  return (
    <div
      ref={bodyRef}
      className={cn(
        'portal-picker-body min-h-0 overflow-y-auto p-4 pb-[max(16px,env(safe-area-inset-bottom))]',
        calendarSurface && 'portal-calendar-sheet-body',
      )}
    >
      <div ref={contentRef} className="flow-root">
        {children}
      </div>
    </div>
  )
}

function PickerSurface({
  label,
  description,
  open,
  onOpenChange,
  trigger,
  anchor,
  children,
  desktop,
  calendarSurface = false,
}: {
  label: string
  description?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactElement
  anchor: (trigger: ReactNode) => ReactElement
  children: ReactNode
  desktop: boolean
  calendarSurface?: boolean
}) {
  const surface = useRef<HTMLDivElement>(null)
  const descriptionId = useId()
  const focusSurface = (event: Event) => {
    event.preventDefault()
    surface.current?.focus({ preventScroll: true })
  }
  // DayPicker keys its visible month, replacing its caption controls on every
  // month change. Restore only explicitly focused navigation controls, never
  // move pointer focus to a date or open a mobile keyboard.
  const restoreCalendarControl = (control: HTMLElement, selector: string) => {
    if (document.activeElement !== control) return
    requestAnimationFrame(() => {
      const active = document.activeElement
      if (
        control.isConnected ||
        (active !== document.body && active !== surface.current)
      )
        return
      const replacement = surface.current?.querySelector<HTMLElement>(selector)
      if (replacement && !replacement.matches(':disabled'))
        replacement.focus({ preventScroll: true })
      else surface.current?.focus({ preventScroll: true })
    })
  }
  const onCalendarNavClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.detail !== 0 || !(event.target instanceof HTMLButtonElement))
      return
    const control = event.target
    if (control.matches('.rdp-button_previous'))
      restoreCalendarControl(control, '.rdp-button_previous')
    else if (control.matches('.rdp-button_next'))
      restoreCalendarControl(control, '.rdp-button_next')
  }
  const onCalendarDropdown = (event: ChangeEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLSelectElement)) return
    const control = event.target
    if (control.matches('.rdp-months_dropdown'))
      restoreCalendarControl(control, '.rdp-months_dropdown')
    else if (control.matches('.rdp-years_dropdown'))
      restoreCalendarControl(control, '.rdp-years_dropdown')
  }
  return desktop ? (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>
        {anchor(<PopoverTrigger asChild>{trigger}</PopoverTrigger>)}
      </PopoverAnchor>
      <PopoverContent
        ref={surface}
        tabIndex={-1}
        aria-label={label}
        aria-describedby={description ? descriptionId : undefined}
        onOpenAutoFocus={focusSurface}
        onClickCapture={onCalendarNavClick}
        onChangeCapture={onCalendarDropdown}
        align="start"
        sideOffset={7}
        collisionPadding={12}
        className="portal-picker-popover w-auto max-w-[calc(100vw-24px)] p-3 shadow-inspector"
      >
        {description && (
          <p id={descriptionId} className="sr-only">
            {description}
          </p>
        )}
        {children}
      </PopoverContent>
    </Popover>
  ) : (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {anchor(<SheetTrigger asChild>{trigger}</SheetTrigger>)}
      <SheetContent
        ref={surface}
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
        onClickCapture={onCalendarNavClick}
        onChangeCapture={onCalendarDropdown}
        side="bottom"
        className="portal-picker-sheet max-h-[calc(100dvh-12px)] gap-0 p-0"
      >
        <SheetHeader className="portal-picker-sheet-header border-b pr-12">
          <SheetTitle>{label}</SheetTitle>
          <SheetDescription className="sr-only">
            {description || 'Choose a value below.'}
          </SheetDescription>
        </SheetHeader>
        <PickerBody calendarSurface={calendarSurface}>{children}</PickerBody>
      </SheetContent>
    </Sheet>
  )
}

type PickerSummaryItem = {
  label: string
  value: string
  emptyLabel: string
  detail?: string
}

function PickerSelectionSummary({
  label,
  items,
}: {
  label: string
  items: readonly [PickerSummaryItem, PickerSummaryItem]
}) {
  return (
    <dl className="portal-picker-summary" aria-label={label}>
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>
            {item.value ? (
              <time dateTime={item.value}>{item.value}</time>
            ) : (
              <span className="portal-picker-summary-empty">
                <span aria-hidden="true">—</span>
                <span className="sr-only">{item.emptyLabel}</span>
              </span>
            )}
          </dd>
          {item.detail !== undefined && (
            <dd className="portal-picker-summary-detail">{item.detail}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}

function TimePart({
  label,
  value,
  options,
  maximum,
  onChange,
}: {
  label: string
  value: string
  options: readonly string[]
  maximum: number
  onChange: (value: string) => void
}) {
  const id = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const selected = normalizeTimePart(value, maximum)
  const programmaticTop = useRef<number | null>(null)
  const scrollSelection = useRef<string | null>(null)
  const latestSelected = useRef(selected)

  const center = useCallback(
    (option: string) => {
      const list = listRef.current
      const row = list?.querySelector('button')?.offsetHeight
      if (!list || !row) return
      const target = options.indexOf(option) * row
      if (Math.abs(list.scrollTop - target) < 1) return
      programmaticTop.current = target
      list.scrollTop = target
    },
    [options],
  )

  useLayoutEffect(() => {
    latestSelected.current = selected
    if (scrollSelection.current === selected) {
      scrollSelection.current = null
      return
    }
    scrollSelection.current = null
    center(selected ?? '02')
  }, [selected, center])

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const observer = new ResizeObserver(() => {
      center(latestSelected.current ?? '02')
    })
    observer.observe(list)
    return () => observer.disconnect()
  }, [center])

  function choose(option: string) {
    scrollSelection.current = null
    onChange(option)
    center(option)
  }

  function handleScroll() {
    const list = listRef.current
    const row = list?.querySelector('button')?.offsetHeight
    if (!list || !row) return
    if (
      programmaticTop.current !== null &&
      Math.abs(list.scrollTop - programmaticTop.current) < 1
    ) {
      programmaticTop.current = null
      return
    }
    programmaticTop.current = null
    const index = Math.max(
      0,
      Math.min(options.length - 1, Math.round(list.scrollTop / row)),
    )
    const option = options[index]
    if (option !== latestSelected.current) {
      scrollSelection.current = option
      latestSelected.current = option
      onChange(option)
    }
  }

  function selectWithKeyboard(
    event: KeyboardEvent<HTMLButtonElement>,
    current: string,
  ) {
    const index = options.indexOf(current)
    let next: number
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        next = Math.min(options.length - 1, index + 1)
        break
      case 'ArrowUp':
      case 'ArrowLeft':
        next = Math.max(0, index - 1)
        break
      case 'PageDown':
        next = Math.min(options.length - 1, index + 5)
        break
      case 'PageUp':
        next = Math.max(0, index - 5)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = options.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    const option =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        'button',
      )[next]
    choose(options[next])
    option?.focus({ preventScroll: true })
  }

  return (
    <div className="portal-time-part">
      <Label htmlFor={id} className="portal-time-label">
        {label}
      </Label>
      <Input
        id={id}
        value={value}
        placeholder={label === 'Hour' ? 'HH' : label === 'Second' ? 'ss' : 'mm'}
        className="portal-time-edit"
        controlSize="sm"
        maxLength={2}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={!!value && selected === undefined}
        aria-describedby={id + '-hint'}
        onChange={(event) =>
          onChange(event.target.value.replace(/[^0-9]/g, '').slice(0, 2))
        }
        onBlur={() => {
          if (selected !== undefined && value !== selected) onChange(selected)
        }}
      />
      <span id={id + '-hint'} className="sr-only">
        Enter 00 to {maximum}.
      </span>
      <div
        ref={listRef}
        className="portal-time-options"
        role="group"
        aria-label={label + 's'}
        onScroll={handleScroll}
      >
        {options.map((option) => (
          <button
            type="button"
            key={option}
            aria-label={label + ' ' + option}
            aria-pressed={option === selected}
            tabIndex={option === (selected ?? '00') ? 0 : -1}
            onKeyDown={(event) => selectWithKeyboard(event, option)}
            onClick={() => choose(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}

function TimeOptions({
  value,
  onChange,
  seconds,
}: {
  value: string
  onChange: (index: number, value: string) => void
  seconds: boolean
}) {
  const [hour = '', minute = '', second = ''] = value.split(':')
  return (
    <div className="portal-time-columns" data-seconds={seconds}>
      <TimePart
        label="Hour"
        maximum={23}
        options={hours}
        value={hour}
        onChange={(next) => onChange(0, next)}
      />
      <TimePart
        label="Minute"
        maximum={59}
        options={minutes}
        value={minute}
        onChange={(next) => onChange(1, next)}
      />
      {seconds && (
        <TimePart
          label="Second"
          maximum={59}
          options={minutes}
          value={second}
          onChange={(next) => onChange(2, next)}
        />
      )}
    </div>
  )
}

function DatePickerPanel({
  label,
  kind,
  value,
  onSelect,
  onClose,
  min,
  max,
  precision,
  desktop,
}: {
  label: string
  kind: DateKind
  value: string
  onSelect: (value: string) => void
  onClose: () => void
  min?: string
  max?: string
  precision: TimePrecision
  desktop: boolean
}) {
  const initial =
    kind === 'datetime-local'
      ? splitDateTime(value)
      : { date: value, time: value }
  const [date, setDate] = useState(initial.date)
  const minDate = parseDateOnly((min ?? '').slice(0, 10))
  const maxDate = parseDateOnly((max ?? '').slice(0, 10))
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const preferred = parseDateOnly(initial.date) ?? new Date()
    if (minDate && preferred < minDate) return minDate
    if (maxDate && preferred > maxDate) return maxDate
    return preferred
  })
  const [time, setTime] = useState(kind === 'date' ? '' : initial.time)
  const [showSeconds, setShowSeconds] = useState(
    precision === 'second' ||
      (precision === 'optional' && initial.time.split(':').length === 3),
  )
  const draftPrecision = showSeconds ? 'second' : 'minute'
  const secondsToggleId = useId()
  const retainedSecond = useRef(initial.time.split(':')[2] ?? '00')
  function changeTimePart(index: number, next: string) {
    setTime((current) => {
      const parts = current.split(':')
      while (parts.length < (showSeconds ? 3 : 2)) parts.push('')
      parts[index] = next
      return parts.join(':')
    })
  }
  function toggleSeconds(next: boolean) {
    const [hour = '', minute = '', second] = time.split(':')
    if (!next && second !== undefined) retainedSecond.current = second
    setShowSeconds(next)
    setTime(
      next
        ? [hour, minute, retainedSecond.current].join(':')
        : [hour, minute].join(':'),
    )
  }
  const normalized = canonicalTime(time, draftPrecision)
  const combined = kind === 'time' ? normalized : date + ' ' + normalized
  const comparable = comparableDateValue(combined, kind)
  const valid =
    isDateValue(combined, kind, precision) &&
    !!normalized &&
    (!min || comparable >= comparableDateValue(min, kind)) &&
    (!max || comparable <= comparableDateValue(max, kind))
  const hasDate = !!parseDateOnly(date)
  const [activePane, setActivePane] = useState(
    kind === 'datetime-local' &&
      !!parseDateOnly(initial.date) &&
      !canonicalTime(initial.time, precision)
      ? 'time'
      : 'date',
  )
  const dateTabRef = useRef<HTMLButtonElement>(null)
  const timeTabRef = useRef<HTMLButtonElement>(null)
  const [hour = '', minute = '', second = ''] = time.split(':')
  const invalidPart =
    hour && normalizeTimePart(hour, 23) === undefined
      ? 'Hour must be 00–23.'
      : minute && normalizeTimePart(minute, 59) === undefined
        ? 'Minute must be 00–59.'
        : showSeconds && second && normalizeTimePart(second, 59) === undefined
          ? 'Second must be 00–59.'
          : ''
  const timePrompt =
    invalidPart ||
    (time.split(':').length > (showSeconds ? 3 : 2)
      ? 'Unsupported time precision. Edit the field explicitly.'
      : !hour && !minute
        ? showSeconds
          ? 'Choose hours, minutes and seconds.'
          : 'Choose hours and minutes.'
        : !hour
          ? 'Choose an hour.'
          : !minute
            ? 'Choose minutes.'
            : showSeconds && !second
              ? 'Choose seconds.'
              : '')
  const status =
    kind === 'datetime-local' && !hasDate
      ? 'Choose a date.'
      : !normalized
        ? timePrompt || 'Choose a valid time.'
        : !valid
          ? 'Selection is outside the allowed range.'
          : 'Ready to apply.'
  const movingToTime =
    !desktop &&
    kind === 'datetime-local' &&
    activePane === 'date' &&
    hasDate &&
    !normalized
  const movingToDate =
    !desktop && kind === 'datetime-local' && activePane === 'time' && !hasDate
  const primaryLabel = movingToTime
    ? 'Next: time'
    : movingToDate
      ? 'Choose date'
      : 'Apply'
  const calendar = (
    <Calendar
      mode="single"
      className="portal-datetime-calendar"
      selected={parseDateOnly(date)}
      month={calendarMonth}
      onMonthChange={setCalendarMonth}
      captionLayout="dropdown"
      navLayout="around"
      {...calendarNavigationBounds(calendarMonth, minDate, maxDate)}
      weekStartsOn={1}
      showOutsideDays={false}
      disabled={[
        ...(minDate ? [{ before: minDate }] : []),
        ...(maxDate ? [{ after: maxDate }] : []),
      ]}
      onSelect={(selected) => {
        if (!selected) return
        const next = formatDateOnly(selected)
        if (kind === 'date') {
          onSelect(next)
          onClose()
        } else setDate(next)
      }}
    />
  )
  const timeControls = (
    <div className="portal-time-editor">
      <div className="portal-time-header">
        <div className="min-w-0">
          <span className="block text-xs text-muted-foreground">
            Time · 24h
          </span>
          <span
            className={cn(
              'portal-time-summary',
              !normalized && 'portal-time-summary-empty',
            )}
          >
            {normalized || 'Not selected'}
          </span>
        </div>
        {precision === 'optional' && (
          <div className="portal-time-precision">
            <Label htmlFor={secondsToggleId}>Seconds</Label>
            <Switch
              id={secondsToggleId}
              checked={showSeconds}
              onCheckedChange={toggleSeconds}
            />
          </div>
        )}
      </div>
      <TimeOptions
        value={time}
        onChange={changeTimePart}
        seconds={showSeconds}
      />
      <div className="portal-time-help text-xs text-muted-foreground">
        <span>Scroll, tap, or type</span>
        <span>{showSeconds ? 'HH:mm:ss' : 'HH:mm'}</span>
      </div>
    </div>
  )
  if (kind === 'date') return calendar
  const dateControls = (
    <div className="portal-date-editor">
      <div className="portal-time-header">
        <div className="min-w-0">
          <span className="block text-xs text-muted-foreground">Date</span>
          <span
            className={cn(
              'portal-time-summary',
              !hasDate && 'portal-time-summary-empty',
            )}
          >
            {hasDate ? date : 'Not selected'}
          </span>
        </div>
      </div>
      {calendar}
    </div>
  )
  return (
    <div
      className={cn(
        'space-y-3',
        kind === 'time' ? 'portal-time-panel' : 'portal-datetime-panel',
      )}
      data-time-precision={precision}
    >
      {kind === 'time' ? (
        timeControls
      ) : desktop ? (
        <div className="portal-datetime-columns">
          {dateControls}
          {timeControls}
        </div>
      ) : (
        <Tabs
          value={activePane}
          onValueChange={setActivePane}
          className="portal-datetime-tabs"
        >
          <TabsList variant="line" className="w-full">
            <TabsTrigger ref={dateTabRef} value="date">
              Date
            </TabsTrigger>
            <TabsTrigger ref={timeTabRef} value="time">
              Time
            </TabsTrigger>
          </TabsList>
          <PickerSelectionSummary
            label={label}
            items={[
              {
                label: 'Date',
                value: hasDate ? date : '',
                emptyLabel: 'Date not selected',
              },
              {
                label: 'Time · 24h',
                value: normalized,
                emptyLabel: 'Time not selected',
              },
            ]}
          />
          <div className="portal-datetime-stage">
            <TabsContent value="date">{dateControls}</TabsContent>
            <TabsContent value="time">{timeControls}</TabsContent>
          </div>
        </Tabs>
      )}
      <div className="portal-picker-actions portal-time-footer border-t pt-2">
        <p
          className={cn(
            'portal-time-status text-xs text-muted-foreground',
            valid && !invalidPart && 'sr-only',
            (invalidPart ||
              (!!normalized && !valid && (kind === 'time' || hasDate))) &&
              'text-destructive',
          )}
          aria-live="polite"
        >
          {invalidPart || status}
        </p>
        <div className="portal-time-actions flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!valid && !movingToTime && !movingToDate}
            onClick={() => {
              if (movingToTime) {
                setActivePane('time')
                timeTabRef.current?.focus({ preventScroll: true })
              } else if (movingToDate) {
                setActivePane('date')
                dateTabRef.current?.focus({ preventScroll: true })
              } else {
                onSelect(combined)
                onClose()
              }
            }}
          >
            {primaryLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function DateField({
  label,
  kind = 'date',
  value,
  onChange,
  min,
  max,
  disabled = false,
  timezone,
  precision = 'minute',
}: {
  label: string
  kind?: DateKind
  value: string
  onChange: (value: string) => void
  min?: string
  max?: string
  disabled?: boolean
  timezone?: string
  precision?: TimePrecision
}) {
  const id = useId()
  const desktop = useDesktopCalendar()
  const [open, setOpen] = useState(false)
  const [panelRevision, setPanelRevision] = useState(0)
  const [touched, setTouched] = useState(false)
  const canonical = value.replace('T', ' ')
  const comparable = comparableDateValue(canonical, kind)
  const valid =
    isDateValue(canonical, kind, precision) &&
    (!canonical ||
      ((!min || comparable >= comparableDateValue(min, kind)) &&
        (!max || comparable <= comparableDateValue(max, kind))))
  const invalid = touched && !valid
  const PickerIcon = kind === 'time' ? Clock : CalendarDays
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <Label htmlFor={id} className="min-w-0">
          {label}
        </Label>
        {timezone && (
          <span
            id={id + '-timezone'}
            className="min-w-0 truncate text-xs leading-5 text-muted-foreground"
          >
            {timezone}
          </span>
        )}
      </div>
      <PickerSurface
        desktop={desktop}
        calendarSurface={kind !== 'time'}
        label={label}
        description={kind !== 'date' ? timezone : undefined}
        open={open}
        onOpenChange={(next) => {
          if (next && !open) setPanelRevision((v) => v + 1)
          setOpen(next)
        }}
        trigger={
          <Button
            type="button"
            variant="text"
            size="icon"
            aria-label={'Choose ' + label}
            disabled={disabled}
            className="portal-input-affordance absolute right-0 top-0"
          >
            <PickerIcon />
          </Button>
        }
        anchor={(trigger) => (
          <div className="relative">
            <Input
              id={id}
              value={canonical}
              placeholder={formatLabel(kind, precision)}
              className="portal-date-input tabular-nums"
              data-has-value={!!canonical}
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid}
              aria-describedby={
                [timezone ? id + '-timezone' : '', invalid ? id + '-error' : '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onChange={(event) => onChange(event.target.value)}
              onBlur={() => {
                const normalized = normalizeTypedDateValue(
                  canonical,
                  kind,
                  precision,
                )
                if (normalized !== undefined && normalized !== value)
                  onChange(normalized)
                setTouched(true)
              }}
            />
            {canonical && (
              <Button
                type="button"
                size="icon-sm"
                variant="text"
                aria-label={'Clear ' + label}
                disabled={disabled}
                className="portal-input-affordance portal-date-clear absolute"
                onClick={() => onChange('')}
              >
                <X />
              </Button>
            )}
            {trigger}
          </div>
        )}
      >
        <DatePickerPanel
          key={panelRevision}
          label={label}
          kind={kind}
          precision={precision}
          desktop={desktop}
          value={canonical}
          min={min}
          max={max}
          onSelect={(next) => {
            onChange(next)
            setTouched(true)
          }}
          onClose={() => setOpen(false)}
        />
      </PickerSurface>
      {invalid && (
        <p id={id + '-error'} className="text-xs text-destructive" role="alert">
          {kind === 'time'
            ? 'Enter valid 24h time (' +
              (precision === 'second'
                ? 'HH:mm:ss'
                : precision === 'optional'
                  ? 'HH:mm or HH:mm:ss'
                  : 'HH:mm') +
              ')' +
              (min || max ? ' within the allowed range.' : '.')
            : 'Enter a valid ' +
              formatLabel(kind, precision) +
              ' value within the allowed range.'}
        </p>
      )}
    </div>
  )
}
type DateRangeMessages = {
  from: string
  to: string
  cancel: string
  done: string
  reversed: string
  invalid: string
  outside: string
  selectStart: string
  selectEnd: string
  selected: (days: number) => string
}
const defaultDateRangeMessages: DateRangeMessages = {
  from: 'From',
  to: 'To',
  cancel: 'Cancel',
  done: 'Done',
  reversed: 'End must not precede start.',
  invalid: 'Choose valid dates.',
  outside: 'Choose dates within the allowed period.',
  selectStart: 'Select start date.',
  selectEnd: 'Select end date.',
  selected: (days) => days + (days === 1 ? ' day selected' : ' days selected'),
}

function RangeSelectionSummary({
  label,
  start,
  end,
  messages = defaultDateRangeMessages,
  startClock,
  endClock,
}: {
  label: string
  start: string
  end: string
  messages?: DateRangeMessages
  startClock?: string
  endClock?: string
}) {
  return (
    <PickerSelectionSummary
      label={label}
      items={[
        {
          label: messages.from,
          value: start,
          emptyLabel: messages.selectStart,
          detail:
            startClock === undefined
              ? undefined
              : startClock || 'Time not selected',
        },
        {
          label: messages.to,
          value: end,
          emptyLabel: messages.selectEnd,
          detail:
            endClock === undefined
              ? undefined
              : endClock || 'Time not selected',
        },
      ]}
    />
  )
}

function RangeDateEditor({
  label,
  start,
  end,
  onChange,
  month,
  onMonthChange,
  min,
  max,
  messages = defaultDateRangeMessages,
  showSummary = true,
}: {
  label: string
  start: string
  end: string
  onChange: (range: { start: string; end: string }) => void
  month: Date
  onMonthChange: (month: Date) => void
  min?: string
  max?: string
  messages?: DateRangeMessages
  showSummary?: boolean
}) {
  const range = compareRange(start, end, 'date')
  const from = rangeDateInBounds(start, min, max)
    ? parseDateOnly(start)
    : undefined
  const to = rangeDateInBounds(end, min, max) ? parseDateOnly(end) : undefined
  const first = min ? parseDateOnly(min) : undefined
  const last = max ? parseDateOnly(max) : undefined
  const disabledDays = [
    ...(first ? [{ before: first }] : []),
    ...(last ? [{ after: last }] : []),
  ]
  return (
    <div className="portal-range-date-editor">
      {showSummary && (
        <RangeSelectionSummary
          label={label}
          start={from ? start : ''}
          end={to ? end : ''}
          messages={messages}
        />
      )}
      <Calendar
        mode="range"
        captionLayout="dropdown"
        navLayout="around"
        {...calendarNavigationBounds(month, first, last)}
        className="portal-range-calendar"
        weekStartsOn={1}
        numberOfMonths={1}
        showOutsideDays={false}
        disabled={disabledDays}
        excludeDisabled
        selected={
          from
            ? { from, to: range === 'valid' ? to : undefined }
            : to
              ? { from: to, to: undefined }
              : undefined
        }
        month={month}
        onMonthChange={onMonthChange}
        onSelect={(selection) =>
          onChange({
            start: selection?.from ? formatDateOnly(selection.from) : '',
            end: selection?.to ? formatDateOnly(selection.to) : '',
          })
        }
      />
    </div>
  )
}
function DateRangePanel({
  label,
  initial,
  onApply,
  onClose,
  min,
  max,
  validate,
  messages = defaultDateRangeMessages,
}: {
  label: string
  initial: { start: string; end: string }
  onApply: (range: { start: string; end: string }) => void
  onClose: () => void
  min?: string
  max?: string
  validate?: (range: { start: string; end: string }) => boolean
  messages?: DateRangeMessages
}) {
  const [{ start, end }, onChange] = useState(initial)
  const [month, setMonth] = useState(
    () =>
      (rangeDateInBounds(initial.start, min, max)
        ? parseDateOnly(initial.start)
        : undefined) ??
      (rangeDateInBounds(initial.end, min, max)
        ? parseDateOnly(initial.end)
        : undefined) ??
      (max ? parseDateOnly(max) : undefined) ??
      (min ? parseDateOnly(min) : undefined) ??
      new Date(),
  )
  const range = compareRange(start, end, 'date')
  const from = parseDateOnly(start),
    to = parseDateOnly(end)
  const inBounds =
    rangeDateInBounds(start, min, max) && rangeDateInBounds(end, min, max)
  const suppliedOutside =
    (!!from && !rangeDateInBounds(start, min, max)) ||
    (!!to && !rangeDateInBounds(end, min, max))
  const valid =
    range === 'valid' && inBounds && (validate?.({ start, end }) ?? true)
  const outside = suppliedOutside || (range === 'valid' && !valid)
  const invalidStatus = range === 'reversed' || range === 'invalid' || outside
  const dayCount =
    valid && from && to
      ? Math.round((to.getTime() - from.getTime()) / 86400000) + 1
      : 0
  return (
    <div className="portal-range-panel portal-date-range-panel">
      <RangeDateEditor
        label={label}
        start={start}
        end={end}
        onChange={onChange}
        month={month}
        onMonthChange={setMonth}
        min={min}
        max={max}
        messages={messages}
      />
      <div className="portal-picker-actions portal-range-footer flex flex-wrap justify-between items-center gap-2 border-t pt-2">
        <span
          className={cn(
            'portal-range-summary min-w-0 text-xs text-muted-foreground',
            valid && 'portal-range-summary-selected',
            invalidStatus && 'text-destructive',
          )}
          aria-live="polite"
        >
          {range === 'reversed'
            ? messages.reversed
            : range === 'invalid'
              ? messages.invalid
              : outside
                ? messages.outside
                : dayCount > 0
                  ? messages.selected(dayCount)
                  : start
                    ? messages.selectEnd
                    : messages.selectStart}
        </span>
        <div className="flex items-center gap-2 ml-auto">
          <Button size="sm" variant="outline" onClick={onClose}>
            {messages.cancel}
          </Button>
          <Button
            size="sm"
            disabled={!valid}
            onClick={() => {
              if (!valid) return
              onApply({ start, end })
              onClose()
            }}
          >
            {messages.done}
          </Button>
        </div>
      </div>
    </div>
  )
}

type RangeEndpoint = 'start' | 'end'

function DateTimeRangePanel({
  label,
  desktop,
  initial,
  precision,
  onApply,
  onClose,
}: {
  label: string
  desktop: boolean
  initial: { start: string; end: string }
  precision: TimePrecision
  onApply: (range: { start: string; end: string }) => void
  onClose: () => void
}) {
  const initialStart = splitDateTime(initial.start)
  const initialEnd = splitDateTime(initial.end)
  const [dates, setDates] = useState({
    start: initialStart.date,
    end: initialEnd.date,
  })
  const [times, setTimes] = useState({
    start: initialStart.time,
    end: initialEnd.time,
  })
  const [seconds, setSeconds] = useState(() => ({
    start:
      precision === 'second' ||
      (precision === 'optional' && initialStart.time.split(':').length === 3),
    end:
      precision === 'second' ||
      (precision === 'optional' && initialEnd.time.split(':').length === 3),
  }))
  const retainedSeconds = useRef({
    start: initialStart.time.split(':')[2] ?? '00',
    end: initialEnd.time.split(':')[2] ?? '00',
  })
  const [month, setMonth] = useState(
    () =>
      parseDateOnly(initialStart.date) ??
      parseDateOnly(initialEnd.date) ??
      new Date(),
  )
  const [pane, setPane] = useState('dates')
  const [endpoint, setEndpoint] = useState<RangeEndpoint>('start')
  const datesTabRef = useRef<HTMLButtonElement>(null)
  const timesTabRef = useRef<HTMLButtonElement>(null)
  const startTimeTabRef = useRef<HTMLButtonElement>(null)
  const endTimeTabRef = useRef<HTMLButtonElement>(null)
  const precisionId = useId()
  const dateRange = compareRange(dates.start, dates.end, 'date')
  const startPrecision = seconds.start ? 'second' : 'minute'
  const endPrecision = seconds.end ? 'second' : 'minute'
  const startClock = canonicalTime(times.start, startPrecision)
  const endClock = canonicalTime(times.end, endPrecision)
  const { start, end, status } = resolveDateTimeRangeDraft(
    {
      startDate: dates.start,
      endDate: dates.end,
      startTime: times.start,
      endTime: times.end,
    },
    startPrecision,
    endPrecision,
  )
  const valid = status === 'valid'
  const currentTime = times[endpoint]
  const currentClock = endpoint === 'start' ? startClock : endClock
  const currentSeconds = seconds[endpoint]
  const [hour = '', minute = '', second = ''] = currentTime.split(':')
  const unsupportedPrecision =
    currentTime.split(':').length > (currentSeconds ? 3 : 2)
  const invalidClock =
    hour && normalizeTimePart(hour, 23) === undefined
      ? 'Hour must be 00–23.'
      : minute && normalizeTimePart(minute, 59) === undefined
        ? 'Minute must be 00–59.'
        : currentSeconds &&
            second &&
            normalizeTimePart(second, 59) === undefined
          ? 'Second must be 00–59.'
          : unsupportedPrecision
            ? 'Unsupported time precision. Clear this clock to edit it.'
            : ''
  const feedback =
    dateRange === 'invalid'
      ? 'Enter valid dates.'
      : dateRange === 'reversed'
        ? 'End date must not precede start.'
        : dateRange === 'incomplete'
          ? dates.start
            ? 'Select end date.'
            : 'Select start date.'
          : invalidClock
            ? invalidClock
            : !startClock
              ? 'Choose start time.'
              : !endClock
                ? 'Choose end time.'
                : status === 'reversed'
                  ? 'End must be on or after start.'
                  : valid
                    ? 'Ready to apply.'
                    : 'Complete both endpoints.'
  function changeTimePart(index: number, next: string) {
    // Capture endpoint in the state updater to avoid applying a pending scroll
    // from one wheel to the other endpoint after switching tabs.
    setTimes((current) => {
      const parts = current[endpoint].split(':')
      while (parts.length < (currentSeconds ? 3 : 2)) parts.push('')
      parts[index] = next
      return { ...current, [endpoint]: parts.join(':') }
    })
  }
  function toggleSeconds(next: boolean) {
    const [h = '', m = '', s] = times[endpoint].split(':')
    if (!next && s !== undefined) retainedSeconds.current[endpoint] = s
    setSeconds((current) => ({ ...current, [endpoint]: next }))
    setTimes((current) => ({
      ...current,
      [endpoint]: next
        ? [h, m, retainedSeconds.current[endpoint]].join(':')
        : [h, m].join(':'),
    }))
  }
  function goPane(next: 'dates' | 'times') {
    setPane(next)
    const trigger = next === 'dates' ? datesTabRef : timesTabRef
    trigger.current?.focus({ preventScroll: true })
  }
  function goEndpoint(next: RangeEndpoint) {
    setEndpoint(next)
    const trigger = next === 'start' ? startTimeTabRef : endTimeTabRef
    trigger.current?.focus({ preventScroll: true })
  }
  const chooseDates = !desktop && pane === 'times' && dateRange !== 'valid'
  const chooseTimes =
    !desktop && pane === 'dates' && dateRange === 'valid' && !valid
  const chooseOtherTime =
    !chooseDates &&
    !chooseTimes &&
    dateRange === 'valid' &&
    (desktop || pane === 'times') &&
    !!currentClock &&
    (endpoint === 'start' ? !endClock : !startClock)
  const primaryLabel = chooseDates
    ? 'Choose dates'
    : chooseTimes
      ? 'Next: times'
      : chooseOtherTime
        ? endpoint === 'start'
          ? 'Next: end'
          : 'Choose start'
        : 'Apply'
  const dateEditor = (
    <RangeDateEditor
      label={label}
      start={dates.start}
      end={dates.end}
      onChange={setDates}
      month={month}
      onMonthChange={setMonth}
      showSummary={desktop}
    />
  )
  const timeEditor = (
    <div className="portal-datetime-range-time">
      <Tabs
        value={endpoint}
        onValueChange={(next) => setEndpoint(next as RangeEndpoint)}
        className="portal-range-endpoint-tabs"
      >
        <TabsList className="w-full">
          <TabsTrigger
            ref={startTimeTabRef}
            value="start"
            aria-label="Start time"
          >
            <span>Start time</span>
            <strong>{startClock || 'Not selected'}</strong>
          </TabsTrigger>
          <TabsTrigger ref={endTimeTabRef} value="end" aria-label="End time">
            <span>End time</span>
            <strong>{endClock || 'Not selected'}</strong>
          </TabsTrigger>
        </TabsList>
        {(['start', 'end'] as const).map((part) => (
          <TabsContent key={part} value={part}>
            {endpoint === part && (
              <div className="portal-time-editor">
                {((precision === 'optional' && !desktop) ||
                  unsupportedPrecision) && (
                  <div className="portal-time-header">
                    {unsupportedPrecision && (
                      <Button
                        type="button"
                        variant="text"
                        size="sm"
                        onClick={() =>
                          setTimes((current) => ({
                            ...current,
                            [endpoint]: '',
                          }))
                        }
                      >
                        Clear invalid time
                      </Button>
                    )}
                    {precision === 'optional' && !desktop && (
                      <div className="portal-time-precision ml-auto">
                        <Label htmlFor={precisionId}>Seconds</Label>
                        <Switch
                          id={precisionId}
                          checked={currentSeconds}
                          onCheckedChange={toggleSeconds}
                        />
                      </div>
                    )}
                  </div>
                )}
                <TimeOptions
                  key={endpoint}
                  value={currentTime}
                  onChange={changeTimePart}
                  seconds={currentSeconds}
                />
                <div className="portal-time-help text-xs text-muted-foreground">
                  {desktop && precision === 'optional' ? (
                    <>
                      <span>Scroll or type · 24h</span>
                      <div className="portal-time-precision">
                        <Label htmlFor={precisionId}>Seconds</Label>
                        <Switch
                          id={precisionId}
                          checked={currentSeconds}
                          onCheckedChange={toggleSeconds}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <span>Scroll, tap, or type</span>
                      <span>{currentSeconds ? 'HH:mm:ss' : 'HH:mm'} · 24h</span>
                    </>
                  )}
                </div>
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
  return (
    <div
      className="portal-range-panel portal-datetime-range-panel"
      data-time-precision={precision}
    >
      {desktop ? (
        <div className="portal-datetime-range-columns">
          {dateEditor}
          {timeEditor}
        </div>
      ) : (
        <Tabs
          value={pane}
          onValueChange={setPane}
          className="portal-datetime-tabs portal-datetime-range-tabs"
        >
          <TabsList variant="line" className="w-full">
            <TabsTrigger ref={datesTabRef} value="dates">
              Dates
            </TabsTrigger>
            <TabsTrigger ref={timesTabRef} value="times">
              Times
            </TabsTrigger>
          </TabsList>
          <RangeSelectionSummary
            label={label}
            start={parseDateOnly(dates.start) ? dates.start : ''}
            end={parseDateOnly(dates.end) ? dates.end : ''}
            startClock={startClock}
            endClock={endClock}
          />
          <div className="portal-datetime-range-stage">
            <TabsContent value="dates">{dateEditor}</TabsContent>
            <TabsContent value="times">{timeEditor}</TabsContent>
          </div>
        </Tabs>
      )}
      <div className="portal-picker-actions portal-time-footer border-t pt-2">
        <p
          className={cn(
            'portal-time-status text-xs text-muted-foreground',
            valid && !invalidClock && 'sr-only',
            (status === 'reversed' ||
              dateRange === 'invalid' ||
              !!invalidClock) &&
              'text-destructive',
          )}
          aria-live="polite"
        >
          {feedback}
        </p>
        <div className="portal-time-actions flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={
              !valid && !chooseDates && !chooseTimes && !chooseOtherTime
            }
            onClick={() => {
              if (chooseDates) goPane('dates')
              else if (chooseTimes) {
                const next = !startClock
                  ? 'start'
                  : !endClock
                    ? 'end'
                    : endpoint
                setEndpoint(next)
                goPane('times')
              } else if (chooseOtherTime)
                goEndpoint(endpoint === 'start' ? 'end' : 'start')
              else if (valid) {
                onApply({ start, end })
                onClose()
              }
            }}
          >
            {primaryLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
function MultipleDatePanel({
  label,
  initial,
  onApply,
  onClose,
}: {
  label: string
  initial: readonly string[]
  onApply: (values: string[]) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(
    () => normalizeDateSelection(initial) ?? [],
  )
  const [month, setMonth] = useState(
    () => parseDateOnly(draft[0] ?? '') ?? new Date(),
  )
  const [entry, setEntry] = useState('')
  const parsedEntry = parseDateOnly(entry)
  const duplicateEntry = draft.includes(entry)
  const invalidEntry = !!entry && !parsedEntry

  function addDate() {
    if (!parsedEntry || duplicateEntry) return
    setDraft(normalizeDateSelection([...draft, entry]) ?? draft)
    setMonth(parsedEntry)
    setEntry('')
  }
  return (
    <div className="portal-multiple-date-panel space-y-2">
      <p className="text-xs text-muted-foreground">
        Choose individual dates, in any order.
      </p>
      <div className="space-y-1.5">
        <div className="portal-multiple-date-entry flex gap-2">
          <Input
            aria-label={label + ' manual date'}
            value={entry}
            placeholder="YYYY-MM-DD"
            aria-invalid={invalidEntry}
            controlSize="sm"
            className="font-mono"
            onChange={(event) => setEntry(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addDate()
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!parsedEntry || duplicateEntry}
            onClick={addDate}
          >
            Add
          </Button>
        </div>
        {invalidEntry && (
          <p className="text-xs text-destructive" role="alert">
            Enter a valid calendar date.
          </p>
        )}
        {!!entry && duplicateEntry && (
          <p className="text-xs text-muted-foreground" role="status">
            Date already selected.
          </p>
        )}
      </div>
      <Calendar
        mode="multiple"
        captionLayout="dropdown"
        navLayout="around"
        {...calendarNavigationBounds(month)}
        className="portal-multiple-date-calendar"
        weekStartsOn={1}
        showOutsideDays={false}
        month={month}
        onMonthChange={setMonth}
        selected={draft.flatMap((value) => {
          const date = parseDateOnly(value)
          return date ? [date] : []
        })}
        onSelect={(dates) =>
          setDraft(
            normalizeDateSelection((dates ?? []).map(formatDateOnly)) ?? draft,
          )
        }
      />
      <div className="border-t pt-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-xs font-medium"
            role="status"
            aria-live="polite"
          >
            {draft.length} {draft.length === 1 ? 'date' : 'dates'} selected
          </span>
          {!!draft.length && (
            <Button
              type="button"
              variant="text"
              size="sm"
              onClick={() => setDraft([])}
            >
              Clear dates
            </Button>
          )}
        </div>
        {!!draft.length && (
          <div
            className="portal-multiple-date-chips flex flex-wrap gap-1.5 overflow-y-auto max-h-28"
            aria-label="Selected dates"
          >
            {draft.map((value) => (
              <Badge
                variant="secondary"
                key={value}
                className="rounded-md gap-1 py-0 pr-0 pl-2 font-mono"
              >
                {value}
                <Button
                  type="button"
                  variant="text"
                  size="icon-sm"
                  className="portal-input-affordance"
                  aria-label={'Remove ' + value}
                  onClick={() =>
                    setDraft(draft.filter((item) => item !== value))
                  }
                >
                  <X />
                </Button>
              </Badge>
            ))}
          </div>
        )}
      </div>
      <div className="flex gap-2 border-t pt-3">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="button"
          className="flex-1"
          disabled={!!entry}
          onClick={() => {
            onApply(draft)
            onClose()
          }}
        >
          Apply
        </Button>
      </div>
    </div>
  )
}

/** Non-contiguous dates; never interpret the first/last date as a range. */
export function MultipleDateField({
  label,
  values,
  onChange,
  disabled = false,
}: {
  label: string
  values: readonly string[]
  onChange: (values: string[]) => void
  disabled?: boolean
}) {
  const desktop = useDesktopCalendar()
  const [open, setOpen] = useState(false)
  const [revision, setRevision] = useState(0)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selected = normalizeDateSelection(values)
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm leading-5 font-medium">{label}</legend>
      <PickerSurface
        desktop={desktop}
        calendarSurface
        label={label}
        open={open && !disabled}
        onOpenChange={(next) => {
          if (next && !open) setRevision((value) => value + 1)
          setOpen(next)
        }}
        trigger={
          <button
            ref={triggerRef}
            type="button"
            disabled={disabled}
            className="portal-range-trigger rounded-lg focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            aria-label={
              'Choose ' +
              label +
              (values.length ? ': ' + values.length + ' selected' : '')
            }
            aria-invalid={!selected}
          >
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-sm',
                !values.length && 'text-muted-foreground',
              )}
            >
              {values.length === 1
                ? values[0]
                : values.length
                  ? values.length + ' dates selected'
                  : 'Select dates'}
            </span>
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          </button>
        }
        anchor={(trigger) => (
          <div className="relative flex min-w-0 items-center rounded-lg border border-input bg-card">
            {trigger}
            {!!values.length && !disabled && (
              <Button
                type="button"
                size="icon-sm"
                variant="text"
                className="portal-input-affordance mr-1"
                aria-label={'Clear ' + label}
                onClick={() => {
                  onChange([])
                  triggerRef.current?.focus({ preventScroll: true })
                }}
              >
                <X />
              </Button>
            )}
          </div>
        )}
      >
        <MultipleDatePanel
          key={revision}
          label={label}
          initial={values}
          onApply={onChange}
          onClose={() => setOpen(false)}
        />
      </PickerSurface>
      {!selected && (
        <p role="alert" className="text-xs text-destructive">
          Invalid calendar dates. Choose valid dates.
        </p>
      )}
      {!!selected?.length && (
        <p
          className="text-xs text-muted-foreground"
          title={selected.join(', ')}
        >
          {selected.slice(0, 4).map((value, index) => (
            <span className="inline-block whitespace-nowrap mr-1" key={value}>
              {value}
              {index < Math.min(selected.length, 4) - 1 ? ',' : ''}
            </span>
          ))}
          {selected.length > 4 ? '+' + (selected.length - 4) + ' more' : ''}
        </p>
      )}
    </fieldset>
  )
}

export function DateRange({
  label,
  kind = 'date',
  start,
  end,
  onChange,
  timezone,
  allowOvernight = false,
  precision = 'minute',
  toolbarText,
  min,
  max,
  help,
  validate,
  dateMessages,
}: {
  label: string
  kind?: DateKind
  start: string
  end: string
  onChange: (range: { start: string; end: string }) => void
  timezone?: string
  allowOvernight?: boolean
  precision?: TimePrecision
  toolbarText?: string
  min?: string
  max?: string
  help?: string
  validate?: (range: { start: string; end: string }) => boolean
  dateMessages?: DateRangeMessages
}) {
  const desktop = useDesktopCalendar()
  const [open, setOpen] = useState(false)
  const [panelRevision, setPanelRevision] = useState(0)
  const range = compareRange(start, end, kind, allowOvernight, precision)
  return (
    <fieldset className={cn('min-w-0', !toolbarText && 'space-y-2')}>
      <legend
        className={toolbarText ? 'sr-only' : 'text-sm leading-5 font-medium'}
      >
        {label}
        {kind === 'datetime-local' && timezone && (
          <span className="ml-2 text-xs leading-5 font-normal text-muted-foreground">
            {timezone}
          </span>
        )}
      </legend>
      {kind !== 'time' ? (
        <PickerSurface
          desktop={desktop}
          calendarSurface
          label={label}
          description={kind === 'date' ? help : timezone}
          open={open}
          onOpenChange={(next) => {
            if (next && !open) setPanelRevision((v) => v + 1)
            setOpen(next)
          }}
          trigger={
            toolbarText ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={label + ': ' + toolbarText}
                className="w-full min-w-0 justify-between gap-2 px-2.5 max-sm:min-h-11"
              >
                <CalendarDays aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 whitespace-nowrap">{toolbarText}</span>
                <ChevronDown aria-hidden className="size-4 shrink-0" />
              </Button>
            ) : (
              <button
                type="button"
                className={cn(
                  'portal-range-trigger',
                  kind === 'datetime-local' && 'portal-datetime-range-trigger',
                )}
                aria-label={
                  'Choose ' +
                  label +
                  (start || end
                    ? ': ' + (start || 'not set') + ' to ' + (end || 'not set')
                    : '')
                }
              >
                <span
                  className={cn(
                    'portal-range-value',
                    kind === 'datetime-local' && 'portal-datetime-range-value',
                    !start && !end && 'text-muted-foreground',
                  )}
                >
                  {kind === 'datetime-local' && !start && !end ? (
                    <span className="portal-range-placeholder">
                      Select date and time range
                    </span>
                  ) : (
                    <>
                      <span>
                        {start || (kind === 'date' ? 'YYYY-MM-DD' : 'Start')}
                      </span>
                      <span aria-hidden="true">→</span>
                      <span>
                        {end || (kind === 'date' ? 'YYYY-MM-DD' : 'End')}
                      </span>
                    </>
                  )}
                </span>
                <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
              </button>
            )
          }
          anchor={(trigger) =>
            toolbarText ? (
              <div className="min-w-0">{trigger}</div>
            ) : (
              <div className="relative flex min-w-0 items-center rounded-lg border border-input bg-card">
                {trigger}
                {(start || end) && (
                  <Button
                    variant="text"
                    size="icon-sm"
                    aria-label={'Clear ' + label}
                    className="portal-input-affordance mr-1"
                    onClick={() => onChange({ start: '', end: '' })}
                  >
                    <X />
                  </Button>
                )}
              </div>
            )
          }
        >
          {kind === 'date' ? (
            <DateRangePanel
              key={panelRevision}
              label={label}
              initial={{ start, end }}
              min={min}
              max={max}
              validate={validate}
              messages={dateMessages}
              onApply={onChange}
              onClose={() => setOpen(false)}
            />
          ) : (
            <DateTimeRangePanel
              key={panelRevision}
              label={label}
              desktop={desktop}
              initial={{ start, end }}
              precision={precision}
              onApply={onChange}
              onClose={() => setOpen(false)}
            />
          )}
        </PickerSurface>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <DateField
            label="From"
            kind={kind}
            precision={precision}
            timezone={timezone}
            value={start}
            max={
              !allowOvernight && end && isDateValue(end, kind, precision)
                ? end
                : undefined
            }
            onChange={(value) => onChange({ start: value, end })}
          />
          <DateField
            label="To"
            kind={kind}
            precision={precision}
            timezone={timezone}
            value={end}
            min={
              !allowOvernight && start && isDateValue(start, kind, precision)
                ? start
                : undefined
            }
            onChange={(value) => onChange({ start, end: value })}
          />
        </div>
      )}
      {range === 'invalid' && (
        <p role="alert" className="text-xs text-destructive">
          Enter a valid start and end.
        </p>
      )}
      {range === 'reversed' && (
        <p role="alert" className="text-xs text-destructive">
          End must be on or after start.
        </p>
      )}
      {range === 'overnight' && (
        <p className="text-xs text-muted-foreground">
          Overnight window (+1 day).
        </p>
      )}
    </fieldset>
  )
}
