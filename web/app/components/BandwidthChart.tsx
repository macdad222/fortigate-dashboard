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
import type { BandwidthRecord, TimeRange, Throughput } from '@/lib/types'
import { INTERFACE_ALIASES } from '@/lib/fortigate/aliases'
import { TimeRangeSelector } from './TimeRangeSelector'

// SD-WAN interface names to display
const SDWAN_INTERFACES = Object.values(INTERFACE_ALIASES)

interface BandwidthChartProps {
  data: BandwidthRecord[]
  throughput?: Throughput | null
  title?: string
  interfaceName?: string
  sdwanOnly?: boolean
  timeRange?: TimeRange
  onTimeRangeChange?: (range: TimeRange) => void
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
}

function formatRate(bytesPerSec: number): string {
  if (bytesPerSec === 0) return '0 bps'
  const bitsPerSec = bytesPerSec * 8
  const k = 1000
  const sizes = ['bps', 'Kbps', 'Mbps', 'Gbps']
  const i = Math.floor(Math.log(bitsPerSec) / Math.log(k))
  return `${parseFloat((bitsPerSec / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
}

export function BandwidthChart({ data, throughput, title = 'Bandwidth', interfaceName, sdwanOnly = true, timeRange = '24h', onTimeRangeChange }: BandwidthChartProps) {
  const chartData = useMemo(() => {
    // Filter by interface name or SD-WAN interfaces only
    let filtered = data
    
    if (interfaceName) {
      filtered = data.filter(d => d.interface === interfaceName)
    } else if (sdwanOnly) {
      // Only show the three SD-WAN interfaces
      filtered = data.filter(d => SDWAN_INTERFACES.includes(d.interface))
    }

    // Group by timestamp and sum rates across interfaces
    const grouped = filtered.reduce((acc, record) => {
      const timestamp = record.timestamp
      if (!acc[timestamp]) {
        acc[timestamp] = { timestamp, rx_rate: 0, tx_rate: 0 }
      }
      const bucket = acc[timestamp]
      for (const key of ['rx_rate', 'tx_rate'] as const) {
        bucket[key] = bucket[key] == null || record[key] == null ? null : bucket[key] + record[key]
      }
      return acc
    }, {} as Record<string, Pick<BandwidthRecord, 'timestamp' | 'rx_rate' | 'tx_rate'>>)

    return Object.values(grouped).sort((a, b) => 
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    )
  }, [data, interfaceName, sdwanOnly])

  const rate = throughput && Date.now() - Date.parse(throughput.timestamp) <= 90000 ? throughput : null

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
          <div className="flex gap-4">
            <div className="flex items-center gap-2">
              <ArrowDownCircle className="w-4 h-4 text-cyber-green" />
              <span className="text-sm text-slate-400">Download:</span>
              <span className="font-mono text-cyber-green text-sm">
                {rate ? formatRate(rate.downloadBps / 8) : '—'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ArrowUpCircle className="w-4 h-4 text-cyber-cyan" />
              <span className="text-sm text-slate-400">Upload:</span>
              <span className="font-mono text-cyber-cyan text-sm">
                {rate ? formatRate(rate.uploadBps / 8) : '—'}
              </span>
            </div>
          </div>
          {onTimeRangeChange && (
            <TimeRangeSelector value={timeRange} onChange={onTimeRangeChange} />
          )}
        </div>
      </div>

      <p className="text-xs text-slate-400">{rate
        ? `Observed traffic · ${rate.links.map(l => `${l.name} ${Math.round(l.seconds)}s`).join(', ')} · ${new Date(rate.timestamp).toLocaleTimeString()}${rate.missing.length ? ` · Missing ${rate.missing.join(', ')}` : ''}`
        : 'Current throughput unavailable. Chart shows historical averages.'}</p>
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
              tickFormatter={(value) => format(new Date(value), 'HH:mm')}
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
              labelFormatter={(value) => format(new Date(value), 'MMM d, HH:mm:ss')}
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
              stroke="#00d4ff"
              strokeWidth={2}
              fill="url(#txGradient)"
              animationDuration={500}
            />
            {/* Download on top */}
            <Area
              type="monotone"
              dataKey="rx_rate"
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

