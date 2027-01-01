import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('focus mode exit stays visible, compact, accessible and restores the existing shell state', () => {
  const shell = readFileSync(
    new URL('../src/components/shared/portal-shell.tsx', import.meta.url),
    'utf8',
  )
  const css = readFileSync(
    new URL('../src/styles/shell.css', import.meta.url),
    'utf8',
  )
  assert.match(
    shell,
    /ref=\{focusTrigger\}[\s\S]*?variant="text"[\s\S]*?className="portal-focus-exit"[\s\S]*?aria-label=\{t\('Exit focus mode', 'Keluar mode fokus'\)\}[\s\S]*?onClick=\{exitFocusMode\}/,
  )
  assert.match(shell, /className="portal-focus-search"/)
  assert.match(
    css,
    /\.portal-focus-exit,[\s\S]*?\.portal-focus-search\s*\{\s*height: 40px;\s*min-width: 40px;/,
  )
  assert.match(
    css,
    /@media \(max-width: 767px\), \(pointer: coarse\)[\s\S]*?\.portal-focus-exit,[\s\S]*?\.portal-focus-search\s*\{\s*width: 44px;\s*height: 44px;\s*min-width: 44px;/,
  )
})
