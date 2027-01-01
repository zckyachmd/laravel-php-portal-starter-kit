// ID-based selection is independent of the visible page or sort order.
export function selectionState(
  selected: readonly string[],
  visible: readonly string[],
): { all: boolean; some: boolean; count: number } {
  const selectedSet = new Set(selected)
  const visibleSet = new Set(visible)
  const count = [...visibleSet].filter((id) => selectedSet.has(id)).length
  return {
    all: visibleSet.size > 0 && count === visibleSet.size,
    some: count > 0,
    count,
  }
}

export function toggleVisible(
  selected: readonly string[],
  visible: readonly string[],
): string[] {
  const visibleSet = new Set(visible)
  return selectionState(selected, visible).all
    ? [...new Set(selected)].filter((id) => !visibleSet.has(id))
    : [...new Set([...selected, ...visible])]
}

export function toggleRecord(
  selected: readonly string[],
  id: string,
): string[] {
  return selected.includes(id)
    ? selected.filter((value) => value !== id)
    : [...new Set([...selected, id])]
}
