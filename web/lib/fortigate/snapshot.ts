import type { DashboardData } from '@/lib/types'
import { fortigateGet, getFortiGateConfig } from './client'
import { interfaceDisplayName } from './aliases'
import { getAppCatalog } from './app-catalog'
import {
  normalizeDhcpLeases,
  normalizeHardware,
  normalizeInterfaces,
  normalizeSDWan,
  normalizeSecurity,
  normalizeSecurityLogs,
  normalizeSessions,
  normalizeSwitchClients,
  normalizeSystem,
  normalizeTopApplications,
  normalizeTopDevices,
  normalizeVpn,
  normalizeWifiClients,
  resolveDeviceHostnames,
} from './normalize'

export interface FortiGateSnapshot {
  collectedAt: Date
  // Interface names are raw FortiGate names (e.g. "wan1")
  data: DashboardData
}

interface SnapshotCache {
  latest?: FortiGateSnapshot
  pending?: Promise<FortiGateSnapshot>
  lastSuccess: Record<string, string>
}

// Next can bundle the two routes separately. They share one server process.
const store = globalThis as typeof globalThis & { __fgSnapshot?: SnapshotCache }
const cache: SnapshotCache = store.__fgSnapshot ??= { lastSuccess: {} }

export function fetchSnapshot(force: boolean | 'collector' = false): Promise<FortiGateSnapshot> {
  if (cache.pending) return cache.pending
  // A collector tick can persist a just-finished browser poll. Manual refresh
  // bypasses the cache; normal collector ticks are 30 seconds apart.
  const ttl = force === 'collector' ? 5000 : force ? 0 : 45_000
  if (cache.latest && Date.now() - cache.latest.collectedAt.getTime() < ttl) {
    return Promise.resolve(cache.latest)
  }
  cache.pending = poll().then(snapshot => {
    cache.latest = snapshot
    return snapshot
  }).finally(() => { cache.pending = undefined })
  return cache.pending
}

async function poll(): Promise<FortiGateSnapshot> {
  const config = getFortiGateConfig()
  const get = (endpoint: string) => fortigateGet(endpoint, config)

  const [
    statusRes,
    resourceRes,
    csfRes,
    interfacesRes,
    sdwanRes,
    wifiRes,
    switchRes,
    fortiviewRes,
    licenseRes,
    appsRes,
    dhcpRes,
    ipsLogRes,
    virusLogRes,
    webfilterLogRes,
    ipsecRes,
    sslvpnRes,
    sessionRes,
    policyRes,
    sensorRes,
    appCatalog,
  ] = await Promise.all([
    get('/api/v2/monitor/system/status'),
    get('/api/v2/monitor/system/resource/usage'),
    // utc_last_reboot for uptime
    get('/api/v2/monitor/system/csf'),
    get('/api/v2/monitor/system/interface'),
    get('/api/v2/monitor/virtual-wan/health-check'),
    get('/api/v2/monitor/wifi/client'),
    get('/api/v2/monitor/switch-controller/managed-switch/status'),
    // FortiOS 7.6 replaced fortiview/statistics; it has no count parameter
    get('/api/v2/monitor/fortiview/realtime-statistics?report_by=source&sort_by=bytes'),
    get('/api/v2/monitor/license/status'),
    get('/api/v2/monitor/fortiview/realtime-statistics?report_by=application&sort_by=bytes'),
    get('/api/v2/monitor/system/dhcp'),
    // Log paths are /log/<source>/<type>; there is no "utm" segment
    get('/api/v2/log/memory/ips?rows=20'),
    get('/api/v2/log/memory/virus?rows=20'),
    get('/api/v2/log/memory/webfilter?rows=20'),
    get('/api/v2/monitor/vpn/ipsec'),
    get('/api/v2/monitor/vpn/ssl'),
    get('/api/v2/monitor/system/resource/usage?resource=session'),
    get('/api/v2/monitor/firewall/policy'),
    // sensor-info is unsupported on newer models (e.g. FortiGate 90G); monitor-sensor replaces it
    get('/api/v2/monitor/system/monitor-sensor'),
    getAppCatalog(config),
  ])

  const collectedAt = new Date()
  const timestamp = collectedAt.toISOString()
  const inputs: Record<string, unknown> = {
    system: statusRes?.results, resources: resourceRes?.results, uptime: csfRes?.results,
    interfaces: interfacesRes?.results, sdwan: sdwanRes?.results, wifi: wifiRes?.results,
    switches: switchRes?.results, devices: fortiviewRes?.results?.details,
    apps: appsRes?.results?.details, license: licenseRes?.results, dhcp: dhcpRes?.results,
    ips: ipsLogRes?.results, virus: virusLogRes?.results, webfilter: webfilterLogRes?.results,
    ipsec: ipsecRes?.results, sslvpn: sslvpnRes?.results, sessions: sessionRes?.results,
    policies: policyRes?.results, hardware: sensorRes?.results,
  }
  const arrays = ['wifi', 'switches', 'devices', 'apps', 'dhcp', 'ips', 'virus', 'webfilter', 'ipsec', 'sslvpn', 'policies']
  const system = normalizeSystem(statusRes, resourceRes, csfRes)
  const sources = Object.fromEntries(Object.entries(inputs).map(([name, value]) => {
    const ok = name === 'uptime' ? Number.isFinite(system?.uptime) && system!.uptime >= 0
      : name === 'resources' ? [system?.cpu_usage, system?.memory_usage, system?.disk_usage].some(Number.isFinite)
      : arrays.includes(name) ? Array.isArray(value) && value.every(item => item && typeof item === 'object')
      : !!value && typeof value === 'object' && Object.keys(value).length > 0
    if (ok) cache.lastSuccess[name] = timestamp
    return [name, { ok, lastSuccess: cache.lastSuccess[name] ?? null }]
  }))
  const dhcpLeases = sources.dhcp.ok ? normalizeDhcpLeases(dhcpRes) : []

  return {
    collectedAt,
    data: {
      collectedAt: timestamp,
      sources,
      system: sources.system.ok ? system : null,
      interfaces: sources.interfaces.ok ? normalizeInterfaces(interfacesRes) : [],
      sdwan: normalizeSDWan(sdwanRes),
      wifiClients: sources.wifi.ok ? normalizeWifiClients(wifiRes) : [],
      switchClients: sources.switches.ok ? normalizeSwitchClients(switchRes) : [],
      topDevices: sources.devices.ok ? resolveDeviceHostnames(normalizeTopDevices(fortiviewRes), dhcpLeases) : [],
      topApplications: sources.apps.ok ? normalizeTopApplications(appsRes, appCatalog) : [],
      security: normalizeSecurity(licenseRes),
      recentThreats: [],
      dhcpLeases,
      securityLogs: normalizeSecurityLogs(sources.ips.ok && ipsLogRes, sources.virus.ok && virusLogRes, sources.webfilter.ok && webfilterLogRes),
      vpnStatus: normalizeVpn(sources.ipsec.ok && ipsecRes, sources.sslvpn.ok && sslvpnRes),
      sessionsSummary: normalizeSessions(sessionRes, sources.policies.ok && policyRes),
      hardwareStatus: normalizeHardware(sensorRes),
    },
  }
}

export function applyInterfaceAliases(data: DashboardData): DashboardData {
  return {
    ...data,
    interfaces: data.interfaces.map(iface => ({ ...iface, name: interfaceDisplayName(iface.name) })),
    sdwan: data.sdwan.map(health => ({ ...health, interface: interfaceDisplayName(health.interface) })),
  }
}
