'use client'

import { useMemo } from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts'
import { ArrowDownCircle, ArrowUpCircle } from 'lucide-react'
import { format } from 'date-fns'
import type { BandwidthRecord, TimeRange, Throughput, TrendData } from '@/lib/types'
import { INTERFACE_ALIASES } from '@/lib/fortigate/aliases'
import { chartTime, combineBandwidth, formatRate, peakLabel } from '@/lib/bandwidth'
import { TimeRangeSelector } from './TimeRangeSelector'

// SD-WAN interface names to display
const SDWAN_INTERFACES = Object.values(INTERFACE_ALIASES)

interface BandwidthChartProps {
  data: BandwidthRecord[]
  chart?: TrendData['bandwidthChart']
  throughput?: Throughput | null
  title?: string
  interfaceName?: string
  historical?: boolean
  sdwanOnly?: boolean
  timeRange?: TimeRange
  onTimeRangeChange?: (range: TimeRange) => void
}

export function BandwidthChart({ data, chart, throughput, title = 'Bandwidth', interfaceName, historical, sdwanOnly = true, timeRange = '24h', onTimeRangeChange }: BandwidthChartProps) {
  const chartData = useMemo(() => {
    // Filter by interface name or SD-WAN interfaces only
    let filtered = data
    
    if (interfaceName) {
      filtered = data.filter(d => d.interface === interfaceName)
    } else if (sdwanOnly) {
      // Only show the three SD-WAN interfaces
      filtered = data.filter(d => SDWAN_INTERFACES.includes(d.interface))
    }

    return combineBandwidth(filtered)
  }, [data, interfaceName, sdwanOnly])

  const fresh = throughput && Date.now() - Date.parse(throughput.timestamp) <= 90000 ? throughput : null
  const selected = fresh?.links.find(link => link.name === interfaceName)
  const rate = !interfaceName ? fresh : fresh && selected
    ? { ...fresh, ...selected, links: [selected], missing: [] } : null

  if (chartData.length === 0 && !rate) {
    return (
      <div className="card-glow p-6">
        <h3 className="text-lg font-semibold text-white mb-4">{title}</h3>
        <p className="text-slate-400 text-sm">No bandwidth data available</p>
      </div>
    )
  }

  return (
    <div className="card-glow p-6">
      <div className="flex flex-wrap items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-white">{title}</h3>
        <div className="flex items-center gap-4">
          {!historical && <div className="flex gap-4">
            <div className="flex items-center gap-2">
              <ArrowDownCircle className="w-4 h-4 text-cyber-green" />
              <span className="text-sm text-slate-400">Down now:</span>
              <span className="font-mono text-cyber-green text-sm">
                {rate ? formatRate(rate.downloadBps / 8) : '—'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ArrowUpCircle className="w-4 h-4 text-cyber-cyan" />
              <span className="text-sm text-slate-400">Up now:</span>
              <span className="font-mono text-cyber-cyan text-sm">
                {rate ? formatRate(rate.uploadBps / 8) : '—'}
              </span>
            </div>
          </div>}
          {!historical && onTimeRangeChange && (
            <TimeRangeSelector value={timeRange} onChange={onTimeRangeChange} />
          )}
        </div>
      </div>

      <p className="text-xs text-slate-400">{historical ? 'Selected interval · observed download and upload averages' : rate
        ? `Observed traffic · ${rate.links.map(l => `${l.name} ${Math.round(l.seconds)}s`).join(', ')} · ${new Date(rate.timestamp).toLocaleTimeString()}${rate.missing.length ? ` · Missing ${rate.missing.join(', ')}` : ''}`
        : 'Current throughput unavailable. Chart shows historical averages.'}</p>
      {chart && (chart.totals.download || chart.totals.upload) && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
          <span className="text-slate-400">Peaks · {chart.bucketSeconds / 60} min averages</span>
          {chart.totals.download && <span className="text-cyber-green">↓ {peakLabel(chart.totals.download.peak)}</span>}
          {chart.totals.upload && <span className="text-cyber-cyan">↑ {peakLabel(chart.totals.upload.peak)}</span>}
        </div>
      )}
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="rxGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00ff88" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#00ff88" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="txGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00d4ff" stopOpacity={0.6} />
                <stop offset="95%" stopColor="#00d4ff" stopOpacity={0.1} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
            <XAxis
              dataKey="timestamp"
              stroke="#64748b"
              fontSize={10}
              tickFormatter={(value) => format(new Date(value), timeRange.endsWith('d') ? 'MMM d HH:mm' : 'HH:mm')}
            />
            <YAxis
              stroke="#64748b"
              fontSize={10}
              tickFormatter={(value) => formatRate(value)}
              width={70}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0f1f35',
                border: '1px solid #1e3a5f',
                borderRadius: '8px',
                color: '#e2e8f0'
              }}
              labelFormatter={chartTime}
              formatter={(value: number, name: string) => [
                formatRate(value),
                name === 'rx_rate' ? 'Download' : 'Upload'
              ]}
            />
            <Legend
              formatter={(value) => value === 'rx_rate' ? 'Download' : 'Upload'}
              wrapperStyle={{ color: '#e2e8f0' }}
            />
            {/* Upload first so it renders behind download */}
            <Area
              type="monotone"
              dataKey="tx_rate"
              dot={chartData.length === 1}
              stroke="#00d4ff"
              strokeWidth={2}
              fill="url(#txGradient)"
              animationDuration={500}
            />
            {/* Download on top */}
            <Area
              type="monotone"
              dataKey="rx_rate"
              dot={chartData.length === 1}
              stroke="#00ff88"
              strokeWidth={2}
              fill="url(#rxGradient)"
              animationDuration={500}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

