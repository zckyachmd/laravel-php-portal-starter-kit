import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')
const shell = css('../src/styles/shell.css')
const motion = css('../src/styles/motion.css')

test('open sidebar folders release the one-time Radix height to intrinsic nested content', () => {
  const open = motion.match(
    /\.portal-subnav-motion\[data-state='open'\]\s*\{([^}]+)\}/,
  )?.[1]
  assert.ok(open)
  assert.match(open, /height:\s*auto\s*;/)
  assert.match(open, /animation:[^;]*\bbackwards\s*;/)
  assert.doesNotMatch(open, /animation:[^;]*\b(?:both|forwards)\b/)
  assert.match(
    motion,
    /\.portal-subnav-motion\[data-state='closed'\][\s\S]*?pointer-events:\s*none/,
  )
})

test('the scrollable nav grows with nested groups while the footer stays outside the scroll area', () => {
  assert.match(
    shell,
    /\.portal-nav\s*\{[^}]*overflow-y:\s*auto;[^}]*min-height:\s*0;/,
  )
  assert.match(shell, /\.portal-nav-group\s*\{[^}]*flex:\s*none;/)
  assert.match(shell, /\.portal-sidebar-footer\s*\{[^}]*flex:\s*none;/)
  assert.match(
    motion,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.portal-subnav-motion\s*\{[^}]*animation:\s*none\s*!important/,
  )
})

test('deep module settings labels wrap rather than clipping inside the fixed sidebar', () => {
  assert.match(
    shell,
    /\.portal-subnav \.portal-subnav\s*\{[^}]*margin-left:\s*8px;/,
  )
  assert.match(
    shell,
    /\.portal-subnav \.portal-nav-label\s*\{[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*anywhere;/,
  )
})
