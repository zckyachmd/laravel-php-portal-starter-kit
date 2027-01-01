import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

const source = new URL(
  '../src/components/shared/authenticator-apps.tsx',
  import.meta.url,
)

test('authenticator suggestions use a neutral decorative icon and official text links', () => {
  const content = readFileSync(source, 'utf8')
  assert.match(
    content,
    /import \{ ExternalLink, ShieldCheck \} from 'lucide-react'/,
  )
  assert.match(
    content,
    /<span\s+aria-hidden="true"\s+className="grid size-9 shrink-0 place-items-center rounded-lg border bg-muted\/50 text-muted-foreground"\s*>\s*<ShieldCheck className="size-5" \/>/,
  )
  for (const [name, href, asset] of [
    [
      'Google Authenticator',
      'https://support.google.com/accounts/answer/1066447',
      'google-authenticator.png',
    ],
    [
      'Microsoft Authenticator',
      'https://support.microsoft.com/en-us/authenticator/how-to-add-your-accounts-to-microsoft-authenticator',
      'microsoft-authenticator.png',
    ],
    ['2FAS Auth', 'https://2fas.com/auth/', '2fas-auth.png'],
  ]) {
    assert.ok(content.includes(name))
    assert.ok(content.includes(href))
    assert.equal(existsSync(new URL('assets/' + asset, source)), false)
  }
  assert.doesNotMatch(content, /<img\b|\.png['"]/)
  assert.match(content, /target="_blank"\s+rel="noreferrer noopener"/)
  assert.match(content, /opens in a new tab/)
  assert.match(content, /Android · iOS/)
})
