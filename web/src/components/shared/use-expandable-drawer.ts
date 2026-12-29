import { useRef, useState } from 'react'

const compact = 0.56
const full = 0.92
const snapPoints = [compact, full]

export function useExpandableDrawer() {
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
