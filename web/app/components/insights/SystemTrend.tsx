'use client'

import { format } from 'date-fns'
import { Cpu } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatNumber } from '@/lib/format'
import type { SystemReport } from '@/lib/types'

const tooltipStyle = {
  backgroundColor: '#0f1f35',
  border: '1px solid #1e3a5f',
  borderRadius: '8px',
  color: '#e2e8f0',
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-3 rounded-lg border border-slate-700/50">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="font-mono text-sm text-white">{value}</p>
    </div>
  )
}

export function SystemTrend({ report, isLoading }: { report: SystemReport | undefined; isLoading: boolean }) {
  const summary = report?.summary

  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-4">
        <Cpu className="w-5 h-5 text-cyber-green" />
        <h3 className="text-lg font-semibold text-white">Firewall Resources</h3>
      </div>

      {!report || report.timeline.length === 0 ? (
        <p className="text-sm text-slate-500">{isLoading ? 'Loading…' : 'No system history for this range yet'}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat label="CPU avg / peak" value={`${formatNumber(summary?.avgCpu, 0)}% / ${formatNumber(summary?.maxCpu, 0)}%`} />
            <Stat label="Memory avg / peak" value={`${formatNumber(summary?.avgMemory, 0)}% / ${formatNumber(summary?.maxMemory, 0)}%`} />
            <Stat label="Sessions avg / peak" value={`${formatNumber(summary?.avgSessions, 0)} / ${formatNumber(summary?.maxSessions, 0)}`} />
            <Stat
              label="Hottest sensor peak"
              value={report.temperatures[0] ? `${report.temperatures[0].sensor} ${formatNumber(report.temperatures[0].max, 0)}°C` : '—'}
            />
          </div>

          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={report.timeline} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                <XAxis
                  dataKey="timestamp"
                  stroke="#64748b"
                  fontSize={10}
                  tickFormatter={value => format(new Date(value), 'MMM d HH:mm')}
                />
                <YAxis yAxisId="pct" stroke="#64748b" fontSize={10} width={40} domain={[0, 100]} unit="%" />
                <YAxis yAxisId="sessions" orientation="right" stroke="#64748b" fontSize={10} width={50} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={value => format(new Date(value), 'MMM d, HH:mm')}
                  formatter={(value: number, name: string) => [
                    name === 'sessions' ? formatNumber(value, 0) : `${formatNumber(value, 1)}%`,
                    name,
                  ]}
                />
                <Legend />
                <Line yAxisId="pct" type="monotone" dataKey="cpu" stroke="#00ff88" strokeWidth={2} dot={false} />
                <Line yAxisId="pct" type="monotone" dataKey="memory" stroke="#00d4ff" strokeWidth={2} dot={false} />
                <Line yAxisId="sessions" type="monotone" dataKey="sessions" stroke="#9966ff" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  )
}
