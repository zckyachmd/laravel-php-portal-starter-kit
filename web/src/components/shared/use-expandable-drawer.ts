import { useMemo, useRef, useState } from 'react'

const full = 0.92

export function useExpandableDrawer(compact = 0.56) {
  const snapPoints = useMemo(() => [compact, full], [compact])
  const [expanded, setExpanded] = useState(false)
  const dragged = useRef(false)
  return {
    expanded,
    setExpanded,
    handlePointerDown: () => {
      dragged.current = false
    },
    handleClick: () => {
      if (!dragged.current) setExpanded((value) => !value)
      dragged.current = false
    },
    reset: () => setExpanded(false),
    rootProps: {
      handleOnly: true,
      snapPoints,
      activeSnapPoint: expanded ? full : compact,
      setActiveSnapPoint: (point: string | number | null) =>
        setExpanded(point === full),
      fadeFromIndex: 0,
      snapToSequentialPoint: true,
      onDrag: () => {
        dragged.current = true
      },
    },
  }
}
