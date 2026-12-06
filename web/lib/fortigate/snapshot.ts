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

export async function fetchSnapshot(): Promise<FortiGateSnapshot> {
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

  const dhcpLeases = normalizeDhcpLeases(dhcpRes)

  return {
    collectedAt: new Date(),
    data: {
      system: normalizeSystem(statusRes, resourceRes, csfRes),
      interfaces: normalizeInterfaces(interfacesRes),
      sdwan: normalizeSDWan(sdwanRes),
      wifiClients: normalizeWifiClients(wifiRes),
      switchClients: normalizeSwitchClients(switchRes),
      topDevices: resolveDeviceHostnames(normalizeTopDevices(fortiviewRes), dhcpLeases),
      topApplications: normalizeTopApplications(appsRes, appCatalog),
      security: normalizeSecurity(licenseRes),
      recentThreats: [],
      dhcpLeases,
      securityLogs: normalizeSecurityLogs(ipsLogRes, virusLogRes, webfilterLogRes),
      vpnStatus: normalizeVpn(ipsecRes, sslvpnRes),
      sessionsSummary: normalizeSessions(sessionRes, policyRes),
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
