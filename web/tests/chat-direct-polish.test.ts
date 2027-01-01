import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('both shells use one account-local launcher preference; off opens full Chat', () => {
  for (const path of [
    'features/account/components/authenticated-portal-shell.tsx',
    'features/team-workspace/team-context-shell.tsx',
  ]) {
    const shell = source(path)
    assert.match(shell, /useFloatingChat\(/)
    assert.match(shell, /topbarControls=\{\s*!floatingChat/)
    assert.match(shell, /visible=\{floatingChat && visible/)
  }
  const page = source('features/chat/pages/chat-page.tsx')
  assert.match(page, /Preferences on this browser/)
  assert.match(page, /DropdownMenuCheckboxItem/)
  const preference = source('features/chat/floating-chat-preference.ts')
  assert.match(preference, /portal:chat:floating:/)
  assert.match(preference, /localStorage/)
})

test('floating rooms minimize without redundant close and open the exact room', () => {
  const panel = source('features/chat/components/chat-mini-panel.tsx')
  assert.match(panel, /Dismiss minimized/)
  assert.doesNotMatch(panel, /Clear minimized/)
  assert.match(panel, /dismissQuickChatRoom/)
  assert.match(panel, /goFull\(room.conversation, room.kind\)/)
  assert.match(panel, /onMinimize\(key, historyOffset\(\), focusRestore\)/)
  assert.match(panel, /onBack\(key, historyOffset\(\)\)/)
  assert.match(panel, /showCloseButton=\{false\}/)
  // Draft persistence uses the exact kind-bearing identity across minimize/restore.
  assert.match(
    panel,
    /const identity = useRef\(\{\s*scope,\s*conversation,\s*kind: room.kind,/,
  )
})

test('composer preserves editable next draft, no rendered preview or wide working button', () => {
  const composer = source('features/chat/components/chat-composer.tsx')
  assert.match(composer, /readOnly=\{locked\}/)
  assert.match(composer, /const locked = !!editing && \(busy \|\| retry\)/)
  assert.doesNotMatch(composer, /Preview|Working/)
  assert.doesNotMatch(
    composer,
    /<Button\b(?:(?!>).)*?className="[^"]*\bmin-w-28/s,
  )
  assert.match(composer, /rows=\{1\}/)
})

test('floating uses one admitted thread header, meaningful fallback, and one-team scope label', () => {
  const panel = source('features/chat/components/chat-mini-panel.tsx')
  const workspace = source('features/chat/components/chat-workspace.tsx')
  assert.match(panel, /teams.length === 1 && team/)
  assert.match(panel, /!application && teams.length > 1/)
  assert.match(panel, /roomControls: \{/)
  assert.match(workspace, /!thread && <QuickRoomHeader/)
  assert.match(workspace, /props.roomControls\?\.actions/)
  assert.match(
    workspace,
    /hideHeading=\{!!props.roomControls \|\| !!props.compact\}/,
  )
  assert.match(panel, /motion-safe:slide-in-from-bottom-1/)
  const list = source('features/chat/components/chat-conversation-list.tsx')
  assert.doesNotMatch(list, /scopeLabel/)
  assert.match(list, /hideHeading && onStart/)
})

test('channel directory controls stay in scope list and members stay in admitted room header', () => {
  const runtime = source('features/chat/components/chat-direct-runtime.tsx')
  const list = source('features/chat/components/chat-conversation-list.tsx')
  const workspace = source('features/chat/components/chat-workspace.tsx')
  assert.match(
    runtime,
    /directoryActions=\{[\s\S]*?<ChatSpaceLifecycle[\s\S]*?canViewChannels=\{directory.spaces.canViewChannels\}/,
  )
  assert.match(
    runtime,
    /threadActions=\{[\s\S]*?thread.kind !== 'direct'[\s\S]*?!thread.requiresReadmission[\s\S]*?entry=\{thread\}/,
  )
  assert.match(list, /\{actions\}/)
  assert.match(workspace, /\{props.threadActions\}/)
})

test('composer keeps a compact expandable row and 44px actions without sacrificing retry', () => {
  const composer = source('features/chat/components/chat-composer.tsx')
  assert.match(composer, /flex min-w-0 flex-wrap items-end/)
  assert.match(composer, /max-h-32 min-h-11 min-w-28 flex-1 basis-28/)
  assert.match(composer, /size.characters >= limit \* 0.8 \|\| invalid/)
  assert.match(composer, /size-11 shrink-0/)
  assert.match(composer, /Delivery not confirmed\. Retry the previous message/)
})

test('R4 presentation uses one full-height mobile thread header, truthful typing, avatars and mode-aware composer', () => {
  const runtime = source('features/chat/components/chat-direct-runtime.tsx')
  const workspace = source('features/chat/components/chat-workspace.tsx')
  const messages = source('features/chat/components/chat-message-list.tsx')
  const composer = source('features/chat/components/chat-composer.tsx')
  const mini = source('features/chat/components/chat-mini-panel.tsx')
  assert.match(
    runtime,
    /workspace.state === 'ready' && workspace.thread[\s\S]*?max-md:\[&>\[data-page-header\]\]:hidden/,
  )
  assert.match(workspace, /thread.presence &&/)
  assert.doesNotMatch(workspace, /is typing…/)
  assert.match(messages, /thread.typing\?\.count/)
  assert.match(messages, /motion-safe:animate-pulse motion-reduce:animate-none/)
  assert.match(messages, /selfInitials \|\| chatInitials/)
  assert.match(messages, /withChatDayLabels/)
  assert.match(
    composer,
    /data-chat-composer-layout=\{compact \? 'compact' : 'full'\}/,
  )
  assert.match(composer, /w-full basis-full/)
  assert.match(composer, /t\('Send', 'Kirim'\)/)
  assert.match(mini, /w-\[22rem\] max-w-/)
  assert.match(mini, /bottom-16 right-20/)
})

test('floating Escape is local, yields to owned layers and keeps focus on minimized chip', () => {
  const panel = source('features/chat/components/chat-mini-panel.tsx')
  assert.match(panel, /!bareShortcut\(event.nativeEvent\)/)
  assert.match(panel, /event.nativeEvent.keyCode === 229/)
  assert.match(panel, /hasOwnedLayer\(document\)/)
  assert.match(panel, /!event.currentTarget.contains\(event.target\)/)
  assert.match(panel, /!busy &&\s*!event.currentTarget.querySelector\(/)
  assert.match(panel, /button\[type="submit"\]\[aria-busy="true"\]/)
  assert.match(panel, /collapse\(true\)/)
  assert.match(panel, /data-chat-restore-key/)
})

test('desktop floating room omits Back while mobile and full Chat keep list navigation', () => {
  const workspace = source('features/chat/components/chat-workspace.tsx')
  const panel = source('features/chat/components/chat-mini-panel.tsx')
  const runtime = source('features/chat/components/chat-direct-runtime.tsx')
  const guide = source('features/auth/guide-topics.ts')
  const roomHeader = workspace.slice(
    workspace.indexOf('function QuickRoomHeader'),
    workspace.indexOf('function AdmittedChat'),
  )
  assert.match(
    roomHeader,
    /\{props\.compactFull && \([\s\S]*?Back to conversations/,
  )
  assert.match(
    workspace,
    /\{\(!props\.quickRoom \|\| props\.compactFull\) && \([\s\S]*?Back to conversations/,
  )
  assert.match(
    panel,
    /fallback=\{[\s\S]*?\{mobile && \([\s\S]*?Back to conversations/,
  )
  assert.match(
    runtime,
    /compact=\{!!mini\}\s*compactFull=\{mini\?\.fullHeight\}\s*quickRoom=/,
  )
  assert.match(
    panel,
    /<Popover open=\{picker\} onOpenChange=\{changePicker\}>[\s\S]*?<PopoverTrigger asChild>/,
  )
  assert.match(panel, /aria-label=\{launcherLabel\}/)
  assert.match(panel, /collapse\(true\)/)
  assert.match(
    guide,
    /On desktop, the floating launcher opens the conversation list directly; on mobile, Back returns to that list/,
  )
})
