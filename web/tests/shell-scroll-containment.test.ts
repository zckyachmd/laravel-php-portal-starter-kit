import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('positioned accessibility helpers are contained by the actual scrollport', () => {
  const shell = source('styles/shell.css')
  const main = shell.match(/\.portal-main\s*\{([^}]+)\}/)?.[1]
  assert.match(main ?? '', /position:\s*relative;/)
  assert.match(
    shell,
    /@media \(min-width: 1024px\)[\s\S]*?\.portal-main\s*\{[^}]*overflow:\s*auto;/,
  )
  assert.doesNotMatch(shell, /html\s*\{[^}]*overflow:\s*hidden/)
})

test('both selectable modes retain accessible hidden labels in a local containing block', () => {
  const picker = source('components/shared/option-select.tsx')
  assert.equal(
    picker.match(
      /cn\('relative min-w-0', !hideLabel && 'space-y-2', className\)/g,
    )?.length,
    2,
  )
  assert.equal(
    picker.match(
      /<Label htmlFor=\{id\} className=\{hideLabel \? 'sr-only' : undefined\}>/g,
    )?.length,
    2,
  )
  assert.match(
    picker,
    /aria-label=\{label \+ ': ' \+ \(selected\?\.label \?\? messages\.select\)\}/,
  )
})
