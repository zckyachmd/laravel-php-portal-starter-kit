import { Fragment } from 'react'
import { parseAnnouncementInline } from '../announcement-state'
function Inline({ text }: { text: string }) {
  return parseAnnouncementInline(text).map((token, index) => {
    switch (token.kind) {
      case 'strong':
        return <strong key={index}>{token.value}</strong>
      case 'emphasis':
        return <em key={index}>{token.value}</em>
      case 'strike':
        return <del key={index}>{token.value}</del>
      case 'code':
        return (
          <code key={index} className="rounded bg-muted px-1 font-mono text-xs">
            {token.value}
          </code>
        )
      case 'link':
        return (
          <a
            key={index}
            href={token.href}
            rel="noopener noreferrer"
            target="_blank"
            className="break-all font-medium text-primary underline underline-offset-2"
          >
            {token.value}
          </a>
        )
      default:
        return <Fragment key={index}>{token.value}</Fragment>
    }
  })
}
export function AnnouncementMarkdown({ value }: { value: string }) {
  return (
    <div
      className="min-w-0 space-y-2 break-words text-sm leading-relaxed"
      data-news-markdown
    >
      {value.split(/\r?\n/).map((line, index) => {
        const heading = /^(#{1,3})\s+(.+)$/.exec(line)
        if (heading)
          return (
            <p key={index} className="font-semibold">
              <Inline text={heading[2]} />
            </p>
          )
        if (/^[-*] /.test(line))
          return (
            <p key={index} className="pl-3">
              <span aria-hidden>• </span>
              <Inline text={line.slice(2)} />
            </p>
          )
        if (/^> /.test(line))
          return (
            <blockquote
              key={index}
              className="border-l-2 bg-muted/40 px-3 py-2 text-muted-foreground"
            >
              <Inline text={line.slice(2)} />
            </blockquote>
          )
        return (
          <p key={index} className="whitespace-pre-wrap">
            {line ? <Inline text={line} /> : <br />}
          </p>
        )
      })}
    </div>
  )
}
