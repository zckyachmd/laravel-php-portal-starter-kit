import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import icons from 'lucide-react/dynamicIconImports'

const require = createRequire(import.meta.url)
const { version } = require('lucide-react/package.json')
const mode = process.argv[2]
if (!['--check', '--write'].includes(mode)) {
  throw new Error('Use --check or --write.')
}

const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const canonicalByName = new Map(
  Object.entries(icons).map(([name, loader]) => {
    const canonical = loader.toString().match(/\.\/icons\/([^'"]+)\.mjs/)?.[1]
    if (
      !canonical ||
      !validName.test(name) ||
      !validName.test(canonical) ||
      canonical.length > 56
    ) {
      throw new Error('Unrecognized Lucide manifest entry: ' + name)
    }
    return [name, canonical]
  }),
)
const names = [...new Set(canonicalByName.values())].sort()
for (const name of names) {
  if (canonicalByName.get(name) !== name) {
    throw new Error('Lucide target is not a canonical public key: ' + name)
  }
}
const aliases = Object.fromEntries(
  [...canonicalByName.keys()]
    .filter((name) => canonicalByName.get(name) !== name)
    .sort()
    .map((name) => [name, canonicalByName.get(name)]),
)
const manifest = { package: 'lucide-react', version, names, aliases }
const jsonFile = new URL(
  './src/components/shared/lucide-icon-manifest.json',
  import.meta.url,
)
const phpFile = new URL('../api/app/Modules/LucideIcons.php', import.meta.url)
const generated = [
  [jsonFile, JSON.stringify(manifest, null, 2) + '\n'],
  [
    phpFile,
    [
      '<?php',
      '',
      'namespace App\\Modules;',
      '',
      '// Generated from the installed Lucide package by web/generate-lucide-icons.mjs.',
      'final class LucideIcons',
      '{',
      "    public const PACKAGE_VERSION = '" + version + "';",
      '',
      '    public const KEYS = [',
      ...names.map((name) => "        'lucide:" + name + "',"),
      '    ];',
      '}',
      '',
    ].join('\n'),
  ],
]

if (mode === '--write' && existsSync(jsonFile)) {
  const previous = JSON.parse(readFileSync(jsonFile, 'utf8'))
  const removed = previous.names.filter((name) => !names.includes(name))
  if (removed.length) {
    throw new Error(
      'Existing stored icon keys would be removed; reconcile them explicitly before upgrading Lucide: ' +
        removed.join(', '),
    )
  }
}
for (const [file, source] of generated) {
  if (mode === '--write') {
    writeFileSync(file, source)
  } else if (!existsSync(file) || readFileSync(file, 'utf8') !== source) {
    throw new Error('Stale generated icon manifest: ' + file.pathname)
  }
}
console.log(
  `Lucide ${version}: ${names.length} canonical icons, ${Object.keys(aliases).length} aliases.`,
)
