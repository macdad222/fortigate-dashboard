'use client'

import { useQuery } from '@tanstack/react-query'
import { RefreshCw, AlertCircle, Shield, Settings, BarChart3 } from 'lucide-react'
import Link from 'next/link'
import {
  SystemOverview,
  SDWanPanel,
  BandwidthChart,
  InterfaceCard,
  WifiClientsTable,
  SwitchClientsTable,
  TrendCharts,
  TopDevicesPanel,
  SecurityPanel,
  TopApplicationsPanel,
} from './components'
import { INTERFACE_ALIASES } from '@/lib/fortigate/aliases'
import { useMonitorView, liveData, demo as USE_DEMO_DATA } from './useMonitorView'
// ============================================
// MODULAR FEATURES - Comment out any import to disable that feature
// ============================================
import {
  DHCPLeases,
  SecurityLogs,
  VPNStatus,
  SessionsSummary,
  HardwareSensors,
} from './components/features'
import type { DashboardData, TrendData } from '@/lib/types'
import {
  demoSystemStatus,
  demoInterfaces,
  demoSDWanHealth,
  demoWifiClients,
  demoSwitchClients,
  generateDemoBandwidthHistory,
  generateDemoSDWanHistory,
  generateDemoClientHistory,
} from '@/lib/demo-data'

async function fetchDashboardData(): Promise<DashboardData> {
  if (USE_DEMO_DATA) {
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 500))
    return {
      demo: true,
      system: demoSystemStatus,
      interfaces: demoInterfaces,
      sdwan: demoSDWanHealth,
      wifiClients: demoWifiClients,
      switchClients: demoSwitchClients,
      topDevices: [],
      topApplications: [],
      security: null,
      recentThreats: [],
    }
  }

  return liveData()
}

async function fetchHistoryData(query: string): Promise<TrendData> {
  if (USE_DEMO_DATA) {
    await new Promise(resolve => setTimeout(resolve, 300))
    return {
      bandwidth: generateDemoBandwidthHistory(),
      sdwan: generateDemoSDWanHistory(),
      clients: generateDemoClientHistory(),
    }
  }

  const response = await fetch(`/api/history?${query}`, { cache: 'no-store' })
  if (!response.ok) throw new Error('Failed to fetch history')
  return response.json()
}

export default function Dashboard() {
  const { view, change, historyQuery, setRange: handleTimeRangeChange, refresh: handleRefresh } = useMonitorView()
  // Fetch live dashboard data
  const {
    data: dashboardData,
    isLoading: isLoadingDashboard,
    error: dashboardError,
  } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboardData,
    refetchInterval: 30000, // Refresh every 30 seconds
  })

  // Fetch historical trend data
  const {
    data: historyData, error: historyError,
  } = useQuery({
    queryKey: ['history', historyQuery],
    queryFn: () => fetchHistoryData(historyQuery),
    refetchInterval: view.start ? false : 30000,
  })
  const timeRange = historyData?.window?.range ?? view.range
  const fixed = !!(view.start && view.end)

  const lastUpdated = dashboardData?.collectedAt ? new Date(dashboardData.collectedAt) : null
  const sources = dashboardData?.sources
  const missing = Object.entries(sources ?? {}).filter(([, status]) => !status.ok)
  const wanInterfaces = dashboardData?.interfaces.filter(i => Object.values(INTERFACE_ALIASES).includes(i.name)) ?? []

  return (
    <div className="min-h-screen p-6">
      {/* Header */}
      <header className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-cyber-cyan/10 rounded-xl">
            <Shield className="w-8 h-8 text-cyber-cyan" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">FortiGate Dashboard</h1>
            <p className="text-sm text-slate-400">
              Real-time network monitoring w/ Voice AI Agent
              {USE_DEMO_DATA && (
                <span className="ml-2 badge badge-warning">Demo Mode</span>
              )}
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <span className="text-xs text-slate-500">
            Last updated: {lastUpdated ? lastUpdated.toLocaleTimeString() : '...'}
          </span>
          <button
            onClick={handleRefresh}
            disabled={isLoadingDashboard}
            className="flex items-center gap-2 px-4 py-2 bg-navy-700 hover:bg-navy-600 border border-navy-600 rounded-lg text-sm text-white transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingDashboard ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            href="/insights"
            className="flex items-center gap-2 px-4 py-2 bg-navy-700 hover:bg-navy-600 border border-navy-600 rounded-lg text-sm text-white transition-colors"
            title="Historical insights"
          >
            <BarChart3 className="w-4 h-4" />
            Insights
          </Link>
          <Link
            href="/settings"
            className="p-2 bg-navy-700 hover:bg-navy-600 border border-navy-600 rounded-lg text-slate-400 hover:text-white transition-colors"
            title="Settings"
          >
            <Settings className="w-5 h-5" />
          </Link>
        </div>
      </header>
      {missing.length > 0 && <p role="status" className="mb-4 text-sm text-amber-300">
        Unavailable: {missing.map(([name, status]) => `${name} (last success: ${status.lastSuccess ? new Date(status.lastSuccess).toLocaleTimeString() : 'unknown'})`).join(', ')}
      </p>}

      {/* Error State */}
      {dashboardError && (
        <div className="mb-6 p-4 bg-cyber-red/10 border border-cyber-red/30 rounded-lg flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-cyber-red" />
          <div>
            <p className="text-cyber-red font-medium">Connection Error</p>
            <p className="text-sm text-slate-400">
              Unable to connect to FortiGate. Please check your configuration.
            </p>
          </div>
        </div>
      )}

      {/* System Overview */}
      <section className="mb-8">
        <SystemOverview
          system={dashboardData?.system || null}
          resourcesAvailable={sources?.resources?.ok !== false}
          wifiClientCount={sources?.wifi?.ok === false ? undefined : dashboardData?.wifiClients.length}
          switchClientCount={sources?.switches?.ok === false ? undefined : dashboardData?.switchClients.length}
        />
      </section>

      {/* Main Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
        {/* SD-WAN Panel */}
        <div className="xl:col-span-1">
          <SDWanPanel data={dashboardData?.sdwan || []} />
        </div>

        {/* Bandwidth Chart */}
        <div className="xl:col-span-2 scroll-mt-4" id="bandwidth">
          <div className="flex flex-wrap items-center gap-3 mb-2 text-xs text-slate-300">
            <select aria-label="Bandwidth WAN" value={view.wan || ''}
              className="rounded border border-navy-600 bg-navy-800 px-2 py-1"
              onChange={event => change({ wan: event.target.value })}>
              <option value="">All WANs</option>
              {Object.values(INTERFACE_ALIASES).map(name => <option key={name}>{name}</option>)}
            </select>
            {fixed && <button className="text-cyber-cyan hover:underline" onClick={() => handleTimeRangeChange('24h')}>
              {new Date(view.start!).toLocaleString()} – {new Date(view.end!).toLocaleString()} · Return to live
            </button>}
            {historyError && <span role="alert" className="text-amber-300">History unavailable for this interval.</span>}
          </div>
          <BandwidthChart
            data={historyData?.bandwidth || []}
            chart={historyData?.bandwidthChart}
            throughput={dashboardError || fixed ? null : dashboardData?.throughput}
            interfaceName={view.wan}
            historical={fixed}
            title="Network Bandwidth"
            timeRange={timeRange}
            onTimeRangeChange={handleTimeRangeChange}
          />
        </div>
      </div>

      {/* Security & Traffic Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <SecurityPanel
          stats={dashboardData?.security || null}
          activity={dashboardData?.activity}
        />
        <TopApplicationsPanel
          applications={dashboardData?.topApplications || []}
        />
        <TopDevicesPanel
          devices={dashboardData?.topDevices || []}
        />
      </div>

      {/* Interface Cards */}
      {wanInterfaces.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-white mb-4">SD-WAN Interfaces</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {wanInterfaces.map((iface) => (
              <InterfaceCard key={iface.name} data={iface} />
            ))}
          </div>
        </section>
      )}

      {/* Historical Trends */}
      <section id="trends" className="mb-8">
        <TrendCharts
          chart={view.chart}
          timeRange={timeRange}
          fixed={fixed}
          wan={view.wan}
          onChartChange={chart => change({ chart })}
          bandwidthData={historyData?.bandwidth || []}
          sdwanData={historyData?.sdwan || []}
          clientData={historyData?.clients || []}
          onTimeRangeChange={handleTimeRangeChange}
        />
      </section>

      {/* Client Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-8">
        {sources?.wifi?.ok === false ? <p>WiFi clients unavailable</p> : <WifiClientsTable clients={dashboardData?.wifiClients || []} />}
        {sources?.switches?.ok === false ? <p>Switch ports unavailable</p> : <SwitchClientsTable clients={dashboardData?.switchClients || []} />}
      </div>

      {/* ============================================
          MODULAR FEATURES SECTION
          Comment out any component to disable that feature
          ============================================ */}
      
      {/* Feature 2: Security Logs - IPS/AV/WebFilter threats */}
      {dashboardData?.securityLogs && dashboardData.securityLogs.length > 0 && (
        <section className="mb-8">
          <SecurityLogs logs={dashboardData.securityLogs} />
        </section>
      )}

      {/* Feature Row: VPN, Sessions, Hardware */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Feature 3: VPN Status - IPsec + SSL VPN */}
        {dashboardData?.vpnStatus && (
          <VPNStatus vpnStatus={dashboardData.vpnStatus} />
        )}

        {/* Feature 4: Sessions Summary - Active connections */}
        {dashboardData?.sessionsSummary && (
          <SessionsSummary sessions={dashboardData.sessionsSummary} />
        )}

        {/* Feature 5: Hardware Sensors - CPU temp, fans */}
        {dashboardData?.hardwareStatus && (
          <HardwareSensors hardware={dashboardData.hardwareStatus} />
        )}
      </div>

      {/* Feature 1: DHCP Leases - Hostname resolution */}
      {dashboardData?.dhcpLeases && dashboardData.dhcpLeases.length > 0 && (
        <section className="mb-8">
          <DHCPLeases leases={dashboardData.dhcpLeases} />
        </section>
      )}

      {/* ============================================
          END MODULAR FEATURES SECTION
          ============================================ */}

      {/* Footer */}
      <footer className="mt-12 pt-6 border-t border-navy-700">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>FortiGate Dashboard v1.0</span>
          <span>
            {dashboardData?.system?.hostname} • {dashboardData?.system?.version}
          </span>
        </div>
      </footer>

    </div>
  )
}

