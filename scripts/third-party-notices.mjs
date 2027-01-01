import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, writeFileSync, copyFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const mode = process.argv[2]
if (!['api', 'web'].includes(mode)) throw new Error('Usage: node scripts/third-party-notices.mjs api|web')
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const policy = readJson(join(root, 'licenses/fallbacks.json'))
const sourceUrl = process.env.PORTAL_SOURCE_URL ?? ''
const sourceRevision = process.env.PORTAL_SOURCE_REVISION ?? ''
if (sourceUrl || sourceRevision || process.env.PORTAL_DISTRIBUTION === '1') {
  const url = new URL(sourceUrl)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !/^[0-9a-f]{40}$/.test(sourceRevision)) throw new Error('Distribution requires a nonsecret HTTPS source URL and exact Git revision')
}
const textName = /^(?:licen[cs]e|copying|notice|copyright|third[-_ ]party[-_ ](?:notices|licenses))(?:[._ -].*)?$/i
const directoryName = /^(?:licen[cs]es|notices)$/i
const documents = new Map()
const entries = []
const omittedOptional = []
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const declared = (license) => Array.isArray(license) ? [...license].sort().join(' OR ') : license

function text(path, source, checksum) {
  if (!lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()) throw new Error('Notice must be a regular file: ' + source)
  const bytes = readFileSync(path)
  if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) throw new Error('Notice text missing or oversized: ' + source)
  const digest = hash(bytes)
  if (checksum && digest !== checksum) throw new Error('Upstream notice checksum mismatch: ' + source)
  const body = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (!documents.has(digest)) documents.set(digest, { body, sources: new Set() })
  documents.get(digest).sources.add(source)
  return { sha256: digest, source }
}
function fallbackDocument(record) {
  const directory = resolve(root, 'licenses')
  const path = resolve(directory, record.path)
  if (!path.startsWith(directory + sep) || realpathSync(path) !== path) throw new Error('Invalid upstream notice path')
  return text(path, record.source, record.sha256)
}
function installedTexts(directory, label) {
  if (realpathSync(directory) !== resolve(directory)) throw new Error('Package directory cannot be a symlink: ' + label)
  const paths = []
  function visit(dir, nested) {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => compare(a.name, b.name))) {
      const path = join(dir, entry.name)
      if (entry.isSymbolicLink() && (nested || textName.test(entry.name) || directoryName.test(entry.name))) throw new Error('Symlinked notice: ' + label)
      if (entry.isFile() && (nested || textName.test(entry.name))) paths.push(path)
      if (entry.isDirectory() && (nested || directoryName.test(entry.name))) visit(path, true)
    }
  }
  visit(directory, false)
  return paths.map((path) => text(path, label + '/' + relative(directory, path).split(sep).join('/')))
}
function add(ecosystem, name, version, license, directory, label, dev, bundled) {
  if (typeof license !== 'string' || !license || license === 'UNLICENSED') throw new Error('Missing or unlicensed dependency metadata: ' + name + '@' + version)
  let notices = installedTexts(directory, label)
  if (notices.length === 0) {
    const fallback = policy.fallbacks.find((item) => item.ecosystem === ecosystem && item.names.includes(name) && item.version === version && item.license === license)
    if (fallback) notices = fallback.documents.map(fallbackDocument)
  }
  let metadataOnly = null
  if (notices.length === 0) {
    metadataOnly = dev && !bundled && policy.buildOnlyMetadata.find((item) => item.name === name && item.version === version && item.license === license)
    if (!metadataOnly) throw new Error('Missing exact license/notice text: ' + name + '@' + version + '. Review licenses/fallbacks.json; do not guess.')
  }
  const election = ecosystem === 'composer' && name.startsWith('nette/') && license.includes('BSD-3-Clause OR GPL-') ? 'BSD-3-Clause (upstream alternative)' : null
  entries.push({ ecosystem, name, version, license, scope: dev ? 'build/dev' : 'runtime candidate', ...(election ? { election } : {}), ...(metadataOnly ? { metadataOnly } : {}), notices })
}

if (mode === 'api') {
  const api = join(root, 'api')
  const lock = readJson(join(api, 'composer.lock'))
  const installed = readJson(join(api, 'vendor/composer/installed.json')).packages
  const byName = new Map(installed.map((pkg) => [pkg.name, pkg]))
  for (const pkg of [...lock.packages].sort((a, b) => compare(a.name, b.name))) {
    const local = byName.get(pkg.name)
    if (!local || local.version !== pkg.version || declared(local.license) !== declared(pkg.license)) throw new Error('Composer lock/install drift: ' + pkg.name)
    add('composer', pkg.name, pkg.version, declared(pkg.license), join(api, 'vendor', pkg.name), 'vendor/' + pkg.name, false, true)
  }
} else {
  const web = join(root, 'web')
  const lock = readJson(join(web, 'package-lock.json')).packages
  const evidence = readJson(join(web, 'dist/third-party-bundle-modules.json'))
  if (!Array.isArray(evidence.packages)) throw new Error('Missing web bundle module inventory')
  const bundled = new Set(evidence.packages)
  for (const [path, pkg] of Object.entries(lock).filter(([path]) => path).sort(([a], [b]) => compare(a, b))) {
    if (!path.startsWith('node_modules/') || resolve(web, path) !== join(web, path)) throw new Error('Unsupported npm lock package path: ' + path)
    const directory = join(web, path)
    if (!existsSync(join(directory, 'package.json'))) {
      if (pkg.optional) { omittedOptional.push({ path, version: pkg.version }); continue }
      throw new Error('Required npm package missing: ' + path)
    }
    const local = readJson(join(directory, 'package.json'))
    const name = pkg.name ?? path.split('node_modules/').at(-1)
    if (local.name !== name || local.version !== pkg.version || declared(local.license) !== declared(pkg.license)) throw new Error('npm lock/install drift: ' + path)
    add('npm', name, pkg.version, declared(pkg.license), directory, path, !!pkg.dev, bundled.has(name))
  }
}
const copiedSource = policy.copiedSource.map(fallbackDocument)
const metadata = { source: sourceUrl ? { url: sourceUrl, revision: sourceRevision } : null, scope: mode === 'api' ? 'Locked production Composer packages' : 'Conservative installed web dependencies; dev tools not necessarily in output bundle', copiedSource, entries, omittedOptional }
const output = [
  'PORTAL STARTER KIT — THIRD-PARTY NOTICES',
  'Original Portal code is separately licensed. This file preserves upstream notices; it does not relicense third-party material or certify all OS/image redistribution obligations.',
  metadata.scope,
  sourceUrl ? `Corresponding Portal source: ${sourceUrl} (revision ${sourceRevision}).` : 'Local build: corresponding release source URL/revision not provided; not approved for external distribution.',
  '',
  'Copied source attribution (Laravel skeleton and shadcn; see policy):',
  ...copiedSource.map((doc) => `${doc.sha256} ${doc.source}`),
  '',
  ...entries.flatMap((entry) => [
    `${entry.ecosystem}: ${entry.name} @ ${entry.version} — ${entry.license} (${entry.scope})`,
    ...(entry.election ? ['  License election: ' + entry.election] : []),
    ...(entry.metadataOnly ? ['  BUILD-ONLY METADATA EXCEPTION — exact full text unresolved; not approved for redistribution of this tool.', '  Source: ' + entry.metadataOnly.source, '  Reason: ' + entry.metadataOnly.reason] : []),
    ...entry.notices.map((doc) => `  ${doc.sha256} ${doc.source}`),
    '',
  ]),
  'Optional npm lock entries not installed on this platform: ' + omittedOptional.length,
  '',
  ...[...documents.entries()].sort(([a], [b]) => compare(a, b)).flatMap(([digest, doc]) => [
    '================================================================================',
    'SHA256 ' + digest,
    ...[...doc.sources].sort(),
    '--------------------------------------------------------------------------------',
    doc.body,
    '',
  ]),
].join('\n')
const target = mode === 'api' ? join(root, 'api') : join(root, 'web/dist')
writeFileSync(join(target, 'THIRD_PARTY_NOTICES.txt'), output)
writeFileSync(join(target, 'third-party-dependencies.json'), JSON.stringify(metadata, null, 2) + '\n')
copyFileSync(join(root, 'LICENSE.md'), join(target, 'LICENSE.txt'))
copyFileSync(join(root, 'THIRD_PARTY_NOTICES.md'), join(target, 'THIRD_PARTY_NOTICE_POLICY.md'))
console.log(`Third-party notices: ${entries.length} dependency records, ${documents.size} distinct texts, ${omittedOptional.length} uninstalled optional records.`)
