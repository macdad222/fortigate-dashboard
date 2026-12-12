'use client'

import { format } from 'date-fns'
import { ShieldAlert } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ThreatReport } from '@/lib/types'
import { ActivitySummary } from '../SecurityPanel'

const SEVERITY_COLORS: Record<string, string> = {
  critical: '#ff3366',
  high: '#fb923c',
  medium: '#ffcc00',
  low: '#60a5fa',
  info: '#94a3b8',
}

const tooltipStyle = {
  backgroundColor: '#0f1f35',
  border: '1px solid #1e3a5f',
  borderRadius: '8px',
  color: '#e2e8f0',
}

export function ThreatTimeline({ report, isLoading }: { report: ThreatReport | undefined; isLoading: boolean }) {
  const total = report?.totals.reduce((sum, row) => sum + row.count, 0) ?? 0
  const byType = Object.entries(
    (report?.totals ?? []).reduce<Record<string, number>>((acc, row) => {
      acc[row.type] = (acc[row.type] || 0) + row.count
      return acc
    }, {})
  ).sort((a, b) => b[1] - a[1])

  return (
    <div className="card-glow p-6">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <ShieldAlert className="w-5 h-5 text-cyber-red" />
        <h3 className="text-lg font-semibold text-white">Threat Activity</h3>
        {total > 0 && <span className="text-sm text-slate-400">{total} recorded events</span>}
        <div className="flex flex-wrap gap-2 ml-auto">
          {byType.map(([type, count]) => (
            <span key={type} className="badge badge-info">{type.toUpperCase()} {count}</span>
          ))}
        </div>
      </div>

      {report ? (
        <ActivitySummary report={report} />
      ) : (
        <p className="text-sm text-slate-400">{isLoading ? 'Loading…' : 'Security activity unavailable.'}</p>
      )}
      {report && report.timeline.length > 0 && (
        <>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.timeline} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                <XAxis
                  dataKey="timestamp"
                  stroke="#64748b"
                  fontSize={10}
                  tickFormatter={value => format(new Date(value), 'MMM d HH:mm')}
                />
                <YAxis stroke="#64748b" fontSize={10} width={30} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} labelFormatter={value => format(new Date(value), 'MMM d, HH:mm')} />
                <Legend />
                {Object.entries(SEVERITY_COLORS).map(([severity, color]) => (
                  <Bar key={severity} dataKey={severity} stackId="severity" fill={color} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 max-h-56 overflow-y-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th>Severity</th>
                  <th>Source → Destination</th>
                  <th>Event</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {report.recent.map((event, index) => (
                  <tr key={`${event.timestamp}-${index}`}>
                    <td className="text-slate-400 whitespace-nowrap">{format(new Date(event.timestamp), 'MMM d, HH:mm:ss')}</td>
                    <td className="text-slate-300">{event.type.toUpperCase()}</td>
                    <td style={{ color: SEVERITY_COLORS[event.severity] }}>{event.severity}</td>
                    <td className="font-mono text-xs text-slate-300">{event.srcIp || '?'} → {event.dstIp || '?'}</td>
                    <td className="text-slate-300 max-w-xs truncate" title={event.url || event.message || ''}>
                      {event.message || event.url || '—'}
                    </td>
                    <td className="text-slate-400">{event.action || 'Unknown'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
