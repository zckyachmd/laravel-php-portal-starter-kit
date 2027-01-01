import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ChatWorkspace } from '@/features/chat/components/chat-workspace'
import type {
  ChatAccess,
  ChatConversation,
  ChatMessage,
} from '@/features/chat/chat-presentation'

type Sample = 'team' | 'app' | 'empty' | 'unavailable' | 'loading'

const teamConversations: ChatConversation[] = [
  {
    id: 'general',
    kind: 'channel',
    title: 'general',
    preview: 'The sample schedule is ready.',
    timeLabel: '11:40',
    unread: 0,
  },
  {
    id: 'handoff',
    kind: 'channel',
    title: 'ops-handoff',
    preview: 'Maya: Fixture handoff ready',
    timeLabel: '14:26',
    unread: 3,
  },
  {
    id: 'incidents',
    kind: 'channel',
    title: 'incident-bridge',
    preview: 'Sample status update',
    timeLabel: '13:15',
    unread: 1,
  },
  {
    id: 'maya',
    kind: 'direct',
    title: 'Maya Fixture',
    initials: 'MF',
    preview: 'Review the sample checklist.',
    timeLabel: '12:08',
    unread: 0,
  },
]
const directConversations: ChatConversation[] = [
  {
    id: 'sinta',
    kind: 'direct',
    title: 'Sinta Fixture',
    initials: 'SF',
    preview: 'Review the sample checklist.',
    timeLabel: '14:25',
    unread: 0,
  },
  {
    id: 'budi',
    kind: 'direct',
    title: 'Budi Fixture',
    initials: 'BF',
    preview: 'The fixture is ready.',
    timeLabel: '11:42',
    unread: 2,
  },
]
const teamMessages: ChatMessage[] = [
  {
    id: 'm1',
    state: 'sent',
    own: false,
    author: 'Dimas Fixture',
    timeLabel: '14:12',
    dayLabel: 'Today',
    body: 'Morning handoff complete. All sample checks finished.',
  },
  {
    id: 'm2',
    state: 'sent',
    own: false,
    author: 'Maya Fixture',
    timeLabel: '14:24',
    body: '> Dimas: sample checks complete.\nPlease verify the **sample checklist** before the next window.\n```\nstatus --fixture\n```',
  },
  {
    id: 'm3',
    state: 'sent',
    own: true,
    author: 'You',
    timeLabel: '14:25',
    body: 'Confirmed. [Example information](https://example.test/) 🙂',
    canEdit: true,
    canDelete: true,
  },
]
const appMessages: ChatMessage[] = [
  {
    id: 'm4',
    state: 'sent',
    own: false,
    author: 'Sinta Fixture',
    timeLabel: '14:10',
    dayLabel: 'Today',
    body: 'Did you finish reviewing the sample?',
  },
  { id: 'm5', state: 'deleted', own: true, author: 'You', timeLabel: '14:14' },
  {
    id: 'm6',
    state: 'sent',
    own: true,
    author: 'You',
    timeLabel: '14:16',
    body: 'Yes, the sample was reviewed.',
    edited: true,
    canEdit: true,
    canDelete: true,
  },
  {
    id: 'm7',
    state: 'sending',
    own: true,
    author: 'You',
    timeLabel: '14:21',
    body: 'Sample pending state.',
  },
  {
    id: 'm8',
    state: 'failed',
    own: true,
    author: 'You',
    timeLabel: '14:25',
    body: 'Sample failed state.',
  },
]

export function ChatWorkspaceSpecimen() {
  const [sample, setSample] = useState<Sample>('team')
  const [selected, setSelected] = useState('handoff')
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [muted, setMuted] = useState(false)
  const [feedback, setFeedback] = useState('')
  const reset = (next: Sample) => {
    setSample(next)
    setSelected(next === 'team' ? 'handoff' : 'sinta')
    setDraft('')
    setEditing(false)
    setMuted(false)
    setFeedback('')
  }
  const conversations =
    sample === 'team'
      ? teamConversations
      : sample === 'app'
        ? directConversations
        : []
  const conversation = conversations.find((row) => row.id === selected)
  const messages =
    sample === 'team' && selected === 'handoff'
      ? teamMessages
      : sample === 'app' && selected === 'sinta'
        ? appMessages
        : []
  const access: ChatAccess =
    sample === 'unavailable' || sample === 'loading'
      ? { state: sample }
      : {
          state: 'ready',
          authorityKey: 'synthetic-fixture-' + sample,
          workspace: sample === 'team' ? 'team' : 'application',
          scopeLabel: sample === 'team' ? 'Operations fixture' : undefined,
          conversations,
          canStart: true,
          ...(conversation
            ? {
                thread: {
                  conversationId: conversation.id,
                  title: conversation.title,
                  kind: conversation.kind,
                  description:
                    conversation.kind === 'channel'
                      ? 'Operations fixture · Members only'
                      : 'Direct message · Participants only',
                  messages,
                  unreadBeforeId:
                    sample === 'team' && selected === 'handoff'
                      ? 'm2'
                      : undefined,
                  canSend: true,
                  muted,
                },
              }
            : {}),
        }
  return (
    <div className="min-w-0 space-y-3" data-chat-synthetic-specimen>
      <div className="flex flex-wrap gap-2">
        {(['team', 'app', 'empty', 'unavailable', 'loading'] as const).map(
          (state) => (
            <Button
              key={state}
              type="button"
              size="sm"
              variant={sample === state ? 'default' : 'outline'}
              className="min-h-11"
              onClick={() => reset(state)}
              aria-pressed={sample === state}
            >
              {state === 'team'
                ? 'Teams ON'
                : state === 'app'
                  ? 'Teams OFF'
                  : state}
            </Button>
          ),
        )}
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        Synthetic chat fixture. No real account, message, network request, or
        delivery. {feedback}
      </p>
      <ChatWorkspace
        access={access}
        t={(en) => en}
        markdown
        links={false}
        composer={{
          authorityKey: 'synthetic-fixture-' + sample,
          conversationId: selected,
          value: draft,
          limit: 4000,
          editing,
          onChange: setDraft,
          onSubmit: () =>
            setFeedback('Composer validated. No message was sent.'),
          onCancelEdit: () => {
            setDraft('')
            setEditing(false)
          },
        }}
        onSelect={(id) => {
          setSelected(id)
          setDraft('')
          setEditing(false)
          setFeedback('')
        }}
        onStart={() =>
          setFeedback('New conversation is not connected to an API.')
        }
        onEdit={(id) => {
          const message = messages.find((row) => row.id === id)
          if (
            !message ||
            message.state !== 'sent' ||
            !message.own ||
            !message.canEdit
          )
            return
          setDraft(message.body)
          setEditing(true)
          setFeedback('Local edit only, no message was modified.')
        }}
        onDelete={() =>
          setFeedback(
            'Deletion requires confirmation and fresh authority; not connected in this fixture.',
          )
        }
        onRetry={() =>
          setFeedback('Retry control inspected. No message was sent.')
        }
        onToggleMute={(_id, next) => setMuted(next)}
      />
    </div>
  )
}
