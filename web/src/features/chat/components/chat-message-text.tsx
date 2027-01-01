import { parseChatText, type ChatInline } from '../chat-text'

function Inline({ token }: { token: ChatInline }) {
  switch (token.kind) {
    case 'bold':
      return <strong>{token.text}</strong>
    case 'italic':
      return <em>{token.text}</em>
    case 'strike':
      return <s>{token.text}</s>
    case 'code':
      return (
        <code className="rounded bg-background/70 px-1 py-0.5 font-mono text-xs wrap-anywhere">
          {token.text}
        </code>
      )
    case 'link':
      return (
        <a
          href={token.href}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="text-sidebar-primary underline underline-offset-2 wrap-anywhere"
        >
          {token.text} <span className="text-xs">({token.domain})</span>
        </a>
      )
    default:
      return <>{token.text}</>
  }
}

export function ChatMessageText({
  text,
  markdown,
  links,
}: {
  text: string
  markdown: boolean
  links: boolean
}) {
  return (
    <div className="min-w-0 space-y-2 whitespace-pre-wrap wrap-anywhere">
      {parseChatText(text, { markdown, links }).map((block, index) =>
        block.kind === 'code' ? (
          <pre
            key={index}
            tabIndex={0}
            className="max-w-full overflow-x-auto rounded-md border bg-background/70 p-2 font-mono text-xs leading-relaxed whitespace-pre focus-visible:ring-2 focus-visible:ring-ring"
          >
            <code>{block.text}</code>
          </pre>
        ) : block.kind === 'quote' ? (
          <blockquote
            key={index}
            className="border-l-2 border-sidebar-primary/60 pl-2 text-muted-foreground"
          >
            {block.tokens.map((token, i) => (
              <Inline key={i} token={token} />
            ))}
          </blockquote>
        ) : (
          <div key={index}>
            {block.tokens.map((token, i) => (
              <Inline key={i} token={token} />
            ))}
          </div>
        ),
      )}
    </div>
  )
}
