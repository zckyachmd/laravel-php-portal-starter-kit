import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('navigation icon manifests match the installed Lucide package exactly', () => {
  execFileSync(process.execPath, [
    fileURLToPath(new URL('../generate-lucide-icons.mjs', import.meta.url)),
    '--check',
  ])
})

test('bounded lazy imports are generated from the exact installed icon manifest', () => {
  execFileSync(process.execPath, [
    fileURLToPath(
      new URL('../generate-lucide-icon-batches.mjs', import.meta.url),
    ),
    '--check',
  ])
})
