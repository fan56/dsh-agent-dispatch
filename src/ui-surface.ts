/**
 * Optional Tier-A declarative UI integration for `ctx.uiSurface` (ADR-0015).
 *
 * Zero runtime dependencies: structural typing only, Cordis 4-safe lookup via
 * `ctx.get?.('uiSurface')` with `try/catch` around direct property fallback,
 * and namespace isolation via `forPlugin('@aiwayds/dsh-agent-dispatch')`.
 * When `ctx.uiSurface` is absent, `mountUiSurface()` returns a safe no-op handle.
 *
 * @module @aiwayds/dsh-agent-dispatch/ui-surface
 */

import { basename } from 'node:path'
import type { DispatchMode, Thresholds } from './config.ts'
import { criteriaDescription, type Roster } from './roster.ts'

export type UiTone = 'base' | 'muted' | 'accent' | 'success' | 'warning' | 'danger' | 'code'

export interface UiDisposable {
  dispose(): void
}

export interface UiActionSpec {
  readonly id: string
  readonly label: string
  readonly tone?: 'primary' | 'ghost' | 'danger'
}

export interface UiStatusSpec {
  readonly id: string
  readonly text: string
  readonly tone?: UiTone
  readonly priority?: number
  readonly align?: 'left' | 'right'
}

export type UiBlockSpec =
  | { readonly type: 'text'; readonly text: string; readonly tone?: UiTone; readonly bold?: boolean }
  | { readonly type: 'badges'; readonly items: readonly { readonly label: string; readonly tone?: UiTone }[] }
  | { readonly type: 'kv'; readonly rows: readonly { readonly key: string; readonly value: string; readonly tone?: UiTone }[] }
  | { readonly type: 'progress'; readonly label?: string; readonly done: number; readonly total: number; readonly detail?: string }
  | { readonly type: 'table'; readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[] }
  | { readonly type: 'tabs'; readonly activeId?: string; readonly tabs: readonly { readonly id: string; readonly title: string; readonly body: readonly UiBlockSpec[] }[] }

export interface UiPanelRegistration {
  readonly id: string
  readonly title: string
  readonly size?: 'medium' | 'large' | 'xlarge' | 'full'
  readonly blocks?: readonly UiBlockSpec[]
  readonly actions?: readonly UiActionSpec[]
  onAction?(actionId: string, payload?: unknown, sessionId?: string): unknown | Promise<unknown>
}

export interface UiSurfaceLike {
  forPlugin?(pluginId: string): UiSurfaceLike
  registerStatus(def: UiStatusSpec): UiDisposable
  registerPanel(def: UiPanelRegistration): UiDisposable
  openPanel(panelId: string, params?: Record<string, unknown>): void
  updatePanel(panelId: string, patch: { title?: string; blocks?: readonly UiBlockSpec[]; actions?: readonly UiActionSpec[] }): void
  toast?(message: string, tone?: UiTone): void
}

export interface MountedUiSurface {
  readonly active: boolean
  refresh(): void
  openPanel(): void
  dispose(): void
}

export interface DispatchUiSnapshot {
  readonly enabled: boolean
  readonly mode: DispatchMode
  readonly configured: boolean
  readonly agentsDir: string
  readonly toolName: string
  readonly provider: string
  readonly model: string | null
  readonly triggers: readonly string[]
  readonly autoKeywordsCount: number
  readonly thresholds: Thresholds
  readonly timeoutMs: number
  readonly stateChars: number
  readonly logDir: string | null
  readonly skipSubagentSessions: boolean
  readonly includeDismissLine: boolean
  readonly roster: Roster
}

export const UI_PLUGIN_ID = '@aiwayds/dsh-agent-dispatch'
export const UI_STATUS_ID = 'dispatch'
export const UI_PANEL_ID = 'overview'
const MAX_SUMMARY_CHARS = 72

function truncate(text: string, max: number = MAX_SUMMARY_CHARS): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  const chars = Array.from(clean)
  if (chars.length <= max) return clean
  return `${chars.slice(0, max - 1).join('')}…`
}

/** Probe for an optional `ctx.uiSurface` service without declaring a hard inject. */
export function resolveUiSurface(ctx: unknown, pluginId: string = UI_PLUGIN_ID): UiSurfaceLike | undefined {
  if (ctx === null || typeof ctx !== 'object') return undefined
  const host = ctx as { get?(name: string): unknown; uiSurface?: unknown }
  let candidate: unknown
  try {
    candidate = host.get?.('uiSurface')
  } catch {
    candidate = undefined
  }
  if (candidate === undefined) {
    try {
      candidate = host.uiSurface
    } catch {
      candidate = undefined
    }
  }
  if (candidate === null || typeof candidate !== 'object') return undefined
  const svc = candidate as Partial<UiSurfaceLike>
  if (
    typeof svc.registerStatus !== 'function' ||
    typeof svc.registerPanel !== 'function' ||
    typeof svc.openPanel !== 'function' ||
    typeof svc.updatePanel !== 'function'
  ) {
    return undefined
  }
  if (typeof svc.forPlugin === 'function') {
    try {
      const scoped = svc.forPlugin(pluginId)
      if (scoped && typeof scoped === 'object') return scoped
    } catch {
      return svc as UiSurfaceLike
    }
  }
  return svc as UiSurfaceLike
}

/** Build the compact right-aligned status pill (`dispatch`): enabled state + roster count. */
export function buildDispatchStatusSpec(snap: DispatchUiSnapshot): UiStatusSpec {
  const count = snap.roster.agents.length
  const noun = count === 1 ? 'agent' : 'agents'
  const stateLabel = snap.enabled
    ? `on (${snap.mode})`
    : snap.mode === 'off'
      ? 'off'
      : 'off (no key)'
  const tone: UiTone = snap.enabled
    ? (count > 0 ? 'success' : 'warning')
    : 'muted'
  return {
    id: UI_STATUS_ID,
    text: `dispatch ${stateLabel} · ${count} ${noun}`,
    tone,
    priority: 5,
    align: 'right',
  }
}

/** Build declarative `UiBlock[]` for the Agent Dispatch overview panel. */
export function buildDispatchPanelBlocks(snap: DispatchUiSnapshot): UiBlockSpec[] {
  const agentCount = snap.roster.agents.length
  const brokenCount = snap.roster.broken.length
  const t = snap.thresholds

  const badges: { label: string; tone?: UiTone }[] = [
    { label: snap.enabled ? 'enabled' : 'disabled', tone: snap.enabled ? 'success' : 'muted' },
    { label: `mode: ${snap.mode}`, tone: snap.mode === 'off' ? 'muted' : 'accent' },
    { label: snap.configured ? 'key: configured' : 'key: missing', tone: snap.configured ? 'success' : 'warning' },
    { label: `${agentCount} ${agentCount === 1 ? 'agent' : 'agents'}`, tone: agentCount > 0 ? 'accent' : 'warning' },
  ]
  if (brokenCount > 0) {
    badges.push({ label: `${brokenCount} broken`, tone: 'warning' })
  }

  const blocks: UiBlockSpec[] = [{ type: 'badges', items: badges }]

  if (agentCount > 0) {
    blocks.push({
      type: 'table',
      columns: ['Agent', 'Display', 'Deep', 'Rounds', 'Thinking', 'Summary'],
      rows: snap.roster.agents.map((agent) => [
        agent.meta.name,
        agent.meta.displayName ?? '-',
        agent.meta.deep === 0 ? '0 (leaf)' : String(agent.meta.deep),
        agent.meta.maxRounds === undefined ? '-' : String(agent.meta.maxRounds),
        agent.meta.thinking ?? '-',
        truncate(criteriaDescription(agent)),
      ]),
    })
  } else {
    blocks.push({
      type: 'text',
      text: `No agents found in ${snap.agentsDir}.`,
      tone: 'muted',
    })
  }

  if (brokenCount > 0) {
    blocks.push({
      type: 'text',
      text: `Unparsable agent files excluded: ${snap.roster.broken.map((entry) => basename(entry.path)).join(', ')}`,
      tone: 'warning',
    })
  }

  blocks.push({
    type: 'kv',
    rows: [
      { key: 'Mode / Enabled', value: `${snap.mode} / ${snap.enabled ? 'yes' : 'no'}`, tone: snap.enabled ? 'success' : 'muted' },
      { key: 'Jev key', value: snap.configured ? 'configured' : 'missing', tone: snap.configured ? 'success' : 'warning' },
      { key: 'Model', value: snap.model ?? 'core default', tone: 'code' },
      { key: 'Triggers', value: snap.triggers.join(', ') || '(none)', tone: 'code' },
      { key: 'Auto keywords', value: `${snap.autoKeywordsCount} entries` },
      { key: 'Tool / Provider', value: `${snap.toolName} / ${snap.provider}`, tone: 'code' },
      { key: 'Dispatch band', value: `skip <= ${t.dispatchSkip}, recommend >= ${t.dispatchRecommend}` },
      { key: 'Agent gate', value: `confidence >= ${t.agentConfidence}, margin >= ${t.agentMargin}` },
      { key: 'Risky / Long-running', value: `risky >= ${t.risky}, long >= ${t.longRunning}` },
      { key: 'Timeout / State cap', value: `${snap.timeoutMs} ms / ${snap.stateChars} chars` },
      { key: 'Verdict log', value: snap.logDir ?? 'disabled' },
      { key: 'Skip subagents', value: snap.skipSubagentSessions ? 'yes' : 'no' },
      { key: 'Dismiss line', value: snap.includeDismissLine ? 'yes' : 'no' },
      { key: 'Agents dir', value: snap.agentsDir, tone: 'code' },
    ],
  })

  return blocks
}

/** Plain-text fallback summary for `/dsh-agent-dispatch` when no UI surface is active. */
export function buildDispatchTextSummary(snap: DispatchUiSnapshot): string {
  const status = snap.enabled ? `enabled (${snap.mode})` : `disabled (${snap.mode}${snap.configured ? '' : ', no key'})`
  const t = snap.thresholds
  const lines = [
    `Agent Dispatch — ${status}`,
    `- roster: ${snap.roster.agents.length} agents (${snap.roster.broken.length} broken) in ${snap.agentsDir}`,
    `- triggers: ${snap.triggers.join(', ')} · auto keywords: ${snap.autoKeywordsCount}`,
    `- tool/provider: ${snap.toolName} / ${snap.provider} · model: ${snap.model ?? 'core default'}`,
    `- thresholds: dispatch [${t.dispatchSkip}, ${t.dispatchRecommend}], agent >= ${t.agentConfidence} (margin >= ${t.agentMargin}), risky >= ${t.risky}, long >= ${t.longRunning}`,
    `- logDir: ${snap.logDir ?? 'disabled'}`,
  ]
  if (snap.roster.agents.length > 0) {
    lines.push('Agents:')
    for (const agent of snap.roster.agents) {
      const label = agent.meta.displayName ? `${agent.meta.name} (${agent.meta.displayName})` : agent.meta.name
      lines.push(`- ${label} [deep=${agent.meta.deep}]: ${truncate(criteriaDescription(agent))}`)
    }
  }
  return lines.join('\n')
}

const NOOP_SURFACE: MountedUiSurface = Object.freeze({
  active: false,
  refresh() {},
  openPanel() {},
  dispose() {},
})

/**
 * Mount the status pill and overview panel when `ctx.uiSurface` exists.
 * Always fails open: any host UI error is swallowed so dispatch never breaks.
 */
export function mountUiSurface(options: {
  ctx: unknown
  getSnapshot: () => Promise<DispatchUiSnapshot> | DispatchUiSnapshot
  initialSnapshot?: DispatchUiSnapshot
}): MountedUiSurface {
  const surface = resolveUiSurface(options.ctx)
  if (!surface) return NOOP_SURFACE

  let statusHandle: UiDisposable | undefined
  let panelHandle: UiDisposable | undefined
  let disposed = false
  let lastSnapshot: DispatchUiSnapshot | undefined = options.initialSnapshot

  const applySnapshot = (snap: DispatchUiSnapshot, open: boolean): void => {
    if (disposed) return
    lastSnapshot = snap
    try {
      statusHandle?.dispose()
      statusHandle = surface.registerStatus(buildDispatchStatusSpec(snap))
    } catch {
      // Ignore host status errors.
    }
    try {
      surface.updatePanel(UI_PANEL_ID, {
        title: 'Agent Dispatch',
        blocks: buildDispatchPanelBlocks(snap),
      })
      if (open) surface.openPanel(UI_PANEL_ID)
    } catch {
      // Ignore host panel errors.
    }
  }

  const refreshAsync = (open: boolean): Promise<void> =>
    Promise.resolve()
      .then(() => options.getSnapshot())
      .then((snap) => {
        applySnapshot(snap, open)
      })
      .catch(() => {
        if (!disposed && open) {
          try {
            surface.openPanel(UI_PANEL_ID)
          } catch {
            // Ignore host open errors.
          }
        }
      })

  try {
    if (lastSnapshot !== undefined) {
      statusHandle = surface.registerStatus(buildDispatchStatusSpec(lastSnapshot))
    }
    panelHandle = surface.registerPanel({
      id: UI_PANEL_ID,
      title: 'Agent Dispatch',
      size: 'large',
      blocks: lastSnapshot !== undefined ? buildDispatchPanelBlocks(lastSnapshot) : [],
      actions: [{ id: 'refresh', label: 'Refresh', tone: 'primary' }],
      async onAction(actionId) {
        if (actionId === 'refresh') {
          await refreshAsync(false)
          return { refreshed: true }
        }
        return { ignored: actionId }
      },
    })
  } catch {
    try { statusHandle?.dispose() } catch {}
    try { panelHandle?.dispose() } catch {}
    return NOOP_SURFACE
  }

  void refreshAsync(false)

  return {
    active: true,
    refresh() {
      if (disposed) return
      void refreshAsync(false)
    },
    openPanel() {
      if (disposed) return
      void refreshAsync(true)
    },
    dispose() {
      if (disposed) return
      disposed = true
      try { panelHandle?.dispose() } catch {}
      try { statusHandle?.dispose() } catch {}
    },
  }
}
