import type { BandwidthRecord } from './types'
import { format } from 'date-fns'

export interface BandwidthWindow { start: string; end: string }
export interface BandwidthFocus extends BandwidthWindow { wan?: string }
export type BandwidthTarget = 'download_peak' | 'upload_peak' | 'spike' | 'previous'

export function bandwidthLink({ start, end, wan }: BandwidthFocus) {
  const params = new URLSearchParams({ chart: 'bandwidth', start, end })
  if (wan) params.set('wan', wan)
  return `/?${params}#bandwidth`
}

// Recharts receives bytes/second. Keep its labels and spoken readings identical,
// including small rates that would otherwise be rounded down to "0.0 Mbps".
export function formatRate(bytesPerSec: number) {
  const bits = bytesPerSec * 8
  if (!Number.isFinite(bits) || bits < 0) return '—'
  const units = ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps']
  let i = 0
  while (i < units.length - 1 && bits >= 1000 ** (i + 1)) i++
  return `${Number((bits / 1000 ** i).toFixed(2))} ${units[i]}`
}

export function chartTime(timestamp: string) {
  return format(new Date(timestamp), 'MMM d, HH:mm:ss')
}

export function peakLabel(peak: { label: string; timestamp: string }) {
  return `${peak.label} at ${chartTime(peak.timestamp)}`
}

// Dashboard and voice aggregate the same simultaneous WAN buckets. A missing
// direction contributes no measurement, not a zero or a separate link's peak.
export function combineBandwidth(rows: BandwidthRecord[]) {
  const grouped = new Map<string, BandwidthRecord>()
  for (const row of rows) {
    const point = grouped.get(row.timestamp)
    if (!point) {
      grouped.set(row.timestamp, { ...row, interface: 'All WANs' })
      continue
    }
    for (const key of ['rx_rate', 'tx_rate', 'rx_bytes', 'tx_bytes'] as const) {
      if (row[key] != null) point[key] = (point[key] ?? 0) + row[key]
    }
  }
  return Array.from(grouped.values()).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
}
