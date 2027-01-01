import { useRef, useState, type RefObject } from 'react'
import { CheckCircle2, FileJson, RefreshCcw, X } from 'lucide-react'
import {
  Attachment,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentContent,
  AttachmentTitle,
  AttachmentDescription,
  AttachmentActions,
  AttachmentAction,
} from '@/components/ui/attachment'
import { Bubble, BubbleContent, BubbleGroup } from '@/components/ui/bubble'
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageHeader,
  MessageGroup,
} from '@/components/ui/message'
import {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerButton,
} from '@/components/ui/message-scroller'
import { Marker, MarkerContent } from '@/components/ui/marker'
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoices,
  QuestionnaireTitle,
  QuestionnaireDescription,
  QuestionnaireItem,
  QuestionnaireProgress,
  QuestionnairePrevious,
  QuestionnaireSkip,
  QuestionnaireNext,
  QuestionnaireSubmit,
  QuestionnaireInput,
  QuestionnaireChoiceDescription,
} from '@/components/ui/questionnaire'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleTrigger,
  TraceCollapsibleContent,
  TraceLine,
  TraceIcon,
  TraceTitle,
  TraceDescription,
} from '@/components/ui/trace'
import {
  CodeBlock,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockContent,
  CodeBlockLine,
} from '@/components/ui/code-block'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useMessageScroller } from '@/hooks/use-message-scroller'
import { Spinner } from '@/components/ui/spinner'
import { Badge } from '@/components/ui/badge'
import { useHighlightedCode } from '@/hooks/use-highlighted-code'
import { Specimen } from './registry-specimen'
import { ChatWorkspaceSpecimen } from './chat-workspace-specimen'

const fixture =
  '{ "event": "session.revoked", "actor": "usr_912", "status": "ok", "duration_ms": 142 }'
function FileName({ name }: { name: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={name}
          aria-label={'Show full filename: ' + name}
          className="min-h-11 w-full min-w-0 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-6"
        >
          <AttachmentTitle>{name}</AttachmentTitle>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 max-w-[calc(100vw_-_2rem)] break-all text-sm">
        <span className="mb-1 block text-xs text-muted-foreground">
          Full filename
        </span>
        <span>{name}</span>
      </PopoverContent>
    </Popover>
  )
}

function JumpToLatest({
  viewport,
}: {
  viewport: RefObject<HTMLDivElement | null>
}) {
  const { scrollToEnd } = useMessageScroller()
  return (
    <div className="relative h-12 shrink-0 border-t border-border/70">
      <MessageScrollerButton
        direction="end"
        // The reserved footer keeps the floating jump control off the message content.
        className="w-auto rounded-lg px-3 bottom-1 data-[direction=end]:bottom-1 shadow-sm bg-card text-card-foreground"
        size="sm"
        behavior="instant"
        onClick={(event) => {
          event.preventDefault()
          scrollToEnd({ behavior: 'instant' })
          viewport.current?.focus({ preventScroll: true })
        }}
      >
        Jump to latest ↓
      </MessageScrollerButton>
    </div>
  )
}

export default function Communication() {
  const [attachmentState, setAttachmentState] = useState<
    'error' | 'uploading' | 'done'
  >('error')
  const [hasAttachment, setHasAttachment] = useState(true)
  const [extra, setExtra] = useState(false)
  const [submitted, setSubmitted] = useState('')
  const [empty, setEmpty] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const removeAttachment = useRef<HTMLButtonElement>(null)
  const addNote = useRef<HTMLButtonElement>(null)
  const toggleEmpty = useRef<HTMLButtonElement>(null)
  const lines = useHighlightedCode(fixture, 'json')
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Specimen
        title="Generic message and attachment"
        description="Reusable local thread and file states, not an enabled chat or AI product feature."
      >
        <MessageScrollerProvider defaultScrollPosition="start">
          <MessageScroller className="h-[330px] min-w-0 rounded-xl border bg-muted/20 p-3">
            <MessageScrollerViewport
              ref={viewport}
              aria-label="Synthetic preview thread"
              className="h-auto flex-1 rounded-md focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <MessageScrollerContent className="gap-4 pb-3">
                {empty ? (
                  <MessageScrollerItem messageId="empty">
                    <p className="py-12 text-center text-sm text-muted-foreground">
                      No messages in this thread yet.
                    </p>
                  </MessageScrollerItem>
                ) : (
                  <>
                    <MessageScrollerItem messageId="marker">
                      <Marker variant="separator">
                        <MarkerContent>Today · Dec 22</MarkerContent>
                      </Marker>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="m1">
                      <MessageGroup>
                        <Message>
                          <MessageAvatar className="size-8">NP</MessageAvatar>
                          <MessageContent>
                            <MessageHeader>Nadia Putri · 14:12</MessageHeader>
                            <BubbleGroup>
                              <Bubble>
                                <BubbleContent>
                                  Uploaded the schema fixture.
                                </BubbleContent>
                              </Bubble>
                            </BubbleGroup>
                            <AttachmentGroup className="flex-col items-stretch gap-2 overflow-x-hidden sm:flex-row sm:overflow-x-auto">
                              <Attachment className="w-full sm:w-fit">
                                <AttachmentMedia>
                                  <FileJson />
                                </AttachmentMedia>
                                <AttachmentContent className="basis-20 sm:basis-auto">
                                  <FileName name="workspace-webhook-signature-schema-v2.json" />
                                  <AttachmentDescription>
                                    14 KB · local fixture
                                  </AttachmentDescription>
                                </AttachmentContent>
                              </Attachment>
                              {hasAttachment && (
                                <Attachment
                                  state={attachmentState}
                                  className="w-full sm:w-fit"
                                >
                                  <AttachmentMedia>
                                    {attachmentState === 'uploading' ? (
                                      <Spinner />
                                    ) : (
                                      <FileJson />
                                    )}
                                  </AttachmentMedia>
                                  <AttachmentContent className="basis-20 sm:basis-auto">
                                    <FileName name="audit-fixture.json" />
                                    <AttachmentDescription role="status">
                                      {attachmentState === 'error'
                                        ? 'Failed · retry'
                                        : attachmentState === 'uploading'
                                          ? 'Uploading preview'
                                          : 'Upload complete'}
                                    </AttachmentDescription>
                                  </AttachmentContent>
                                  <AttachmentActions className="w-full justify-end border-t pt-1 sm:w-auto sm:border-0 sm:pt-0">
                                    {attachmentState !== 'done' && (
                                      <AttachmentAction
                                        aria-label={
                                          attachmentState === 'error'
                                            ? 'Retry attachment'
                                            : 'Complete local upload'
                                        }
                                        size="icon"
                                        onClick={() => {
                                          if (attachmentState === 'error') {
                                            setAttachmentState('uploading')
                                          } else {
                                            removeAttachment.current?.focus()
                                            setAttachmentState('done')
                                          }
                                        }}
                                      >
                                        {attachmentState === 'error' ? (
                                          <RefreshCcw />
                                        ) : (
                                          <CheckCircle2 />
                                        )}
                                      </AttachmentAction>
                                    )}
                                    <AttachmentAction
                                      ref={removeAttachment}
                                      aria-label="Remove attachment"
                                      size="icon"
                                      onClick={() => {
                                        if (extra) toggleEmpty.current?.focus()
                                        else addNote.current?.focus()
                                        setHasAttachment(false)
                                      }}
                                    >
                                      <X />
                                    </AttachmentAction>
                                  </AttachmentActions>
                                </Attachment>
                              )}
                            </AttachmentGroup>
                          </MessageContent>
                        </Message>
                        <Message align="end">
                          <MessageContent>
                            <Bubble align="end">
                              <BubbleContent>
                                Verified locally. Ready for review.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageGroup>
                    </MessageScrollerItem>
                    {Array.from({ length: 3 }, (_, i) => (
                      <MessageScrollerItem key={i} messageId={'audit-' + i}>
                        <Message>
                          <MessageContent>
                            <MessageHeader>Review note {i + 1}</MessageHeader>
                            <Bubble>
                              <BubbleContent>
                                Record {i + 1} is bounded to the synthetic
                                fixture. No remote action was submitted.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    ))}
                    {extra && (
                      <MessageScrollerItem messageId="extra">
                        <Message align="end">
                          <MessageContent>
                            <Bubble align="end">
                              <BubbleContent>
                                Additional note created locally.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )}
                  </>
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            {!empty && <JumpToLatest viewport={viewport} />}
          </MessageScroller>
        </MessageScrollerProvider>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            ref={addNote}
            onClick={() => setExtra(true)}
            disabled={extra || empty}
          >
            Add note
          </Button>
          <Button
            variant="outline"
            size="sm"
            ref={toggleEmpty}
            onClick={() => setEmpty((v) => !v)}
          >
            {empty ? 'Show sample thread' : 'Empty state'}
          </Button>
        </div>
      </Specimen>
      <div className="min-w-0 xl:col-span-2">
        <Specimen
          title="Chat workspace"
          description="Synthetic presentation only; no server connection or delivery."
        >
          <ChatWorkspaceSpecimen />
        </Specimen>
      </div>
      <Specimen
        title="Questionnaire"
        description="Radio choices, optional notes, skip and submit states."
      >
        {submitted ? (
          <>
            <Badge variant="outline">Submitted</Badge>
            <p role="status" className="text-sm">
              Selected: {submitted}
            </p>
            <Button variant="outline" onClick={() => setSubmitted('')}>
              Reset specimen
            </Button>
          </>
        ) : (
          <Questionnaire
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              setSubmitted(
                String(data.get('format') ?? 'No format') +
                  (data.get('notes') ? ' · ' + String(data.get('notes')) : ''),
              )
            }}
          >
            <QuestionnaireProgress />
            <QuestionnaireItem name="format" required>
              <QuestionnaireTitle>
                Which export format should this report use?
              </QuestionnaireTitle>
              <QuestionnaireDescription>
                Only local preview preference, no export job is queued.
              </QuestionnaireDescription>
              <QuestionnaireChoices>
                <QuestionnaireChoice value="CSV">
                  <span>CSV (.csv)</span>
                  <QuestionnaireChoiceDescription>
                    Plain data interchange
                  </QuestionnaireChoiceDescription>
                </QuestionnaireChoice>
                <QuestionnaireChoice value="Excel">
                  <span>Excel (.xlsx)</span>
                  <QuestionnaireChoiceDescription>
                    Spreadsheet workbook
                  </QuestionnaireChoiceDescription>
                </QuestionnaireChoice>
              </QuestionnaireChoices>
            </QuestionnaireItem>
            <QuestionnaireItem name="notes">
              <QuestionnaireTitle>Optional note</QuestionnaireTitle>
              <QuestionnaireInput placeholder="Add a note" />
            </QuestionnaireItem>
            <QuestionnaireActions>
              <QuestionnairePrevious />
              <QuestionnaireSkip />
              <QuestionnaireNext />
              <QuestionnaireSubmit />
            </QuestionnaireActions>
          </Questionnaire>
        )}
      </Specimen>
      <Specimen
        title="Trace and code block"
        description="Expandable step states, horizontal code overflow, copy and syntax highlighting."
      >
        <Trace>
          <TraceCollapsible defaultOpen>
            <TraceCollapsibleTrigger className="min-h-11">
              <TraceLine>
                <TraceIcon>
                  <CheckCircle2 />
                </TraceIcon>
                <TraceTitle>Validate schema</TraceTitle>
                <TraceDescription>38ms</TraceDescription>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <p className="text-sm">Synthetic payload fields are valid.</p>
            </TraceCollapsibleContent>
          </TraceCollapsible>
          <TraceCollapsible>
            <TraceCollapsibleTrigger className="min-h-11">
              <TraceLine>
                <TraceIcon>
                  <CheckCircle2 />
                </TraceIcon>
                <TraceTitle>Format output</TraceTitle>
                <TraceDescription>104ms</TraceDescription>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <p className="text-sm">JSON output is ready for inspection.</p>
            </TraceCollapsibleContent>
          </TraceCollapsible>
          <TraceLine status="error">
            <TraceIcon>
              <X />
            </TraceIcon>
            <TraceTitle>Optional remote step skipped</TraceTitle>
          </TraceLine>
        </Trace>
        <CodeBlock>
          <CodeBlockHeader>
            <CodeBlockTitle>audit-fixture.json</CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={fixture} size="icon" />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent lineNumbers>
            {lines.map((line, index) => (
              <CodeBlockLine key={index}>{line}</CodeBlockLine>
            ))}
          </CodeBlockContent>
        </CodeBlock>
      </Specimen>
    </div>
  )
}
