'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, BarChart3, Download, LayoutGrid, Monitor } from 'lucide-react'
import { TimeRangeSelector } from '../components/TimeRangeSelector'
import { WanSlaTable } from '../components/insights/WanSlaTable'
import { HistoricalTopList } from '../components/insights/HistoricalTopList'
import { NewDevicesPanel } from '../components/insights/NewDevicesPanel'
import { ThreatTimeline } from '../components/insights/ThreatTimeline'
import { SystemTrend } from '../components/insights/SystemTrend'
import type { AnalyticsReportName, AnalyticsResponse } from '@/lib/types'
import type { WanInterval } from '@/lib/incidents'
import { formatDuration, formatNumber } from '@/lib/format'
import type { callQuality } from '@/lib/metrics/monitor'
import { INTERFACE_ALIASES } from '@/lib/fortigate/aliases'
import { useMonitorView } from '../useMonitorView'

const EXPORT_TABLES = [
  { value: 'sdwan_metrics', label: 'SD-WAN health' },
  { value: 'interface_metrics', label: 'Interface counters' },
  { value: 'system_metrics', label: 'System resources' },
  { value: 'client_counts', label: 'Client counts' },
  { value: 'client_snapshots', label: 'Client snapshots' },
  { value: 'devices', label: 'Device inventory' },
  { value: 'device_traffic', label: 'Device traffic' },
  { value: 'app_traffic', label: 'Application traffic' },
  { value: 'security_events', label: 'Security events' },
  { value: 'vpn_status', label: 'VPN status' },
  { value: 'hardware_metrics', label: 'Hardware sensors' },
]

async function fetchReport<R extends AnalyticsReportName>(report: R, bounds: string): Promise<AnalyticsResponse<R>> {
  const response = await fetch(`/api/analytics?report=${report}&${bounds}`)
  if (!response.ok) throw new Error(`Failed to load ${report}`)
  return response.json()
}

function useReport<R extends AnalyticsReportName>(report: R, bounds: string) {
  return useQuery({
    queryKey: ['analytics', report, bounds],
    queryFn: () => fetchReport(report, bounds),
    refetchInterval: 60000,
  })
}

export default function InsightsPage() {
  const { view, change, setRange } = useMonitorView()
  const { range, start, end, wan } = view
  const bounds = new URLSearchParams(start && end ? { start, end } : { range }).toString()
  const [exportTable, setExportTable] = useState(EXPORT_TABLES[0].value)

  const wanSla = useReport('wan-sla', bounds)
  const topDevices = useReport('top-devices', bounds)
  const topApps = useReport('top-apps', bounds)
  const newDevices = useReport('new-devices', bounds)
  const threats = useReport('threats', bounds)
  const system = useReport('system', bounds)
  const timeline = useQuery({
    queryKey: ['timeline', bounds, wan],
    refetchInterval: start ? false : 60000,
    queryFn: async (): Promise<{ intervals: WanInterval[] }> => {
      const params = new URLSearchParams(bounds)
      if (wan) params.set('wan', wan)
      const response = await fetch(`/api/monitor?mode=timeline&${params}`)
      if (!response.ok) throw new Error('Timeline unavailable')
      return response.json()
    },
  })

  const quality = useQuery({
    enabled: view.chart === 'quality',
    queryKey: ['analytics', 'quality', bounds, wan],
    queryFn: async (): Promise<Awaited<ReturnType<typeof callQuality>>> => {
      const params = new URLSearchParams(bounds)
      if (wan) params.set('wan', wan)
      const response = await fetch(`/api/monitor?mode=quality&${params}`)
      if (!response.ok) throw new Error('Comparison unavailable')
      return response.json()
    },
  })
  const hasError = [wanSla, topDevices, topApps, newDevices, threats, system, timeline, quality].some(query => query.error)

  return (
    <div className="min-h-screen p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="p-2 bg-navy-700 hover:bg-navy-600 border border-navy-600 rounded-lg text-slate-400 hover:text-white transition-colors"
            title="Back to dashboard"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="p-3 bg-cyber-cyan/10 rounded-xl">
            <BarChart3 className="w-8 h-8 text-cyber-cyan" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Insights</h1>
            <p className="text-sm text-slate-400">Historical WAN reliability, traffic, devices and threats</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {start && end ? (
            <button onClick={() => setRange('24h')} className="text-sm text-cyber-cyan">
              {new Date(start).toLocaleString()} – {new Date(end).toLocaleString()} · Clear interval
            </button>
          ) : <TimeRangeSelector value={range} onChange={setRange} />}
          {!start && <div className="flex items-center gap-2">
            <select
              value={exportTable}
              onChange={event => setExportTable(event.target.value)}
              className="bg-navy-800 border border-navy-600 text-slate-300 text-sm rounded-lg px-3 py-1.5 cursor-pointer"
            >
              {EXPORT_TABLES.map(table => (
                <option key={table.value} value={table.value}>{table.label}</option>
              ))}
            </select>
            <a
              href={`/api/export?table=${exportTable}&range=${range}`}
              className="flex items-center gap-2 px-3 py-1.5 bg-navy-700 hover:bg-navy-600 border border-navy-600 rounded-lg text-sm text-white transition-colors"
            >
              <Download className="w-4 h-4" />
              CSV
            </a>
          </div>}
        </div>
      </header>

      {hasError && (
        <div className="mb-6 p-4 bg-cyber-red/10 border border-cyber-red/30 rounded-lg text-sm text-cyber-red">
          Some reports failed to load. Check that the collector is running.
        </div>
      )}

      {view.chart === 'quality' && <section className="mb-6 card-glow p-5 text-sm" id="quality">
        <h2 className="text-lg text-white">Probe quality and concurrent traffic</h2>
        <p className="my-2 text-slate-400">{quality.data?.coverage} Utilization is the busier direction relative to port speed, not ISP capacity or proof of a call issue.</p>
        {quality.data?.samples.map(row => (
          <p className="py-1 text-slate-300" key={`${row.interface}:${row.probe}:${row.ts}`}>
            {new Date(row.ts).toLocaleString()} · {row.interface} ({row.probe}) · {row.downSamples > 0 && 'Down samples · '}
            Loss {formatNumber(row.lossPct)}% · Jitter {formatNumber(row.jitterMs)} ms ·
            ↓ {formatNumber(row.downloadMbps)} / ↑ {formatNumber(row.uploadMbps)} Mbps · Port {formatNumber(row.portUtilizationPct)}%
          </p>
        ))}
      </section>}
      <section className="mb-6" id="wan-sla">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg text-white">Probe timeline</h2>
          <select aria-label="WAN filter" value={wan || ''} onChange={event => change({ wan: event.target.value })}
            className="rounded bg-navy-800 text-slate-200 p-2">
            <option value="">All WANs</option>
            {Object.values(INTERFACE_ALIASES).map(name => <option key={name}>{name}</option>)}
          </select>
        </div>
        <div className="card-glow p-4 mb-4 max-h-64 overflow-y-auto text-sm">
          <p className="text-xs text-slate-400 mb-3">A probe failure does not establish a household outage. Select an interval to inspect it.</p>
          {timeline.isLoading ? 'Loading…' : !timeline.data?.intervals.length ? 'No incident intervals available.' :
            timeline.data.intervals.slice().reverse().map(row => (
              <Link key={`${row.interface}:${row.healthCheck}:${row.start}`}
                href={`/insights?${new URLSearchParams({ start: row.start, end: row.end, wan: row.interface })}#wan-sla`}
                className="flex gap-3 justify-between flex-wrap py-2 border-b border-navy-600 hover:text-white">
                <span className="text-slate-400">{new Date(row.start).toLocaleString()} – {new Date(row.end).toLocaleString()}</span>
                <span>{row.interface} · {row.healthCheck || 'legacy'}</span>
                <span className={row.state === 'unknown' ? 'text-slate-400' : row.state === 'down' ? 'text-red-400' : 'text-amber-300'}>
                  {row.state} · {formatDuration(row.minutes)}
                </span>
              </Link>
            ))}
        </div>
        <WanSlaTable rows={wanSla.data?.data.filter(row => !wan || row.interface === wan) ?? []} isLoading={wanSla.isLoading} />
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <div id="top-devices"><HistoricalTopList
          title="Top Devices"
          icon={<Monitor className="w-5 h-5 text-cyber-purple" />}
          isLoading={topDevices.isLoading}
          items={(topDevices.data?.data ?? []).map(device => ({
            key: device.mac || device.ip,
            label: device.hostname || device.ip,
            sublabel: device.hostname ? device.ip : device.mac,
            avgSentBytes: device.avgSentBytes,
            avgRcvdBytes: device.avgRcvdBytes,
            presencePct: device.presencePct,
            avgSessions: device.avgSessions,
          }))}
        /></div>
        <div id="top-apps"><HistoricalTopList
          title="Top Applications"
          icon={<LayoutGrid className="w-5 h-5 text-cyber-purple" />}
          isLoading={topApps.isLoading}
          items={(topApps.data?.data ?? []).map(app => ({
            key: String(app.id),
            label: app.name,
            sublabel: app.category,
            avgSentBytes: app.avgSentBytes,
            avgRcvdBytes: app.avgRcvdBytes,
            presencePct: app.presencePct,
            avgSessions: app.avgSessions,
          }))}
        /></div>
      </div>

      <section id="new-devices" className="mb-6">
        <NewDevicesPanel devices={newDevices.data?.data ?? []} isLoading={newDevices.isLoading} />
      </section>

      <section id="threats" className="mb-6">
        <ThreatTimeline report={threats.data?.data} isLoading={threats.isLoading} />
      </section>

      <section id="system" className="mb-6">
        <SystemTrend report={system.data?.data} isLoading={system.isLoading} />
      </section>
    </div>
  )
}
