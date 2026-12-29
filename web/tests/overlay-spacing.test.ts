import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// Guard shared overlay ownership; native interaction and geometry are exercised
// with the isolated real-browser responsive QA.
function source(path: string) {
  return readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
}

test('access review and proof use a shared scroll body and attached footer', () => {
  for (const name of ['access-action-dialog', 'access-proof-dialog']) {
    const component = source(
      'features/access-management/components/' + name + '.tsx',
    )
    assert.match(component, /<DialogBody className="space-y-4">/)
    assert.match(component, /<DialogFooter layout="attached"/)
  }
  const dialog = source('components/ui/dialog.tsx')
  assert.match(dialog, /px-4 py-4 md:px-5/)
  assert.match(dialog, /pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]/)
})

test('short draft confirmations share adaptive actions and explicit danger styling', () => {
  for (const path of [
    'features/roles/pages/roles-page.tsx',
    'features/settings/components/settings-discard-dialog.tsx',
  ]) {
    const component = source(path)
    assert.match(component, /<AlertDialogFooter layout="adaptive">/)
    assert.match(component, /<AlertDialogAction\s+variant="destructive"/)
  }
  const alertDialog = source('components/ui/alert-dialog.tsx')
  assert.match(alertDialog, /place-items-start gap-1\.5 text-left/)
  assert.match(
    alertDialog,
    /layout === 'adaptive'[\s\S]*?flex flex-wrap justify-end/,
  )
})
