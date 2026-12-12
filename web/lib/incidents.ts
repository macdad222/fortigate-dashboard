import type { SDWanHealth } from './types'
import { SDWAN_SLA } from './metrics/sql'

export interface WanInterval {
  interface: string
  healthCheck: string
  start: string
  end: string
  state: 'degraded' | 'down' | 'unknown'
  minutes: number
}

export interface WanNotice {
  id: string
  timestamp: string
  interface: string
  healthCheck: string
  kind: 'opened' | 'recovered'
  message: string
}

export interface WanLossAnomaly {
  interface: string
  healthCheck: string
  currentLossPct: number
  baselineLossPct: number
  baselinePeriods: number
}

// Two nominal 30-second polling periods. An explicit miss ends coverage sooner.
export const WAN_MAX_GAP_SECONDS = 60

export type WanState = 'healthy' | WanInterval['state']

export function classifyWanHealth(row: SDWanHealth): WanState {
  const status = row.status?.toLowerCase()
  if (status === 'down') return 'down'
  const valid = [row.latency, row.jitter, row.packet_loss].every(value => Number.isFinite(value) && value >= 0)
  if (status !== 'up' || !valid || row.packet_loss > 100) return 'unknown'

  const degraded = row.latency > SDWAN_SLA.latencyMs ||
    row.jitter > SDWAN_SLA.jitterMs || row.packet_loss > SDWAN_SLA.packetLossPct
  return degraded ? 'degraded' : 'healthy'
}

export interface WanProgress {
  open: boolean
  streak: number
}

// Only count evidence for the next transition. Unknown breaks either streak
// without changing whether an incident is already open.
export function advanceWanIncident(
  previous: WanProgress,
  state: WanState,
  consecutive: boolean
): WanProgress {
  const { open } = previous
  const qualifies = open ? state === 'healthy' : state === 'down' || state === 'degraded'
  const streak = qualifies ? (consecutive ? previous.streak : 0) + 1 : 0
  return streak >= (open ? 2 : 3) ? { open: !open, streak: 0 } : { open, streak }
}
