/** Enter submits without interfering with IME, newlines, or retry controls. */
export function chatEnterAction(
  event: {
    key: string
    shiftKey: boolean
    altKey: boolean
    ctrlKey: boolean
    metaKey: boolean
    repeat: boolean
    isComposing: boolean
    keyCode?: number
  },
  canSend: boolean,
  retry: boolean,
): 'native' | 'block' | 'send' {
  if (
    event.key !== 'Enter' ||
    event.shiftKey ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.isComposing ||
    event.keyCode === 229
  )
    return 'native'
  return !event.repeat && canSend && !retry ? 'send' : 'block'
}
