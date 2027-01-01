import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  contrast,
  decodePalette,
  defaultPalette,
  isDefault,
  paletteStyles,
  templates,
  validPalette,
} from '../src/features/settings/appearance/palette.ts'

test('all official theme templates retain the default Portal values and distinct palettes', () => {
  assert.equal(isDefault(defaultPalette()), true)
  const values = new Set()
  for (const template of templates) {
    const palette = defaultPalette(template)
    assert.equal(validPalette(palette), true)
    assert.deepEqual(decodePalette(palette), palette)
    values.add(JSON.stringify(paletteStyles(palette, 'dark')))
  }
  assert.equal(values.size, templates.length)
})
test('invalid or injected colors cannot become committed styles', () => {
  const palette = defaultPalette('mist')
  palette.dark.text = '#151515'
  assert.equal(validPalette(palette), false)
  assert.equal(decodePalette(palette), null)
  palette.dark.text = 'red; background: url(example)'
  assert.equal(decodePalette(palette), null)
  palette.dark.text = '#FFFFFF'
  palette.light.main = '#0F766E'
  assert.equal(validPalette(palette), true)
  const css = paletteStyles(palette, 'light')
  assert.equal(css['--primary'], '#0F766E')
  assert.ok(contrast(css['--primary'], css['--primary-foreground']) >= 4.5)
})

test('custom backgrounds cannot invert status-color readability, and link colors require text contrast', () => {
  const palette = defaultPalette('mist')
  palette.light.background = '#000000'
  palette.light.text = '#FFFFFF'
  assert.equal(validPalette(palette), false)
  palette.light.background = null
  palette.light.text = null
  palette.light.main = '#888888'
  assert.equal(validPalette(palette), false)
})
