import { useState, type CSSProperties, type ReactNode } from 'react'
import { CircleCheck, Palette as PaletteIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { useTheme } from '@/lib/theme-context'
import { useAuthLanguage } from '@/features/auth'
import { AuthPanelPreview, BrandMark } from '../components/branding-media'
import {
  defaultPalette,
  effectiveColor,
  fields,
  paletteIssues,
  paletteStyles,
  safeSuggestion,
  templates,
  type ColorField,
  type Mode,
  type Palette,
} from './palette'

const names = {
  portal: [
    'Portal (Default)',
    'Portal (Bawaan)',
    'Classic blue',
    'Biru klasik',
  ],
  neutral: ['Neutral', 'Neutral', 'Pure gray', 'Abu-abu netral'],
  stone: ['Stone', 'Stone', 'Warm gray', 'Abu-abu hangat'],
  zinc: ['Zinc', 'Zinc', 'Cool gray', 'Abu-abu sejuk'],
  mauve: ['Mauve', 'Mauve', 'Soft plum', 'Ungu lembut'],
  olive: ['Olive', 'Olive', 'Muted sage', 'Hijau lembut'],
  mist: ['Mist', 'Mist', 'Slate blue', 'Biru batu'],
  taupe: ['Taupe', 'Taupe', 'Warm earth', 'Cokelat hangat'],
} as const
const labels = {
  main: [
    'Main color',
    'Warna utama',
    'Buttons, links, and active highlights',
    'Tombol, tautan, dan pilihan aktif',
  ],
  background: [
    'Background',
    'Latar belakang',
    'Page and card surfaces',
    'Permukaan halaman dan kartu',
  ],
  text: ['Text', 'Teks', 'Headings and body copy', 'Judul dan isi teks'],
  borders: [
    'Borders',
    'Garis tepi',
    'Lines, dividers, and input edges',
    'Garis, pemisah, dan tepi input',
  ],
} as const
const quickColors = [
  '#35507A',
  '#1D4ED8',
  '#0F766E',
  '#166534',
  '#4338CA',
  '#6D28D9',
  '#92400E',
  '#BE123C',
  '#0369A1',
  '#475569',
  '#18181B',
  '#FFFFFF',
]

function Picker({
  color,
  label,
  disabled,
  change,
}: {
  color: string
  label: string
  disabled: boolean
  change: (color: string) => void
}) {
  const { t } = useAuthLanguage()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="min-h-11 min-w-11 shrink-0"
          disabled={disabled}
          aria-label={label}
        >
          <span
            className="size-7 rounded-md border"
            style={{ backgroundColor: color }}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(300px,calc(100vw-2rem))] space-y-3"
      >
        <p className="font-medium">{t('Pick a color', 'Pilih warna')}</p>
        <div className="grid grid-cols-4 gap-2">
          {quickColors.map((value) => (
            <Button
              key={value}
              type="button"
              variant="outline"
              className="relative min-h-11 p-1"
              aria-label={value}
              aria-pressed={value === color}
              onClick={() => change(value)}
            >
              <span
                className="size-full min-h-8 rounded-sm"
                style={{ backgroundColor: value }}
              />
              {value === color && (
                <CircleCheck className="absolute size-4 bg-white rounded-full text-black" />
              )}
            </Button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          {t('Choose another color', 'Pilih warna lain')}
          <Input
            type="color"
            className="h-11 w-20 p-1"
            value={color}
            onChange={(e) => change(e.target.value.toUpperCase())}
          />
        </label>
      </PopoverContent>
    </Popover>
  )
}

export function PaletteCard({
  palette,
  disabled,
  change,
  name,
  tagline,
  logoSrc,
  artworkSrc,
  brandingControls,
}: {
  palette: Palette
  disabled: boolean
  change: (next: Palette) => void
  name: string
  tagline: string
  logoSrc?: string
  artworkSrc?: string
  brandingControls: ReactNode
}) {
  const { t } = useAuthLanguage()
  const { resolvedTheme } = useTheme()
  const [mode, setMode] = useState<Mode>(resolvedTheme)
  const [view, setView] = useState<'workspace' | 'signin'>('workspace')
  const [customize, setCustomize] = useState(false)
  const currentIssues = paletteIssues(palette, mode)
  const otherIssues = paletteIssues(
    palette,
    mode === 'light' ? 'dark' : 'light',
  )
  const customized = fields.some(
    (field) => palette.light[field] !== null || palette.dark[field] !== null,
  )
  const setColor = (field: ColorField, color: string | null) =>
    change({ ...palette, [mode]: { ...palette[mode], [field]: color } })
  return (
    <Card className="gap-0 py-0">
      <CardHeader
        variant="section"
        className="flex flex-wrap items-start justify-between gap-3"
      >
        <div className="min-w-0 space-y-1">
          <CardTitle>
            {t('Branding & appearance', 'Merek dan tampilan')}
          </CardTitle>
          <CardDescription>
            {t(
              'Identity, sign-in artwork, and color theme across your workspace.',
              'Identitas, ilustrasi masuk, dan tema warna ruang kerja.',
            )}
          </CardDescription>
        </div>
        {(palette.template !== 'portal' || customized) && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => change(defaultPalette())}
          >
            {t('Reset colors', 'Atur ulang warna')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div
          data-slot="application-branding-row"
          className="grid min-w-0 items-stretch gap-4 xl:grid-cols-2"
        >
          <div
            data-slot="application-branding-controls"
            className="min-w-0 space-y-4"
          >
            {brandingControls}
          </div>
          <div
            data-slot="application-appearance-preview"
            className="flex min-w-0 flex-col gap-3 rounded-xl border bg-muted/40 p-3 sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 max-[380px]:w-full">
                <div
                  role="group"
                  aria-label={t('Preview screen', 'Layar pratinjau')}
                  className="flex gap-1 rounded-lg border bg-card p-1 max-[380px]:w-full"
                >
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11 px-2 max-[380px]:flex-1 sm:min-h-9 sm:px-3"
                    variant={view === 'workspace' ? 'secondary' : 'ghost'}
                    aria-pressed={view === 'workspace'}
                    onClick={() => setView('workspace')}
                  >
                    {t('Workspace', 'Ruang kerja')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11 px-2 max-[380px]:flex-1 sm:min-h-9 sm:px-3"
                    variant={view === 'signin' ? 'secondary' : 'ghost'}
                    aria-pressed={view === 'signin'}
                    onClick={() => setView('signin')}
                  >
                    {t('Sign-in', 'Masuk')}
                  </Button>
                </div>
              </div>
              <div className="flex gap-1 rounded-lg border bg-card p-1 max-[380px]:w-full">
                {(['light', 'dark'] as const).map((value) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    className="min-h-11 px-2 max-[380px]:flex-1 sm:min-h-9 sm:px-3"
                    variant={mode === value ? 'secondary' : 'ghost'}
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                  >
                    {value === 'light'
                      ? t('Light', 'Terang')
                      : t('Dark', 'Gelap')}
                    {(value === mode ? currentIssues : otherIssues).length >
                      0 && (
                      <span
                        className="size-2 rounded-full bg-destructive"
                        aria-label={t('Needs attention', 'Perlu diperiksa')}
                      />
                    )}
                  </Button>
                ))}
              </div>
            </div>
            <div
              style={paletteStyles(palette, mode) as CSSProperties}
              data-slot="application-preview-frame"
              className="flex min-w-0 flex-1 flex-col"
            >
              {view === 'workspace' ? (
                <div className="flex min-h-[240px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card p-4 text-card-foreground sm:min-h-[300px] sm:p-5">
                  <div className="mb-4 flex min-w-0 items-center gap-3 border-b pb-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--portal-highlight-surface)] text-[var(--portal-highlight-fg)]">
                      <BrandMark src={logoSrc} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{name}</p>
                      <p className="text-xs text-muted-foreground break-words">
                        {tagline}
                      </p>
                    </div>
                  </div>
                  <div className="grid min-w-0 flex-1 gap-3 xl:grid-cols-[minmax(82px,0.8fr)_minmax(0,2fr)]">
                    <div className="flex min-w-0 flex-wrap gap-1 text-xs xl:flex-col xl:border-r xl:pr-3">
                      <span className="rounded-md px-2 py-1">
                        {t('Users', 'Pengguna')}
                      </span>
                      <span className="rounded-md bg-accent px-2 py-1 font-medium text-accent-foreground">
                        {t('Application', 'Aplikasi')}
                      </span>
                      <span className="rounded-md px-2 py-1">
                        {t('Security', 'Keamanan')}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-col gap-3">
                      <div className="rounded-lg border bg-card p-3">
                        <p className="font-medium text-sm">
                          {t('Workspace settings', 'Pengaturan ruang kerja')}
                        </p>
                        <div className="mt-2 rounded-md border border-input bg-background p-2 text-sm break-words">
                          {name}
                        </div>
                        {tagline && (
                          <div className="mt-2 rounded-md border border-input bg-background p-2 text-xs break-words text-muted-foreground">
                            {tagline}
                          </div>
                        )}
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-auto flex flex-wrap gap-2"
                      >
                        <span className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
                          {t('Save changes', 'Simpan perubahan')}
                        </span>
                        <span className="rounded-md border px-3 py-2 text-sm">
                          {t('Discard', 'Buang')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <AuthPanelPreview
                  name={name}
                  logoSrc={logoSrc}
                  src={artworkSrc}
                  stretch
                />
              )}
            </div>
          </div>
        </div>
        <div className="space-y-4 border-t pt-4">
          <div className="space-y-1">
            <p className="font-medium">{t('Color theme', 'Tema warna')}</p>
            <p className="text-sm text-muted-foreground">
              {t(
                'Pick a ready-to-use look for both light and dark screens.',
                'Pilih tampilan siap pakai untuk layar terang dan gelap.',
              )}
            </p>
          </div>
          <RadioGroup
            value={palette.template}
            disabled={disabled}
            onValueChange={(value) => {
              if (templates.includes(value as Palette['template']))
                change(defaultPalette(value as Palette['template']))
            }}
            className="grid grid-cols-2 gap-2 xl:grid-cols-4"
            aria-label={t('Color theme', 'Tema warna')}
          >
            {templates.map((template) => {
              const selected = palette.template === template
              const sample = defaultPalette(template)
              const label = names[template]
              return (
                <label
                  key={template}
                  className={
                    'flex min-h-[64px] min-w-0 cursor-pointer items-center gap-2 rounded-xl border p-2 focus-within:ring-2 focus-within:ring-ring sm:p-3 ' +
                    (selected
                      ? 'border-ring bg-accent'
                      : 'bg-card hover:bg-muted') +
                    (disabled ? ' cursor-default opacity-70' : '')
                  }
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-8 shrink-0 overflow-hidden rounded-lg border"
                  >
                    {(['light', 'dark'] as const).map((theme) => {
                      const style = paletteStyles(sample, theme)
                      return (
                        <span
                          key={theme}
                          className="flex flex-1 items-end justify-center pb-1"
                          style={{ backgroundColor: style['--card'] }}
                        >
                          <span
                            className="h-2 w-3 rounded-sm"
                            style={{ backgroundColor: style['--ring'] }}
                          />
                        </span>
                      )
                    })}
                  </span>
                  <span className="min-w-0 flex-1 break-words text-sm font-medium max-[380px]:text-xs">
                    {t(label[0], label[1])}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {selected && customized
                        ? t('Custom colors', 'Warna khusus')
                        : t(label[2], label[3])}
                    </span>
                  </span>
                  <RadioGroupItem
                    value={template}
                    className="max-[380px]:sr-only"
                    aria-label={t(label[0], label[1])}
                  />
                </label>
              )
            })}
          </RadioGroup>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => setCustomize((v) => !v)}
          aria-expanded={customize}
        >
          <PaletteIcon aria-hidden="true" />
          {customize
            ? t('Hide color options', 'Sembunyikan pilihan warna')
            : t('Customize colors', 'Sesuaikan warna')}
        </Button>
        {(customize || currentIssues.length > 0 || otherIssues.length > 0) && (
          <div className="space-y-3 rounded-xl border bg-muted/40 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">
                {t('Customize colors', 'Sesuaikan warna')} (
                {mode === 'light' ? t('Light', 'Terang') : t('Dark', 'Gelap')})
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => change(defaultPalette(palette.template))}
              >
                {t('Reset custom colors', 'Atur ulang warna khusus')}
              </Button>
            </div>
            {otherIssues.length > 0 && (
              <p className="text-sm text-destructive" role="alert">
                {t(
                  'Some colors in the other screen mode need attention.',
                  'Beberapa warna pada mode layar lain perlu diperiksa.',
                )}
              </p>
            )}
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
              {fields.map((field) => {
                const label = labels[field],
                  issue = currentIssues.includes(field)
                return (
                  <div
                    key={field}
                    className={
                      'min-w-0 space-y-3 rounded-xl border bg-card p-3 ' +
                      (issue ? 'border-destructive' : '')
                    }
                  >
                    <div className="flex min-w-0 items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-sm">
                          {t(label[0], label[1])}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t(label[2], label[3])}
                        </p>
                      </div>
                      <Picker
                        color={effectiveColor(palette, mode, field)}
                        label={t(label[0], label[1])}
                        disabled={disabled}
                        change={(value) => setColor(field, value)}
                      />
                    </div>
                    {issue && (
                      <div
                        className="space-y-2 border-t border-destructive/30 pt-2 text-sm text-destructive"
                        role="alert"
                      >
                        <p className="font-medium">
                          {field === 'text'
                            ? t('Text is hard to read', 'Teks sulit dibaca')
                            : t(
                                'This color is hard to see',
                                'Warna ini sulit terlihat',
                              )}
                        </p>
                        <p>
                          {t(
                            'Try a different color so everyone can read it.',
                            'Coba warna lain agar semua orang dapat membacanya.',
                          )}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={disabled}
                          onClick={() =>
                            setColor(
                              field,
                              field === 'background'
                                ? null
                                : safeSuggestion(palette, mode),
                            )
                          }
                        >
                          {t(
                            'Use suggested color',
                            'Gunakan warna yang disarankan',
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {t(
            'Alert colors and typography stay consistent across all themes.',
            'Warna pemberitahuan dan tipografi tetap konsisten di semua tema.',
          )}
        </p>
      </CardContent>
    </Card>
  )
}
