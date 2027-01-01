import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createRouteProgressController,
  routeProgressRevealMs,
  routeProgressStage as stage,
  type RouteProgressStatus,
} from '../src/app/route-progress-controller.ts'

const location = (href: string) => ({ href, pathname: href.split('?')[0] })

function setup() {
  let time = 0
  let cursor = 0
  const tasks = new Map<number, { at: number; callback: () => void }>()
  const schedule = (callback: () => void, delay: number) => {
    const id = ++cursor
    tasks.set(id, { at: time + delay, callback })
    return id
  }
  const cancel = (id: number) => {
    tasks.delete(id)
  }
  const updates: (RouteProgressStatus | null)[] = []
  const controller = createRouteProgressController(
    {
      timeout: schedule,
      cancelTimeout: cancel,
      frame: (callback) => schedule(callback, 16),
      cancelFrame: cancel,
    },
    (status) => updates.push(status),
  )
  return {
    controller,
    shown: () => updates.filter((status) => status !== null),
    latest: () => updates.at(-1),
    pending: () => tasks.size,
    advance(ms: number) {
      const until = time + ms
      for (;;) {
        const next = [...tasks].sort((a, b) => a[1].at - b[1].at)[0]
        if (!next || next[1].at > until) break
        const [id, { at, callback }] = next
        tasks.delete(id)
        time = at
        callback()
      }
      time = until
    },
  }
}

test('warm path settling within 120ms never flashes the route indicator', () => {
  const s = setup()
  s.controller.beforeNavigate(location('/roles'), location('/users'))
  s.advance(routeProgressRevealMs - 1)
  s.controller.advance('/users', stage.mounting)
  s.controller.finish('/users')
  s.advance(500)
  assert.deepEqual(s.shown(), [])
  assert.equal(s.pending(), 0)
})

test('slow paths reveal exactly the latest known checkpoint after the threshold', () => {
  const s = setup()
  s.controller.begin(location('/users'))
  s.controller.advance('/users', stage.loading)
  s.advance(100)
  s.controller.advance('/users', stage.loaded)
  s.advance(19)
  assert.deepEqual(s.shown(), [])
  s.advance(1)
  assert.deepEqual(s.latest(), { navigation: 1, progress: stage.loaded })
  s.controller.advance('/users', stage.mounting)
  s.controller.advance('/users', stage.loading) // out-of-order event never regresses
  assert.equal(s.latest()?.progress, stage.mounting)
  s.controller.finish('/users')
  assert.equal(s.latest()?.progress, stage.resolved)
  s.advance(132)
  assert.equal(s.latest(), null)
  assert.equal(s.pending(), 0)
})

test('same-path filters, tabs and pagination never schedule a route reveal', () => {
  const s = setup()
  s.controller.beforeNavigate(
    location('/users'),
    location('/users?userQ=Avery'),
  )
  s.controller.advance('/users?userQ=Avery', stage.loading)
  s.controller.finish('/users?userQ=Avery')
  s.advance(500)
  assert.deepEqual(s.shown(), [])
  assert.equal(s.pending(), 0)
})

test('canonical query redirect within an active path preserves the first deadline', () => {
  const s = setup()
  s.controller.beforeNavigate(location('/roles'), location('/users?tab=users'))
  s.advance(90)
  s.controller.beforeNavigate(location('/roles'), location('/users'))
  s.controller.advance('/users?tab=users', stage.loaded) // stale href ignored
  s.controller.advance('/users', stage.loading)
  s.advance(30)
  assert.deepEqual(s.latest(), { navigation: 1, progress: stage.loading })
  s.controller.finish('/users')
  s.advance(132)
  assert.equal(s.latest(), null)
})

test('rapid path changes cancel the first reveal and ignore stale completion', () => {
  const s = setup()
  s.controller.beforeNavigate(location('/dashboard'), location('/users'))
  s.advance(100)
  s.controller.beforeNavigate(location('/dashboard'), location('/roles'))
  s.controller.finish('/users')
  s.advance(20)
  assert.deepEqual(s.shown(), [])
  s.advance(99)
  assert.deepEqual(s.shown(), [])
  s.advance(1)
  assert.deepEqual(s.latest(), { navigation: 2, progress: stage.navigation })
})

test('returning to the committed pathname cancels abandoned navigation', () => {
  const s = setup()
  s.controller.beforeNavigate(location('/dashboard'), location('/roles'))
  s.advance(80)
  s.controller.beforeNavigate(
    location('/dashboard'),
    location('/dashboard?view=all'),
  )
  s.advance(500)
  assert.deepEqual(s.shown(), [])
  assert.equal(s.pending(), 0)
})

test('query-only navigation after a completed path clears its lingering completion state', () => {
  const s = setup()
  s.controller.begin(location('/users'))
  s.advance(120)
  s.controller.finish('/users')
  assert.equal(s.latest()?.progress, stage.resolved)
  s.controller.beforeNavigate(location('/users'), location('/users?userPage=2'))
  assert.equal(s.latest(), null)
  s.advance(500)
  assert.equal(s.latest(), null)
  assert.equal(s.pending(), 0)
})

test('a previous committed-state cleanup never hides a new slow route', () => {
  const s = setup()
  s.controller.begin(location('/users'))
  s.advance(120)
  s.controller.finish('/users')
  s.advance(40) // completion timeout now pending
  s.controller.begin(location('/roles'))
  s.advance(120)
  assert.deepEqual(s.latest(), { navigation: 2, progress: stage.navigation })
  s.advance(500)
  assert.deepEqual(s.latest(), { navigation: 2, progress: stage.navigation })
})

test('disposal clears reveal and completion callbacks without publishing', () => {
  const s = setup()
  s.controller.begin(location('/roles'))
  s.controller.dispose()
  s.advance(500)
  assert.deepEqual(s.shown(), [])
  assert.equal(s.pending(), 0)
  s.controller.begin(location('/users'))
  s.advance(120)
  s.controller.finish('/users')
  s.controller.dispose()
  s.advance(500)
  assert.equal(s.latest()?.progress, stage.resolved)
  assert.equal(s.pending(), 0)
})
