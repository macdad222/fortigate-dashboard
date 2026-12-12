'use client'

import clsx from 'clsx'
import { Activity } from 'lucide-react'
import { formatBytes, formatDuration, formatNumber } from '@/lib/format'
import type { WanSlaRow } from '@/lib/types'
import { SDWAN_SLA } from '@/lib/metrics/sql'

function tone(value: number | null, warn: number, critical: number, higherIsBetter = false): string {
  if (value === null) return 'text-slate-500'
  const bad = higherIsBetter ? value < critical : value > critical
  const warning = higherIsBetter ? value < warn : value > warn
  if (bad) return 'text-cyber-red'
  if (warning) return 'text-cyber-yellow'
  return 'text-cyber-green'
}

export function WanSlaTable({ rows, isLoading }: { rows: WanSlaRow[]; isLoading: boolean }) {
  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-4">
        <Activity className="w-5 h-5 text-cyber-cyan" />
        <h3 className="text-lg font-semibold text-white">WAN Reliability</h3>
        <span className="text-xs text-slate-500">SLA: latency ≤ {SDWAN_SLA.latencyMs}ms, loss ≤ {SDWAN_SLA.packetLossPct}%, jitter ≤ {SDWAN_SLA.jitterMs}ms</span>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{isLoading ? 'Loading…' : 'No SD-WAN history for this range yet'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Interface</th>
                <th>Observed uptime</th>
                <th>Coverage</th>
                <th>Unknown</th>
                <th>Down</th>
                <th>Degraded</th>
                <th>p50 latency</th>
                <th>p95 latency</th>
                <th>Jitter</th>
                <th>Avg loss</th>
                <th>Out of SLA</th>
                <th>Download</th>
                <th>Upload</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={`${row.interface}:${row.healthCheck}`}>
                  <td className="font-medium text-white">{row.interface}<small className="block text-slate-400">{row.healthCheck || 'Legacy check'}</small></td>
                  <td className={clsx('font-mono', tone(row.uptimePct, 99.9, 99, true))}>
                    {row.uptimePct === null ? '—' : `${formatNumber(row.uptimePct, 2)}%`}
                  </td>
                  <td>{formatNumber(row.coveragePct, 1)}%</td>
                  <td>{formatDuration(row.unknownMinutes)}</td>
                  <td>{formatDuration(row.downMinutes)}</td>
                  <td>{formatDuration(row.degradedMinutes)}</td>
                  <td className="font-mono text-slate-300">{formatNumber(row.p50LatencyMs)} ms</td>
                  <td className={clsx('font-mono', tone(row.p95LatencyMs, 50, SDWAN_SLA.latencyMs))}>
                    {formatNumber(row.p95LatencyMs)} ms
                  </td>
                  <td className={clsx('font-mono', tone(row.avgJitterMs, 20, SDWAN_SLA.jitterMs))}>
                    {formatNumber(row.avgJitterMs)} ms
                  </td>
                  <td className={clsx('font-mono', tone(row.avgPacketLossPct, 1, SDWAN_SLA.packetLossPct))}>
                    {formatNumber(row.avgPacketLossPct, 2)}%
                  </td>
                  <td className={clsx('font-mono', tone(row.outOfSlaPct, 1, 5))}>
                    {row.outOfSlaPct == null ? '—' : `${formatNumber(row.outOfSlaPct, 1)}% (${formatDuration(row.outOfSlaMinutes)})`}
                  </td>
                  <td className="font-mono text-cyber-green">{row.downloadBytes == null ? '—' : formatBytes(row.downloadBytes)}</td>
                  <td className="font-mono text-cyber-cyan">{row.uploadBytes == null ? '—' : formatBytes(row.uploadBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
