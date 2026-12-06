'use client'

import { useState, useEffect, useCallback } from 'react'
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
import { VoiceAgent } from './components/VoiceAgent'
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
import type { DashboardData, TrendData, TimeRange } from '@/lib/types'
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

// Check if we should use demo data
const USE_DEMO_DATA = process.env.NEXT_PUBLIC_USE_DEMO_DATA === 'true'

async function fetchDashboardData(): Promise<DashboardData> {
  if (USE_DEMO_DATA) {
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 500))
    return {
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

  const response = await fetch('/api/fortigate')
  if (!response.ok) throw new Error('Failed to fetch data')
  return response.json()
}

async function fetchHistoryData(range: TimeRange): Promise<TrendData> {
  if (USE_DEMO_DATA) {
    await new Promise(resolve => setTimeout(resolve, 300))
    return {
      bandwidth: generateDemoBandwidthHistory(),
      sdwan: generateDemoSDWanHistory(),
      clients: generateDemoClientHistory(),
    }
  }

  const response = await fetch(`/api/history?range=${range}`)
  if (!response.ok) throw new Error('Failed to fetch history')
  return response.json()
}

type VoiceProvider = 'gemini' | 'grok' | 'openai'

export default function Dashboard() {
  const [timeRange, setTimeRange] = useState<TimeRange>('24h')
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [voiceApiKeys, setVoiceApiKeys] = useState<{
    gemini?: string
    grok?: string
    openai?: string
  }>({})
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>('gemini')
  const [voiceVoice, setVoiceVoice] = useState<string>('')
  const [enableVoiceAgent, setEnableVoiceAgent] = useState<boolean>(true)
  
  // Initialize lastUpdated on client only to avoid hydration mismatch
  useEffect(() => {
    if (!lastUpdated) {
      setLastUpdated(new Date())
    }
  }, [lastUpdated])

  // Fetch client settings (API keys for voice providers)
  useEffect(() => {
    async function fetchClientSettings() {
      try {
        const response = await fetch('/api/settings/client')
        if (response.ok) {
          const data = await response.json()
          setVoiceApiKeys({
            gemini: data.geminiApiKey || '',
            grok: data.grokApiKey || '',
            openai: data.openaiApiKey || '',
          })
          setVoiceProvider(data.voiceProvider || 'gemini')
          setVoiceVoice(data.voiceVoice || '')
          setEnableVoiceAgent(data.enableVoiceAgent !== false)
        }
      } catch (err) {
        console.error('Failed to fetch client settings:', err)
        // API fetch failed - voice agent won't work without API key
      }
    }
    fetchClientSettings()
  }, [])

  // Fetch live dashboard data
  const {
    data: dashboardData,
    isLoading: isLoadingDashboard,
    error: dashboardError,
    refetch: refetchDashboard,
  } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboardData,
    refetchInterval: 30000, // Refresh every 30 seconds
  })

  // Fetch historical trend data
  const {
    data: historyData,
    isLoading: isLoadingHistory,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['history', timeRange],
    queryFn: () => fetchHistoryData(timeRange),
    refetchInterval: 30000, // Refresh every 30 seconds
  })

  const handleRefresh = useCallback(() => {
    refetchDashboard()
    refetchHistory()
    setLastUpdated(new Date())
  }, [refetchDashboard, refetchHistory])

  const handleTimeRangeChange = useCallback((range: TimeRange) => {
    setTimeRange(range)
  }, [])

  // Callback to get current dashboard data for voice agent
  const getDashboardData = useCallback(() => {
    return dashboardData || null
  }, [dashboardData])

  // Callback to get trend data (bandwidth history) for voice agent
  const getTrendData = useCallback(() => {
    return historyData || null
  }, [historyData])

  // Update lastUpdated when data changes
  useEffect(() => {
    if (dashboardData) {
      setLastUpdated(new Date())
    }
  }, [dashboardData])

  // Filter to show only the three SD-WAN interfaces
  const SDWAN_INTERFACES = ['FiberInternet', 'SpectrumInternet', 'Starlink']
  const wanInterfaces = dashboardData?.interfaces.filter(
    (i) => SDWAN_INTERFACES.includes(i.name)
  ) || []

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
          wifiClientCount={dashboardData?.wifiClients.length || 0}
          switchClientCount={dashboardData?.switchClients.length || 0}
        />
      </section>

      {/* Main Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
        {/* SD-WAN Panel */}
        <div className="xl:col-span-1">
          <SDWanPanel data={dashboardData?.sdwan || []} />
        </div>

        {/* Bandwidth Chart */}
        <div className="xl:col-span-2">
          <BandwidthChart
            data={historyData?.bandwidth || []}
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
          recentThreats={dashboardData?.recentThreats || []}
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
      <section className="mb-8">
        <TrendCharts
          bandwidthData={historyData?.bandwidth || []}
          sdwanData={historyData?.sdwan || []}
          clientData={historyData?.clients || []}
          onTimeRangeChange={handleTimeRangeChange}
        />
      </section>

      {/* Client Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-8">
        <WifiClientsTable clients={dashboardData?.wifiClients || []} />
        <SwitchClientsTable clients={dashboardData?.switchClients || []} />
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

      {/* Voice Agent - Supports Gemini, Grok, and OpenAI */}
      {enableVoiceAgent && (
        <VoiceAgent
          apiKeys={voiceApiKeys}
          defaultProvider={voiceProvider}
          voiceVoice={voiceVoice}
          getDashboardData={getDashboardData}
          getTrendData={getTrendData}
          onTimeRangeChange={handleTimeRangeChange}
          onRefreshRequest={handleRefresh}
        />
      )}
    </div>
  )
}

