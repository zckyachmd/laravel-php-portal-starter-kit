import type { NavigationNode } from '../../services/api/generated/navigationNode.ts'
export type NavNode = NavigationNode
export type Placement = { parent: string | null; before: string | null }
export function siblings(tree: readonly NavNode[], parent: string | null) {
  return tree
    .filter((node) => node.parent_id === parent)
    .sort((a, b) => a.position - b.position)
}
export function orderedTree(tree: readonly NavNode[]): NavNode[] {
  const result: NavNode[] = []
  const visit = (parent: string | null) => {
    siblings(tree, parent).forEach((node, position) => {
      result.push({ ...node, position })
      if (node.kind !== 'link') visit(node.id)
    })
  }
  visit(null)
  return result
}
export function canMove(
  tree: readonly NavNode[],
  id: string,
  placement: Placement,
) {
  const node = tree.find((item) => item.id === id)
  if (
    !node ||
    node.locked ||
    placement.parent === 'settings' ||
    placement.parent === id ||
    placement.before === id
  )
    return false
  const parent = tree.find((item) => item.id === placement.parent)
  if (placement.parent !== null && !parent) return false
  if (node.kind === 'group' && parent) return false
  if (node.kind === 'folder' && parent && parent.kind !== 'group') return false
  if (node.kind === 'link' && parent?.kind === 'link') return false
  if (
    placement.before !== null &&
    !tree.some(
      (item) =>
        item.id === placement.before && item.parent_id === placement.parent,
    )
  )
    return false
  return true
}
export function moveNode(
  tree: readonly NavNode[],
  id: string,
  placement: Placement,
): NavNode[] {
  if (!canMove(tree, id, placement)) return [...tree]
  const node = tree.find((item) => item.id === id)!
  const oldSiblings = siblings(tree, node.parent_id).filter(
    (item) => item.id !== id,
  )
  const destination = siblings(tree, placement.parent).filter(
    (item) => item.id !== id,
  )
  const index =
    placement.before === null
      ? destination.length
      : destination.findIndex((item) => item.id === placement.before)
  destination.splice(index, 0, { ...node, parent_id: placement.parent })
  const remaining = tree.filter(
    (item) =>
      item.id !== id &&
      item.parent_id !== node.parent_id &&
      item.parent_id !== placement.parent,
  )
  return orderedTree([
    ...remaining,
    ...(node.parent_id !== placement.parent
      ? oldSiblings.map((item, position) => ({ ...item, position }))
      : []),
    ...destination.map((item, position) => ({ ...item, position })),
  ])
}
export function stepNode(
  tree: readonly NavNode[],
  id: string,
  direction: -1 | 1,
): NavNode[] {
  const node = tree.find((item) => item.id === id)
  if (!node || node.locked) return [...tree]
  const group = siblings(tree, node.parent_id)
  const movable = group.filter((item) => !item.locked)
  const adjacent =
    movable[movable.findIndex((item) => item.id === id) + direction]
  if (!adjacent) return [...tree]
  return orderedTree(
    tree.map((item) =>
      item.id === id
        ? { ...item, position: adjacent.position }
        : item.id === adjacent.id
          ? { ...item, position: node.position }
          : item,
    ),
  )
}
export function addContainer(
  tree: readonly NavNode[],
  node: NavNode,
): NavNode[] {
  if (
    node.kind === 'link' ||
    node.parent_id === 'settings' ||
    tree.some((item) => item.id === node.id)
  )
    return [...tree]
  const parent = tree.find((item) => item.id === node.parent_id)
  if (
    node.parent_id !== null &&
    (!parent || parent.kind !== 'group' || node.kind !== 'folder')
  )
    return [...tree]
  return orderedTree([
    ...tree,
    { ...node, position: siblings(tree, node.parent_id).length },
  ])
}
export function deleteContainer(tree: readonly NavNode[], id: string) {
  const node = tree.find((item) => item.id === id)
  if (!node || node.locked || node.kind === 'link' || siblings(tree, id).length)
    return [...tree]
  return orderedTree(tree.filter((item) => item.id !== id))
}
export function sameTree(a: readonly NavNode[], b: readonly NavNode[]) {
  return JSON.stringify(orderedTree(a)) === JSON.stringify(orderedTree(b))
}
export function locationLabel(
  tree: readonly NavNode[],
  parent: string | null,
  locale: 'en' | 'id',
): string {
  if (!parent) return locale === 'id' ? 'Tanpa grup' : 'Ungrouped'
  const path: string[] = []
  let node = tree.find((item) => item.id === parent)
  while (node && path.length < 2) {
    path.unshift(locale === 'id' ? node.label_id : node.label_en)
    node = tree.find((item) => item.id === node?.parent_id)
  }
  return path.join(' / ')
}
