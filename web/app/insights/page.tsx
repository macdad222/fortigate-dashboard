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
import type { AnalyticsReportName, AnalyticsResponse, TimeRange } from '@/lib/types'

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

async function fetchReport<R extends AnalyticsReportName>(report: R, range: TimeRange): Promise<AnalyticsResponse<R>> {
  const response = await fetch(`/api/analytics?report=${report}&range=${range}`)
  if (!response.ok) throw new Error(`Failed to load ${report}`)
  return response.json()
}

function useReport<R extends AnalyticsReportName>(report: R, range: TimeRange) {
  return useQuery({
    queryKey: ['analytics', report, range],
    queryFn: () => fetchReport(report, range),
    refetchInterval: 60000,
  })
}

export default function InsightsPage() {
  const [range, setRange] = useState<TimeRange>('24h')
  const [exportTable, setExportTable] = useState(EXPORT_TABLES[0].value)

  const wanSla = useReport('wan-sla', range)
  const topDevices = useReport('top-devices', range)
  const topApps = useReport('top-apps', range)
  const newDevices = useReport('new-devices', range)
  const threats = useReport('threats', range)
  const system = useReport('system', range)

  const hasError = [wanSla, topDevices, topApps, newDevices, threats, system].some(query => query.error)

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
          <TimeRangeSelector value={range} onChange={setRange} />
          <div className="flex items-center gap-2">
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
          </div>
        </div>
      </header>

      {hasError && (
        <div className="mb-6 p-4 bg-cyber-red/10 border border-cyber-red/30 rounded-lg text-sm text-cyber-red">
          Some reports failed to load. Check that the collector is running.
        </div>
      )}

      <section className="mb-6">
        <WanSlaTable rows={wanSla.data?.data ?? []} isLoading={wanSla.isLoading} />
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <HistoricalTopList
          title="Top Devices"
          icon={<Monitor className="w-5 h-5 text-cyber-purple" />}
          isLoading={topDevices.isLoading}
          items={(topDevices.data?.data ?? []).map(device => ({
            key: device.ip,
            label: device.hostname || device.ip,
            sublabel: device.hostname ? device.ip : device.mac,
            avgSentBytes: device.avgSentBytes,
            avgRcvdBytes: device.avgRcvdBytes,
            presencePct: device.presencePct,
            avgSessions: device.avgSessions,
          }))}
        />
        <HistoricalTopList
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
        />
      </div>

      <section className="mb-6">
        <NewDevicesPanel devices={newDevices.data?.data ?? []} isLoading={newDevices.isLoading} />
      </section>

      <section className="mb-6">
        <ThreatTimeline report={threats.data?.data} isLoading={threats.isLoading} />
      </section>

      <section className="mb-6">
        <SystemTrend report={system.data?.data} isLoading={system.isLoading} />
      </section>
    </div>
  )
}
