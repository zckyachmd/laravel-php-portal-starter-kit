import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  eligibleAnnouncementReadReceipt,
  type AnnouncementReaderDetail,
} from '../announcement-state'
import { AnnouncementMarkdown } from './announcement-markdown'

export type AnnouncementReadReceipt = (
  detail: AnnouncementReaderDetail,
  signal: AbortSignal,
) => Promise<void>

/** A receipt is attempted only after the exact authorized body is visibly rendered. */
export function AnnouncementReaderContent({
  detail,
  onReadReceipt,
}: {
  detail: AnnouncementReaderDetail
  onReadReceipt?: AnnouncementReadReceipt
}) {
  const node = useRef<HTMLDivElement>(null)
  const rendered = useRef(detail)
  useLayoutEffect(() => {
    rendered.current = detail
  }, [detail])
  const attempted = useRef<string | null>(null)
  const { id, publish_generation: generation } = detail

  useEffect(() => {
    const element = node.current
    if (!element || generation !== 1 || !onReadReceipt) return
    const key = id + ':' + generation
    const controller = new AbortController()
    let frame = 0
    let secondFrame = 0
    const check = () => {
      if (
        controller.signal.aborted ||
        attempted.current === key ||
        document.visibilityState !== 'visible'
      )
        return
      const bounds = element.getBoundingClientRect()
      if (
        bounds.height <= 0 ||
        bounds.width <= 0 ||
        bounds.bottom <= 0 ||
        bounds.top >= window.innerHeight ||
        bounds.right <= 0 ||
        bounds.left >= window.innerWidth
      )
        return
      cancelAnimationFrame(frame)
      cancelAnimationFrame(secondFrame)
      frame = requestAnimationFrame(() => {
        secondFrame = requestAnimationFrame(() => {
          if (
            controller.signal.aborted ||
            attempted.current === key ||
            document.visibilityState !== 'visible' ||
            !element.isConnected
          )
            return
          const current = rendered.current
          const visible = element.getBoundingClientRect()
          if (
            !eligibleAnnouncementReadReceipt(
              current,
              id,
              visible.height > 0 &&
                visible.width > 0 &&
                visible.bottom > 0 &&
                visible.top < window.innerHeight &&
                visible.right > 0 &&
                visible.left < window.innerWidth,
              Date.now(),
            )
          )
            return
          attempted.current = key
          void onReadReceipt(current, controller.signal).catch(() => {
            // No toast or repeated background mutation. A subsequent explicit open
            // may retry; the server uniquely records the first eligible receipt.
          })
        })
      })
    }
    document.addEventListener('visibilitychange', check)
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? undefined
        : new IntersectionObserver(check)
    observer?.observe(element)
    if (!observer)
      window.addEventListener('scroll', check, { passive: true, capture: true })
    check()
    return () => {
      controller.abort()
      observer?.disconnect()
      cancelAnimationFrame(frame)
      cancelAnimationFrame(secondFrame)
      document.removeEventListener('visibilitychange', check)
      if (!observer) window.removeEventListener('scroll', check, true)
    }
  }, [id, generation, onReadReceipt])

  return (
    <div ref={node} data-news-reader-content>
      <AnnouncementMarkdown value={detail.body_markdown} />
    </div>
  )
}
