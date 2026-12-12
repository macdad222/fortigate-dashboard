'use client'

import { useState, useMemo } from 'react'
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts'
import { TrendingUp, Users, Activity } from 'lucide-react'
import { format } from 'date-fns'
import { TimeRangeSelector } from './TimeRangeSelector'
import { INTERFACE_ALIASES } from '@/lib/fortigate/aliases'
import type { BandwidthRecord, SDWanRecord, ClientCountRecord, TimeRange } from '@/lib/types'

// SD-WAN interface names to filter for bandwidth
const SDWAN_INTERFACES = Object.values(INTERFACE_ALIASES)

// Colors for each interface
const INTERFACE_COLORS: Record<string, string> = {
  FiberInternet: '#00d4ff',      // Cyan
  SpectrumInternet: '#00ff88',   // Green  
  Starlink: '#9966ff',           // Purple
}

interface TrendChartsProps {
  timeRange: TimeRange
  chart: string
  onChartChange: (chart: string) => void
  bandwidthData: BandwidthRecord[]
  sdwanData: SDWanRecord[]
  clientData: ClientCountRecord[]
  onTimeRangeChange?: (range: TimeRange) => void
}

function formatRate(bytesPerSec: number): string {
  if (bytesPerSec === 0) return '0 bps'
  const bitsPerSec = bytesPerSec * 8
  const k = 1000
  const sizes = ['bps', 'Kbps', 'Mbps', 'Gbps']
  const i = Math.floor(Math.log(bitsPerSec) / Math.log(k))
  return `${parseFloat((bitsPerSec / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
}

function getTimeFormat(range: TimeRange): string {
  if (range === '1h' || range === '6h') return 'HH:mm'
  if (range === '24h') return 'HH:mm'
  return 'MMM d, HH:mm'
}

type SDWanMetric = 'latency' | 'jitter' | 'packet_loss'

export function TrendCharts({ bandwidthData, sdwanData, clientData, onTimeRangeChange, timeRange, chart, onChartChange }: TrendChartsProps) {
  const activeChart = chart === 'sdwan' || chart === 'clients' ? chart : 'bandwidth'
  const [sdwanMetric, setSdwanMetric] = useState<SDWanMetric>('latency')

  const handleTimeRangeChange = (range: TimeRange) => {
    onTimeRangeChange?.(range)
  }

  const timeFormat = getTimeFormat(timeRange)

  // Process bandwidth data - pivot by interface to show each separately
  const processedBandwidth = useMemo(() => {
    // Filter for SD-WAN interfaces only
    const filtered = bandwidthData.filter(r => SDWAN_INTERFACES.includes(r.interface))
    
    // Group by timestamp, with separate columns for each interface
    const grouped = filtered.reduce((acc, record) => {
      const ts = record.timestamp
      if (!acc[ts]) {
        acc[ts] = { timestamp: ts } as Record<string, string | number>
      }
      // Create keys like FiberInternet_rx, FiberInternet_tx
      acc[ts][`${record.interface}_rx`] = record.rx_rate
      acc[ts][`${record.interface}_tx`] = record.tx_rate
      return acc
    }, {} as Record<string, Record<string, string | number | null>>)

    return Object.values(grouped).sort((a, b) => 
      new Date(a.timestamp as string).getTime() - new Date(b.timestamp as string).getTime()
    )
  }, [bandwidthData])

  // Process SD-WAN data - pivot by interface to show each separately
  const processedSDWan = useMemo(() => {
    // Filter for SD-WAN interfaces only
    const filtered = sdwanData.filter(r => SDWAN_INTERFACES.includes(r.interface))
    
    // Group by timestamp, with separate columns for each interface
    const grouped = filtered.reduce((acc, record) => {
      const ts = record.timestamp
      if (!acc[ts]) {
        acc[ts] = { timestamp: ts } as Record<string, string | number>
      }
      // Create keys like FiberInternet_latency, FiberInternet_jitter
      acc[ts][`${record.interface}_latency`] = record.latency
      acc[ts][`${record.interface}_jitter`] = record.jitter
      acc[ts][`${record.interface}_packet_loss`] = record.packet_loss
      return acc
    }, {} as Record<string, Record<string, string | number | null>>)

    return Object.values(grouped).sort((a, b) => 
      new Date(a.timestamp as string).getTime() - new Date(b.timestamp as string).getTime()
    )
  }, [sdwanData])

  // Process client data
  const processedClients = useMemo(() => {
    return [...clientData]
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      .map(c => ({
        timestamp: c.timestamp,
        wifi: c.wifi_clients,
        switch: c.switch_clients,
      }))
  }, [clientData])

  const tabs = [
    { id: 'bandwidth' as const, label: 'Bandwidth', icon: TrendingUp },
    { id: 'sdwan' as const, label: 'SD-WAN', icon: Activity },
    { id: 'clients' as const, label: 'Clients', icon: Users },
  ]

  return (
    <div className="card-glow p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => onChartChange(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeChart === tab.id
                  ? 'bg-cyber-cyan/20 text-cyber-cyan'
                  : 'text-slate-400 hover:text-white hover:bg-navy-700'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>
        <TimeRangeSelector value={timeRange} onChange={handleTimeRangeChange} />
      </div>

      <div className="h-72">
        {activeChart === 'bandwidth' && (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={processedBandwidth} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
              <XAxis
                dataKey="timestamp"
                stroke="#64748b"
                fontSize={10}
                tickFormatter={(value) => format(new Date(value), timeFormat)}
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
                formatter={(value: number, name: string) => {
                  const [iface, direction] = name.split('_')
                  return [formatRate(value), `${iface} ${direction === 'rx' ? '↓' : '↑'}`]
                }}
              />
              <Legend 
                formatter={(value) => {
                  const [iface, direction] = value.split('_')
                  return `${iface} ${direction === 'rx' ? '↓' : '↑'}`
                }}
              />
              {SDWAN_INTERFACES.map((iface) => (
                <Line
                  key={`${iface}_rx`}
                  type="monotone"
                  dataKey={`${iface}_rx`}
                  stroke={INTERFACE_COLORS[iface]}
                  strokeWidth={2}
                  dot={false}
                  name={`${iface}_rx`}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}

        {activeChart === 'sdwan' && (
          <div className="h-full flex flex-col">
            {/* Metric selector */}
            <div className="flex justify-end mb-2">
              <select
                value={sdwanMetric}
                onChange={(e) => setSdwanMetric(e.target.value as SDWanMetric)}
                className="bg-navy-800 border border-navy-600 text-slate-300 text-sm rounded-lg px-3 py-1.5 focus:ring-cyber-cyan focus:border-cyber-cyan cursor-pointer"
              >
                <option value="latency">Latency (ms)</option>
                <option value="jitter">Jitter (ms)</option>
                <option value="packet_loss">Packet Loss (%)</option>
              </select>
            </div>
            <div className="flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={processedSDWan} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                  <XAxis
                    dataKey="timestamp"
                    stroke="#64748b"
                    fontSize={10}
                    tickFormatter={(value) => format(new Date(value), timeFormat)}
                  />
                  <YAxis
                    stroke="#64748b"
                    fontSize={10}
                    width={50}
                    tickFormatter={(value) => sdwanMetric === 'packet_loss' ? `${value}%` : `${value}ms`}
                    domain={sdwanMetric === 'packet_loss' ? [0, 'auto'] : undefined}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f1f35',
                      border: '1px solid #1e3a5f',
                      borderRadius: '8px',
                      color: '#e2e8f0'
                    }}
                    labelFormatter={(value) => format(new Date(value), 'MMM d, HH:mm:ss')}
                    formatter={(value: number, name: string) => {
                      const iface = name.split('_')[0]
                      const unit = sdwanMetric === 'packet_loss' ? '%' : 'ms'
                      return [`${value.toFixed(2)}${unit}`, iface]
                    }}
                  />
                  <Legend 
                    formatter={(value) => value.split('_')[0]}
                  />
                  {SDWAN_INTERFACES.map((iface) => (
                    <Line
                      key={`${iface}_${sdwanMetric}`}
                      type="monotone"
                      dataKey={`${iface}_${sdwanMetric}`}
                      stroke={INTERFACE_COLORS[iface]}
                      strokeWidth={2}
                      dot={false}
                      name={`${iface}_${sdwanMetric}`}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {activeChart === 'clients' && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={processedClients} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="wifiGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#00d4ff" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#00d4ff" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="switchGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#9966ff" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#9966ff" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
              <XAxis
                dataKey="timestamp"
                stroke="#64748b"
                fontSize={10}
                tickFormatter={(value) => format(new Date(value), timeFormat)}
              />
              <YAxis
                stroke="#64748b"
                fontSize={10}
                width={40}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f1f35',
                  border: '1px solid #1e3a5f',
                  borderRadius: '8px',
                  color: '#e2e8f0'
                }}
                labelFormatter={(value) => format(new Date(value), 'MMM d, HH:mm:ss')}
              />
              <Legend />
              <Area
                type="monotone"
                dataKey="wifi"
                stackId="1"
                stroke="#00d4ff"
                fill="url(#wifiGradient)"
                name="WiFi Clients"
              />
              <Area
                type="monotone"
                dataKey="switch"
                stackId="1"
                stroke="#9966ff"
                fill="url(#switchGradient)"
                name="Active switch ports"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {(activeChart === 'bandwidth' && processedBandwidth.length === 0) ||
       (activeChart === 'sdwan' && processedSDWan.length === 0) ||
       (activeChart === 'clients' && processedClients.length === 0) ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <p className="text-slate-500">No historical data available for this time range</p>
        </div>
      ) : null}
    </div>
  )
}

