import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addContainer,
  canMove,
  deleteContainer,
  moveNode,
  sameTree,
  siblings,
  stepNode,
  type NavNode,
} from '../src/features/modules/navigation-tree.ts'
const n = (
  id: string,
  kind: NavNode['kind'],
  parent_id: string | null,
  position: number,
  locked = false,
): NavNode => ({
  id,
  kind,
  parent_id,
  position,
  locked,
  label_en: id,
  label_id: id,
  icon: null,
  module_key: kind === 'link' ? id : null,
  shown: true,
})
const base = [
  n('workspace', 'group', null, 0, true),
  n('admin', 'link', 'workspace', 0, true),
  n('guide', 'link', 'workspace', 1),
  n('other', 'link', 'workspace', 2),
  n('resources', 'group', null, 1),
  n('catalog', 'folder', 'resources', 0),
]
test('moves across group, submenu and root without mutating original', () => {
  const nested = moveNode(base, 'guide', { parent: 'catalog', before: null })
  assert.equal(siblings(nested, 'catalog')[0]?.id, 'guide')
  assert.equal(siblings(base, 'workspace').length, 3)
  const root = moveNode(nested, 'guide', { parent: null, before: null })
  assert.equal(siblings(root, null).at(-1)?.id, 'guide')
  assert.equal(siblings(root, 'workspace')[0]?.id, 'admin')
})
test('rejects invalid depth, cycle, locked node, wrong before target', () => {
  for (const [id, p] of [
    ['resources', 'catalog'],
    ['catalog', 'catalog'],
    ['admin', null],
    ['guide', 'other'],
    ['catalog', 'guide'],
  ] as const)
    assert.equal(canMove(base, id, { parent: p, before: null }), false)
  assert.equal(
    canMove(base, 'guide', { parent: 'resources', before: 'other' }),
    false,
  )
  assert.ok(
    sameTree(base, moveNode(base, 'admin', { parent: null, before: null })),
  )
})
test('reorders siblings without moving protected anchor, deletes only empty containers', () => {
  const moved = stepNode(base, 'guide', 1)
  assert.deepEqual(
    siblings(moved, 'workspace').map((x) => x.id),
    ['admin', 'other', 'guide'],
  )
  assert.ok(sameTree(base, deleteContainer(base, 'resources')))
  const added = addContainer(base, n('new', 'folder', 'resources', 0))
  assert.equal(siblings(added, 'resources').length, 2)
  assert.ok(sameTree(base, deleteContainer(added, 'new')))
})

test('protected Settings folder is closed to custom placements, while protected root groups remain eligible', () => {
  const tree = [
    ...base,
    n('settings', 'folder', 'workspace', 3, true),
    n('settings-application', 'link', 'settings', 0, true),
    n('settings-security', 'link', 'settings', 1, true),
  ]
  for (const id of ['guide', 'catalog', 'resources']) {
    assert.equal(canMove(tree, id, { parent: 'settings', before: null }), false)
    assert.equal(
      canMove(tree, id, { parent: 'settings', before: 'settings-application' }),
      false,
    )
    assert.ok(
      sameTree(
        tree,
        moveNode(tree, id, {
          parent: 'settings',
          before: 'settings-application',
        }),
      ),
    )
  }
  assert.ok(
    sameTree(tree, addContainer(tree, n('new', 'folder', 'settings', 0))),
  )
  assert.ok(
    sameTree(tree, moveNode(tree, 'settings', { parent: null, before: null })),
  )
  assert.ok(sameTree(tree, stepNode(tree, 'settings-application', 1)))
  assert.equal(
    canMove(tree, 'catalog', { parent: 'workspace', before: 'settings' }),
    true,
  )
  assert.deepEqual(
    siblings(
      moveNode(tree, 'catalog', { parent: 'workspace', before: 'settings' }),
      'workspace',
    )
      .filter((n) => n.locked)
      .map((n) => n.id),
    ['admin', 'settings'],
  )
})
