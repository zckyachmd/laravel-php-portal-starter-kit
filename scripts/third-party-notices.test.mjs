import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import test from 'node:test'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'portal-notice-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (path, data) => {
    const full = join(root, path)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, typeof data === 'string' ? data : JSON.stringify(data))
  }
  mkdirSync(join(root, 'scripts'))
  copyFileSync(new URL('./third-party-notices.mjs', import.meta.url), join(root, 'scripts/third-party-notices.mjs'))
  write('LICENSE.md', 'Synthetic first-party fixture')
  write('THIRD_PARTY_NOTICES.md', 'Synthetic policy fixture')
  write('licenses/fallbacks.json', { fallbacks: [], buildOnlyMetadata: [], copiedSource: [] })
  const run = (mode, env = {}) => spawnSync(process.execPath, [join(root, 'scripts/third-party-notices.mjs'), mode], { env: { ...process.env, PORTAL_SOURCE_URL: '', PORTAL_SOURCE_REVISION: '', PORTAL_DISTRIBUTION: '', ...env }, encoding: 'utf8' })
  return { root, write, run, read: (path) => readFileSync(join(root, path), 'utf8') }
}

test('Composer output is deterministic and exact license text is retained; drift fails', (t) => {
  const f = fixture(t)
  const pkg = { name: 'example/library', version: '1.0.0', license: ['MIT'] }
  f.write('api/composer.lock', { packages: [pkg] })
  f.write('api/vendor/composer/installed.json', { packages: [pkg] })
  f.write('api/vendor/example/library/LICENSE', 'Synthetic exact license text\n')
  assert.equal(f.run('api').status, 0)
  const first = f.read('api/THIRD_PARTY_NOTICES.txt')
  assert.match(first, /Synthetic exact license text/)
  assert.equal(f.run('api').status, 0)
  assert.equal(f.read('api/THIRD_PARTY_NOTICES.txt'), first)
  f.write('api/vendor/composer/installed.json', { packages: [{ ...pkg, version: '1.0.1' }] })
  const failure = f.run('api')
  assert.notEqual(failure.status, 0)
  assert.match(failure.stderr, /Composer lock\/install drift/)
})

test('npm runtime fallback checks full text SHA and optional absent records; distribution source must be valid', (t) => {
  const f = fixture(t)
  const pkg = { name: 'example', version: '1.0.0', license: 'MIT' }
  f.write('web/package-lock.json', { packages: { '': {}, 'node_modules/example': pkg, 'node_modules/optional': { version: '1.0.0', license: 'MIT', optional: true } } })
  f.write('web/dist/third-party-bundle-modules.json', { packages: ['example'] })
  f.write('web/node_modules/example/package.json', pkg)
  assert.notEqual(f.run('web').status, 0)
  const license = 'Synthetic upstream license\n'
  const sha256 = createHash('sha256').update(license).digest('hex')
  f.write('licenses/upstream/example.txt', license)
  f.write('licenses/fallbacks.json', { fallbacks: [{ ecosystem: 'npm', names: ['example'], version: '1.0.0', license: 'MIT', documents: [{ path: 'upstream/example.txt', source: 'https://example.test/license', sha256 }] }], buildOnlyMetadata: [], copiedSource: [] })
  assert.notEqual(f.run('web', { PORTAL_DISTRIBUTION: '1' }).status, 0)
  const valid = f.run('web', { PORTAL_DISTRIBUTION: '1', PORTAL_SOURCE_URL: 'https://example.test/source', PORTAL_SOURCE_REVISION: 'a'.repeat(40) })
  assert.equal(valid.status, 0, valid.stderr)
  const info = JSON.parse(f.read('web/dist/third-party-dependencies.json'))
  assert.equal(info.omittedOptional.length, 1)
  assert.equal(info.source.revision, 'a'.repeat(40))
  assert.match(f.read('web/dist/THIRD_PARTY_NOTICES.txt'), /Corresponding Portal source: https:\/\/example.test\/source/)
  f.write('licenses/upstream/example.txt', 'modified')
  assert.match(f.run('web').stderr, /checksum mismatch/)
})

test('known build-only metadata exception is explicit and blocked if bundled', (t) => {
  const f = fixture(t)
  const pkg = { name: 'tool', version: '1.0.0', license: 'MIT', dev: true }
  f.write('web/package-lock.json', { packages: { '': {}, 'node_modules/tool': pkg } })
  f.write('web/node_modules/tool/package.json', pkg)
  f.write('web/dist/third-party-bundle-modules.json', { packages: [] })
  f.write('licenses/fallbacks.json', { fallbacks: [], buildOnlyMetadata: [pkg], copiedSource: [] })
  assert.equal(f.run('web').status, 0)
  assert.match(f.read('web/dist/THIRD_PARTY_NOTICES.txt'), /BUILD-ONLY METADATA EXCEPTION/)
  f.write('web/dist/third-party-bundle-modules.json', { packages: ['tool'] })
  assert.match(f.run('web').stderr, /Missing exact license\/notice text/)
})
