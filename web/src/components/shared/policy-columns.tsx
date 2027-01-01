import type { ReactNode } from 'react'

export function PolicyColumns({
  left,
  right,
}: {
  left: ReactNode
  right: ReactNode
}) {
  return (
    <div
      data-policy-columns
      className="grid min-w-0 items-start gap-5 lg:grid-cols-2"
    >
      <div className="grid min-w-0 gap-5">{left}</div>
      <div className="grid min-w-0 gap-5">{right}</div>
    </div>
  )
}
