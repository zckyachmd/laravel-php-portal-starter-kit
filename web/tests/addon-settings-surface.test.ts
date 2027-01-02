import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = (file: string) =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')

test('activation controls are not mounted in add-on configuration routes', () => {
  for (const file of [
    'features/announcements/pages/announcement-settings-page.tsx',
    'features/announcements/components/announcement-policy.tsx',
    'features/chat/pages/chat-settings-page.tsx',
  ]) {
    assert.doesNotMatch(
      source(file),
      /ModuleAddonControl|AddonActivationProofDialog|useAddonActivation|activationControl|news-enabled/,
    )
  }
  assert.match(
    source('features/modules/pages/modules-page.tsx'),
    /AddonActivationProofDialog/,
  )
  assert.match(
    source('features/announcements/pages/announcement-settings-page.tsx'),
    /AddonSettingsUnavailable/,
  )
  assert.match(
    source('features/chat/pages/chat-settings-page.tsx'),
    /AddonSettingsUnavailable/,
  )
})

test('Settings module navigation uses the same available configuration checks for both add-ons', () => {
  const shell = source(
    'features/account/components/authenticated-portal-shell.tsx',
  )
  assert.match(
    shell,
    /const canAnnouncementSettings =[\s\S]*?addonSettingsAvailable\(/,
  )
  assert.match(shell, /const canChatSettings =[\s\S]*?addonSettingsAvailable\(/)
  assert.match(shell, /if \(canAnnouncementSettings \|\| canChatSettings\)/)
  assert.match(shell, /if \(canChatSettings\) void navigate\(\{ to \}\)/)
})

test('module settings use the approved real controls and noninteractive policy states', () => {
  const news = source(
    'features/announcements/components/announcement-policy.tsx',
  )
  const chat = source('features/chat/pages/chat-settings-page.tsx')
  const shared = source('features/modules/components/addon-settings-fields.tsx')
  for (const page of [news, chat]) {
    assert.match(page, /AddonSettingsStatus/)
    assert.match(page, /AddonNumberField/)
    assert.match(page, /Review & save/)
  }
  assert.match(news, /Notify recipients on publish[\s\S]*?Default · On/)
  assert.doesNotMatch(news, /id="[^"]*notify[^"]*"/)
  assert.match(news, /automated purge is not available yet/)
  // Channels and groups are now backed by the reviewed server spaces policy (not planned placeholders).
  assert.match(
    chat,
    /spacesPolicy && \([\s\S]*?spaceSwitchField\([\s\S]*?'team_channels_enabled'/,
  )
  assert.match(chat, /spaceNumberField\([\s\S]*?'team_max_channels'/)
  assert.match(chat, /spaceSwitchField\([\s\S]*?'private_groups_enabled'/)
  assert.match(
    chat,
    /if \(policy && spacesPolicy && version !== null && manage && !conflict\)/,
  )
  const authority = source('features/modules/use-can-open-modules.ts')
  assert.match(authority, /session\.capabilities\.includes\('modules\.view'\)/)
  assert.match(authority, /navigation\.data\?\.navigation\.some/)
  assert.match(shared, /AffixInput/)
})

test('Chat policy impact stays compact in the card and explicit at the identity review', () => {
  const chat = source('features/chat/pages/chat-settings-page.tsx')
  assert.match(
    chat,
    /const policyImpact = t\([\s\S]*?Users must rejoin conversations; older history will not be restored\./,
  )
  const retention = chat.slice(
    chat.indexOf("t('Retention & deletion'"),
    chat.indexOf("t('Formatting & delivery'"),
  )
  assert.match(
    retention,
    /<PopoverTrigger asChild>[\s\S]*?aria-label=\{policyImpactLabel\}/,
  )
  assert.match(retention, /min-h-11 min-w-11/)
  assert.match(retention, /<PopoverContent[\s\S]*?\{policyImpact\}/)
  assert.doesNotMatch(retention, /role="note"|Before saving:/)
  const review = chat.slice(chat.indexOf('<AccessProofDialog'))
  assert.match(
    review,
    /description=\{`\$\{t\('Verify your identity\.'[\s\S]*?\$\{policyImpact\}`\}/,
  )
})

test('Announcement lifecycle advice is a compact accessible header affordance', () => {
  const announcement = source(
    'features/announcements/components/announcement-policy.tsx',
  )
  const help = announcement.slice(
    announcement.indexOf('function LifecycleHelp('),
    announcement.indexOf('export function AnnouncementPolicyPanel('),
  )
  assert.match(help, /<TooltipTrigger asChild>\{trigger\}/)
  assert.match(help, /<PopoverTrigger asChild>\{trigger\}/)
  assert.match(help, /min-h-11 min-w-11/)
  assert.match(help, /aria-label=\{label\}/)
  assert.match(help, /automated purge is not available yet/)
  assert.match(help, /pembersihan otomatis belum tersedia/)
  const lifecycle = announcement.slice(
    announcement.indexOf('<Card className="order-1'),
    announcement.indexOf('<Card className="order-3'),
  )
  assert.match(
    lifecycle,
    /<CardSectionHeader[\s\S]*?<LifecycleHelp \/>[\s\S]*?<\/CardSectionHeader>/,
  )
  assert.doesNotMatch(lifecycle, /role="note"|automated purge/)
  const loading = source('components/shared/addon-settings-loading-anatomy.tsx')
  assert.match(loading, /headerHelp=\{chat \? undefined : 'icon'\}/)
  assert.doesNotMatch(loading, /<Note\s*\/>/)
})

test('Chat optional spaces continue each independent settings column without a separate row', () => {
  const chat = source('features/chat/pages/chat-settings-page.tsx')
  const layout = chat.slice(
    chat.indexOf('grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start'),
    chat.indexOf(
      '{conflict && (',
      chat.indexOf('grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start'),
    ),
  )
  assert.match(
    layout,
    /<div className="min-w-0 space-y-4">[\s\S]*?Message limits & rate control[\s\S]*?Retention & deletion[\s\S]*?spacesPolicy && \([\s\S]*?Team channels[\s\S]*?<div className="min-w-0 space-y-4">[\s\S]*?Formatting & delivery[\s\S]*?Security & privacy[\s\S]*?spacesPolicy && \([\s\S]*?Private groups/,
  )
  assert.doesNotMatch(layout, /lg:items-stretch/)
})
