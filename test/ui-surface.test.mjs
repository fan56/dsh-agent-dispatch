import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  apply,
  buildDispatchPanelBlocks,
  buildDispatchStatusSpec,
  mountUiSurface,
  resolveUiSurface,
  resolveConfig,
  UI_PANEL_ID,
  UI_PLUGIN_ID,
  UI_STATUS_ID,
} from '../lib/index.js'
import { agentFile, hermeticDeps, tempRosterDir } from './helpers.mjs'

function makeStubSurface() {
  const statuses = new Map()
  const panels = new Map()
  const opened = []
  let statusDisposed = 0
  let panelDisposed = 0
  const surface = {
    registerStatus(def) {
      statuses.set(def.id, def)
      return {
        dispose() {
          statuses.delete(def.id)
          statusDisposed += 1
        },
      }
    },
    registerPanel(def) {
      panels.set(def.id, def)
      return {
        dispose() {
          panels.delete(def.id)
          panelDisposed += 1
        },
      }
    },
    openPanel(panelId) {
      opened.push(panelId)
    },
    updatePanel(panelId, patch) {
      const prev = panels.get(panelId)
      if (!prev) return
      panels.set(panelId, { ...prev, ...patch })
    },
  }
  return {
    surface,
    statuses,
    panels,
    opened,
    getStatusDisposed: () => statusDisposed,
    getPanelDisposed: () => panelDisposed,
  }
}

function makeSnapshot(overrides = {}) {
  const cfg = resolveConfig({ mode: 'once' })
  return {
    enabled: true,
    mode: cfg.mode,
    configured: true,
    agentsDir: '/tmp/agents',
    toolName: cfg.toolName,
    provider: cfg.provider,
    model: cfg.model,
    triggers: cfg.triggers,
    autoKeywordsCount: cfg.autoKeywords.length,
    thresholds: cfg.thresholds,
    timeoutMs: cfg.timeoutMs,
    stateChars: cfg.stateChars,
    logDir: null,
    skipSubagentSessions: cfg.skipSubagentSessions,
    includeDismissLine: cfg.includeDismissLine,
    roster: {
      agents: [
        {
          path: '/tmp/agents/workhorse.md',
          meta: {
            name: 'workhorse',
            displayName: '牛马狗',
            description: 'Main worker for coding, debugging, testing, and deployment.',
            deep: 0,
            thinking: 'medium',
            maxRounds: 12,
          },
          body: '',
        },
      ],
      broken: [{ path: '/tmp/agents/broken.md', error: 'missing frontmatter' }],
    },
    ...overrides,
  }
}

async function waitFor(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('timed out waiting for condition')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

test('absent ctx.uiSurface returns a safe no-op handle', () => {
  const handle = mountUiSurface({
    ctx: { get: () => undefined },
    getSnapshot: () => makeSnapshot(),
  })
  assert.equal(handle.active, false)
  assert.doesNotThrow(() => handle.refresh())
  assert.doesNotThrow(() => handle.openPanel())
  assert.doesNotThrow(() => handle.dispose())
})

test('resolveUiSurface guards Cordis 4 direct property access and scopes via forPlugin', () => {
  const throwingCtx = {
    get() {
      return undefined
    },
    get uiSurface() {
      throw new Error('cannot get property "uiSurface" without inject')
    },
  }
  assert.equal(resolveUiSurface(throwingCtx), undefined)

  const seen = []
  const base = makeStubSurface().surface
  const scoped = makeStubSurface().surface
  base.forPlugin = (pluginId) => {
    seen.push(pluginId)
    return scoped
  }
  const resolved = resolveUiSurface({
    get(name) {
      return name === 'uiSurface' ? base : undefined
    },
  })
  assert.equal(resolved, scoped)
  assert.deepEqual(seen, [UI_PLUGIN_ID])
})

test('status pill and overview panel blocks render enabled state, roster table, and policy kv', () => {
  const snap = makeSnapshot()
  const status = buildDispatchStatusSpec(snap)
  assert.equal(status.id, UI_STATUS_ID)
  assert.match(status.text, /on \(once\)/)
  assert.match(status.text, /1 agent/)
  assert.equal(status.tone, 'success')
  assert.equal(status.align, 'right')

  const offStatus = buildDispatchStatusSpec(makeSnapshot({ enabled: false, mode: 'off', roster: { agents: [], broken: [] } }))
  assert.match(offStatus.text, /dispatch off · 0 agents/)
  assert.equal(offStatus.tone, 'muted')

  const noKeyStatus = buildDispatchStatusSpec(makeSnapshot({ enabled: false, mode: 'auto', configured: false }))
  assert.match(noKeyStatus.text, /off \(no key\)/)

  const blocks = buildDispatchPanelBlocks(snap)
  const badges = blocks.find((b) => b.type === 'badges')
  assert.ok(badges)
  const table = blocks.find((b) => b.type === 'table')
  assert.ok(table)
  assert.equal(table.rows[0][0], 'workhorse')
  assert.equal(table.rows[0][1], '牛马狗')
  assert.equal(table.rows[0][2], '0 (leaf)')
  assert.equal(table.rows[0][3], '12')
  assert.equal(table.rows[0][4], 'medium')

  const warningText = blocks.find((b) => b.type === 'text' && b.tone === 'warning')
  assert.ok(warningText)
  assert.match(warningText.text, /broken\.md/)

  const kv = blocks.find((b) => b.type === 'kv')
  assert.ok(kv)
  assert.ok(kv.rows.some((r) => r.key === 'Dispatch band' && r.value.includes('0.35') && r.value.includes('0.6')))
  assert.ok(kv.rows.some((r) => r.key === 'Agent gate' && r.value.includes('0.7') && r.value.includes('0.15')))
})

test('apply mounts status + panel, supports refresh action, command open, and clean dispose', async () => {
  const temp = tempRosterDir({
    'workhorse.md': agentFile({
      name: 'workhorse',
      display_name: '牛马狗',
      description: 'Main worker for coding and tests.',
      deep: 0,
    }),
  })
  const stub = makeStubSurface()
  const commands = []
  const disposers = []
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(key) {
      if (key === 'uiSurface') return stub.surface
      if (key === 'commands') {
        return {
          register(def) {
            commands.push(def)
            return () => {}
          },
        }
      }
      return undefined
    },
    on() {
      return () => {}
    },
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
    },
  }

  try {
    apply(ctx, { mode: 'once', agentsDir: temp.dir }, hermeticDeps())

    assert.equal(stub.statuses.has(UI_STATUS_ID), true)
    assert.equal(stub.panels.has(UI_PANEL_ID), true)
    const panel = stub.panels.get(UI_PANEL_ID)
    assert.equal(panel.title, 'Agent Dispatch')
    assert.equal(commands.length, 1)

    const refreshRes = await panel.onAction('refresh')
    assert.deepEqual(refreshRes, { refreshed: true })
    assert.match(stub.statuses.get(UI_STATUS_ID).text, /1 agent/)
    const ignoredRes = await panel.onAction('unknown')
    assert.deepEqual(ignoredRes, { ignored: 'unknown' })

    const uiCmdRes = await commands[0].handler({ rawInput: 'ui' })
    assert.equal(uiCmdRes.kind, 'success')
    await waitFor(() => stub.opened.length === 1)
    assert.deepEqual(stub.opened, [UI_PANEL_ID])

    const statusCmdRes = await commands[0].handler({ rawInput: 'status' })
    assert.equal(statusCmdRes.kind, 'success')
    assert.match(statusCmdRes.text, /workhorse/)
  } finally {
    for (const fn of disposers) fn()
    temp.cleanup()
  }

  assert.equal(stub.statuses.size, 0)
  assert.equal(stub.panels.size, 0)
  assert.ok(stub.getStatusDisposed() >= 1)
  assert.equal(stub.getPanelDisposed(), 1)
})

test('apply without uiSurface degrades /dsh-agent-dispatch ui to text summary', async () => {
  const temp = tempRosterDir({
    'oldfox.md': agentFile({
      name: 'oldfox',
      display_name: '老法师',
      description: 'Advisor for tricky analysis and code review.',
      deep: 0,
    }),
  })
  const commands = []
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(key) {
      if (key === 'commands') {
        return {
          register(def) {
            commands.push(def)
            return () => {}
          },
        }
      }
      return undefined
    },
    on() {
      return () => {}
    },
    effect(fn) {
      fn()
    },
  }
  try {
    apply(ctx, { mode: 'off', agentsDir: temp.dir }, hermeticDeps())
    assert.equal(commands.length, 1)
    const res = await commands[0].handler({ rawInput: 'ui' })
    assert.equal(res.kind, 'success')
    assert.match(res.text, /disabled \(off\)/)
    assert.match(res.text, /oldfox/)
  } finally {
    temp.cleanup()
  }
})
