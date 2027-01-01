import type { ApplicationAppearancePalette as Palette } from '@/services/api/generated/applicationAppearancePalette'
import type { ApplicationAppearanceColors as Colors } from '@/services/api/generated/applicationAppearanceColors'
import presets from './shadcn.json' with { type: 'json' }
import portal from './portal-default.json' with { type: 'json' }

export type { Palette, Colors }
export type Mode = 'light' | 'dark'
export const fields = ['main', 'background', 'text', 'borders'] as const
export type ColorField = (typeof fields)[number]
export const templates = [
  'portal',
  'neutral',
  'stone',
  'zinc',
  'mauve',
  'olive',
  'mist',
  'taupe',
] as const
export type Template = (typeof templates)[number]

const empty = (): Colors => ({
  main: null,
  background: null,
  text: null,
  borders: null,
})
export function defaultPalette(template: Template = 'portal'): Palette {
  return { template, light: empty(), dark: empty() }
}
const colorPattern = /^#[0-9a-fA-F]{6}$/
export function decodePalette(value: unknown): Palette | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).length !== 3 ||
    !templates.includes(data.template as Template)
  )
    return null
  const result = defaultPalette(data.template as Template)
  for (const mode of ['light', 'dark'] as const) {
    const colors = data[mode]
    if (
      !colors ||
      typeof colors !== 'object' ||
      Array.isArray(colors) ||
      Object.keys(colors).length !== fields.length
    )
      return null
    for (const field of fields) {
      const item = (colors as Record<string, unknown>)[field]
      if (
        item !== null &&
        (typeof item !== 'string' || !colorPattern.test(item))
      )
        return null
      result[mode][field] = item === null ? null : item.toUpperCase()
    }
  }
  return validPalette(result) ? result : null
}
function base(template: Template, mode: Mode) {
  return template === 'portal' ? portal[mode] : presets[template][mode]
}
function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((channel) => {
    const v = channel / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
function mix(a: string, b: string, ratio: number) {
  const x = rgb(a),
    y = rgb(b)
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v * (1 - ratio) + y[i] * ratio)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  )
}
function readableText(background: string) {
  return contrast(background, '#000000') >= contrast(background, '#FFFFFF')
    ? '#000000'
    : '#FFFFFF'
}
function controlBorder(background: string, card: string, text: string) {
  for (let step = 10; step <= 100; step += 2) {
    const candidate = mix(background, text, step / 100)
    if (
      contrast(candidate, background) >= 3.1 &&
      contrast(candidate, card) >= 3.1
    )
      return candidate
  }
  return text
}
export function paletteIssues(palette: Palette, mode: Mode): ColorField[] {
  const colors = palette[mode],
    defaults = base(palette.template, mode).hex
  const bg = colors.background ?? defaults.background,
    card = colors.background ?? defaults.card,
    text = colors.text ?? defaults.foreground
  const issues: ColorField[] = []
  if (
    colors.background &&
    (mode === 'light'
      ? ['#166534', '#92400E', '#B91C1C']
      : ['#86EFAC', '#FCD34D', '#F87171']
    ).some((status) => contrast(bg, status) < 4.5)
  )
    issues.push('background')
  if (contrast(bg, text) < 4.5 || contrast(card, text) < 4.5)
    issues.push('text')
  if (
    colors.main &&
    (contrast(colors.main, bg) < 4.5 || contrast(colors.main, card) < 4.5)
  )
    issues.push('main')
  if (
    colors.borders &&
    (contrast(colors.borders, bg) < 3 || contrast(colors.borders, card) < 3)
  )
    issues.push('borders')
  return issues
}
export function validPalette(palette: Palette) {
  return (
    paletteIssues(palette, 'light').length === 0 &&
    paletteIssues(palette, 'dark').length === 0
  )
}
export function isDefault(palette: Palette) {
  return (
    palette.template === 'portal' &&
    fields.every(
      (field) => palette.light[field] === null && palette.dark[field] === null,
    )
  )
}
export function effectiveColor(
  palette: Palette,
  mode: Mode,
  field: ColorField,
) {
  const defaults = base(palette.template, mode)
  if (field === 'borders')
    return (
      palette[mode][field] ??
      (palette.template === 'portal' &&
      !palette[mode].background &&
      !palette[mode].text
        ? mode === 'dark'
          ? '#71717A'
          : '#88888F'
        : controlBorder(
            palette[mode].background ?? defaults.hex.background,
            palette[mode].background ?? defaults.hex.card,
            palette[mode].text ?? defaults.hex.foreground,
          ))
    )
  if (field === 'main') {
    const main =
      palette[mode][field] ??
      (palette.template === 'portal'
        ? mode === 'dark'
          ? '#93B4F0'
          : '#35507A'
        : defaults.hex.primary)
    if (
      !palette[mode][field] &&
      palette[mode].background &&
      contrast(main, palette[mode].background) < 4.5
    )
      return safeSuggestion(palette, mode)
    return main
  }
  return (
    palette[mode][field] ??
    defaults.hex[field === 'background' ? 'background' : 'foreground']
  )
}
export function safeSuggestion(palette: Palette, mode: Mode) {
  const defaults = base(palette.template, mode).hex
  const bg = palette[mode].background ?? defaults.background
  const card = palette[mode].background ?? defaults.card
  return ['#000000', '#FFFFFF'].sort(
    (a, b) =>
      Math.min(contrast(bg, b), contrast(card, b)) -
      Math.min(contrast(bg, a), contrast(card, a)),
  )[0]
}
export function paletteStyles(
  palette: Palette,
  mode: Mode,
): Record<string, string> {
  const defaults = base(palette.template, mode),
    colors = palette[mode]
  const tokens: Record<string, string> = { ...defaults.tokens }
  const bg = colors.background ?? defaults.hex.background,
    card = colors.background ?? defaults.hex.card,
    text = colors.text ?? defaults.hex.foreground
  const main = effectiveColor(palette, mode, 'main')
  const custom = fields.some((field) => colors[field] !== null)
  if (colors.background !== null || colors.text !== null) {
    if (colors.background !== null) {
      for (const key of ['background', 'card', 'popover', 'sidebar'])
        tokens[key] = bg
      for (const key of ['muted', 'secondary', 'accent', 'sidebar-accent'])
        tokens[key] = bg
    }
    for (const key of [
      'foreground',
      'card-foreground',
      'popover-foreground',
      'sidebar-foreground',
    ])
      tokens[key] = text
    if (colors.background !== null) {
      tokens['muted-foreground'] = text
      tokens['secondary-foreground'] = text
    }
  }
  if (colors.main !== null || (custom && colors.background !== null)) {
    const selected = mix(card, main, 0.12)
    tokens.primary = main
    tokens['primary-foreground'] = readableText(main)
    tokens.accent = selected
    tokens['accent-foreground'] = readableText(selected)
    tokens['sidebar-accent'] = selected
    tokens['sidebar-accent-foreground'] = readableText(selected)
    tokens['sidebar-primary'] = main
    tokens['sidebar-primary-foreground'] = readableText(main)
  }
  if (colors.borders !== null) {
    for (const key of ['border', 'input', 'sidebar-border'])
      tokens[key] = colors.borders
  }
  if (
    palette.template !== 'portal' ||
    colors.background !== null ||
    colors.text !== null
  ) {
    if (colors.borders === null) tokens.input = controlBorder(bg, card, text)
    // shadcn's light muted text is intentionally subtle; the Portal requires AA text
    // contrast on its compact captions and notification descriptions.
    if (mode === 'light' && colors.background === null && colors.text === null)
      tokens['muted-foreground'] = mix(
        defaults.hex.background,
        defaults.hex.foreground,
        0.72,
      )
  }
  if (palette.template !== 'portal' || custom) {
    const focus =
      contrast(main, bg) >= 3 && contrast(main, card) >= 3
        ? main
        : safeSuggestion(palette, mode)
    tokens.ring = focus
    tokens['sidebar-ring'] = focus
    if (
      palette.template !== 'portal' &&
      colors.main === null &&
      colors.background === null
    ) {
      tokens['sidebar-primary'] = main
      tokens['sidebar-primary-foreground'] = readableText(main)
    }
    const highlight =
      contrast(main, '#FFFFFF') >= 4.5 ? main : mix(main, '#000000', 0.5)
    tokens['portal-highlight-surface'] = highlight
    tokens['portal-highlight-fg'] = readableText(highlight)
    const artwork =
      colors.main ??
      (palette.template === 'portal'
        ? '#35507A'
        : base(palette.template, 'light').hex.primary)
    const darkened =
      contrast(artwork, '#FFFFFF') >= 4.5
        ? artwork
        : mix(artwork, '#000000', 0.5)
    tokens['portal-auth-gradient-start'] = darkened
    tokens['portal-auth-gradient-end'] = mix(darkened, '#000000', 0.3)
    tokens['portal-artwork-depth'] = mix(darkened, '#000000', 0.55)
    tokens['portal-artwork-middle'] = mix(darkened, '#FFFFFF', 0.35)
    tokens['portal-artwork-light'] = mix(darkened, '#FFFFFF', 0.75)
  } else {
    tokens['portal-auth-gradient-start'] = '#405d83'
    tokens['portal-auth-gradient-end'] = '#21364f'
  }
  return Object.fromEntries(
    Object.entries(tokens).map(([k, v]) => ['--' + k, v]),
  )
}
