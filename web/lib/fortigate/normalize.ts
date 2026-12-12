// Pure parsers that turn FortiOS 7.x REST responses into dashboard types.
// Interface names are left as FortiGate reports them; aliases are applied by callers.
import type {
  DHCPLease,
  HardwareStatus,
  InterfaceStats,
  SDWanHealth,
  SecurityLogEntry,
  SecurityStats,
  SessionsSummary,
  SwitchClient,
  SystemStatus,
  TopApplication,
  TopDevice,
  VPNStatus,
  WifiClient,
} from '@/lib/types'

type Severity = SecurityLogEntry['severity']

function mapSeverity(level: string | number): Severity {
  const levelStr = String(level).toLowerCase()
  if (levelStr === 'critical' || levelStr === '5' || levelStr === 'emergency') return 'critical'
  if (levelStr === 'high' || levelStr === '4' || levelStr === 'alert') return 'high'
  if (levelStr === 'medium' || levelStr === '3' || levelStr === 'warning') return 'medium'
  if (levelStr === 'low' || levelStr === '2' || levelStr === 'notice') return 'low'
  return 'info'
}

function getSensorStatus(
  value: number,
  thresholds?: { warning?: number; critical?: number }
): 'normal' | 'warning' | 'critical' | 'unknown' {
  if (!thresholds) return 'unknown'
  if (thresholds.critical && value >= thresholds.critical) return 'critical'
  if (thresholds.warning && value >= thresholds.warning) return 'warning'
  return 'normal'
}

function firstCurrent(value: any): number {
  const current = Array.isArray(value) ? value[0]?.current : value
  return Number.isFinite(current) ? current : NaN
}

export function isInterfaceUp(link: InterfaceStats['link'] | number): boolean {
  return link === true || link === 'up' || link === 1
}

export function normalizeSystem(statusRes: any, resourceRes: any, csfRes: any): SystemStatus | null {
  if (!statusRes) return null

  const statusResults = statusRes.results || {}
  const resourceResults = resourceRes?.results || {}

  // utc_last_reboot is milliseconds since epoch
  let uptimeSeconds = NaN
  const csfDevices = csfRes?.results?.devices?.fortigate
  const utcLastReboot = Array.isArray(csfDevices) ? csfDevices[0]?.state?.utc_last_reboot : undefined
  if (utcLastReboot) {
    uptimeSeconds = Math.floor((Date.now() - utcLastReboot) / 1000)
  }

  return {
    hostname: statusResults.hostname || 'FortiGate',
    // serial, version and build are at the top level of the response, not inside results
    serial: statusRes.serial || 'Unknown',
    version: statusRes.version || 'Unknown',
    build: statusRes.build || 0,
    uptime: uptimeSeconds,
    cpu_usage: firstCurrent(resourceResults.cpu),
    memory_usage: firstCurrent(resourceResults.mem),
    disk_usage: firstCurrent(resourceResults.disk),
  }
}

function toInterfaceStats(name: string, iface: any): InterfaceStats {
  return {
    name,
    ip: iface.ip || iface.ipv4?.ip || '',
    status: iface.status || 'unknown',
    link: iface.link || iface.state || 'down',
    speed: iface.speed || 0,
    duplex: iface.duplex || 'unknown',
    tx_bytes: Number.isFinite(iface.tx_bytes) && iface.tx_bytes >= 0 ? iface.tx_bytes : NaN,
    rx_bytes: Number.isFinite(iface.rx_bytes) && iface.rx_bytes >= 0 ? iface.rx_bytes : NaN,
    tx_packets: iface.tx_packets || 0,
    rx_packets: iface.rx_packets || 0,
    tx_errors: iface.tx_errors || 0,
    rx_errors: iface.rx_errors || 0,
  }
}

// FortiOS returns either { wan1: {...} } or [{ name: 'wan1', ... }]
export function normalizeInterfaces(res: any): InterfaceStats[] {
  const data = res?.results || res
  if (!data || typeof data !== 'object') return []
  if (Array.isArray(data)) {
    return data.filter(Boolean).map((iface: any) => toInterfaceStats(iface.name || iface.interface || 'unknown', iface))
  }
  return Object.entries(data).filter(([, iface]) => iface && typeof iface === 'object')
    .map(([name, iface]) => toInterfaceStats(name, iface))
}

// Response: { results: { "HEALTH_CHECK_NAME": { "interface1": {...}, ... } } }
export function normalizeSDWan(res: any): SDWanHealth[] {
  const data = res?.results
  if (!data || typeof data !== 'object') return []

  const health: SDWanHealth[] = []
  for (const [healthCheckName, interfaces] of Object.entries(data)) {
    if (!interfaces || typeof interfaces !== 'object') continue
    for (const [ifaceName, metrics] of Object.entries(interfaces as Record<string, any>)) {
      if (!metrics) continue
      const complete = [metrics.latency, metrics.jitter, metrics.packet_loss].every(Number.isFinite)
      health.push({
        name: healthCheckName,
        interface: ifaceName,
        status: metrics.status === 'down' ? 'down' : complete ? metrics.status || 'unknown' : 'unknown',
        latency: metrics.latency || 0,
        jitter: metrics.jitter || 0,
        packet_loss: metrics.packet_loss || 0,
        sla_targets_met: metrics.sla_targets_met || [],
      })
    }
  }
  return health
}

export function normalizeWifiClients(res: any): WifiClient[] {
  const data = res?.results || res
  if (!Array.isArray(data)) return []
  return data.map((client: any) => ({
    mac: client.mac || client.sta_mac || '',
    ip: client.ip || client.ip_addr || '',
    hostname: client.hostname || client.host || client.name || 'Unknown',
    ssid: client.ssid || client.wtp_id || '',
    vap_name: client.vap_name || client.vap || '',
    signal: client.signal || client.signal_strength || 0,
    noise: client.noise || 0,
    snr: client.snr || 0,
    channel: client.channel || 0,
    bandwidth_tx: client.bandwidth_tx || client.tx_rate || 0,
    bandwidth_rx: client.bandwidth_rx || client.rx_rate || 0,
    connected_time: client.connected_time || client.association_time || 0,
  }))
}

// Response: { results: [{ "switch-id": "name", "ports": [...] }] }
// Only active ports that are not FortiLink or ISL uplinks count as clients.
export function normalizeSwitchClients(res: any): SwitchClient[] {
  const data = res?.results
  if (!Array.isArray(data)) return []

  const clients: SwitchClient[] = []
  for (const sw of data) {
    const switchName = sw['switch-id'] || sw.name || 'Unknown'
    const ports = Array.isArray(sw.ports) ? sw.ports : []
    for (const port of ports) {
      const isUp = port.status === 'up'
      const isFortilink = port.fortilink_port === true
      const isISL = port.isl_peer_device_name && port.isl_peer_device_name !== ''
      if (!isUp || isFortilink || isISL) continue

      clients.push({
        mac: '', // not available from this endpoint
        ip: '',
        hostname: `Port ${port.interface}`,
        switch_name: switchName,
        port: port.interface || '',
        vlan: String(port.vlan ?? ''),
        status: port.speed > 0 ? `${port.speed} Mbps` : 'up',
      })
    }
  }
  return clients
}

// Response (fortiview/realtime-statistics?report_by=source): { results: { details: [...] } },
// one row per source address
export function normalizeTopDevices(res: any, limit = 15): TopDevice[] {
  const data = res?.results?.details
  if (!Array.isArray(data)) return []
  const byTraffic = [...data].sort(
    (a: any, b: any) => ((b.sentbyte || 0) + (b.rcvdbyte || 0)) - ((a.sentbyte || 0) + (a.rcvdbyte || 0))
  )
  return byTraffic.slice(0, limit).map((device: any) => ({
    ip: device.srcaddr || 'unknown',
    mac: device.srcmac || undefined,
    hostname: undefined,
    sentBytes: device.sentbyte || 0,
    rcvdBytes: device.rcvdbyte || 0,
    sessions: device.sessions || 0,
    txBandwidth: device.tx_bandwidth || 0,
    rxBandwidth: device.rx_bandwidth || 0,
  }))
}

export function normalizeSecurity(licenseRes: any): SecurityStats | null {
  const data = licenseRes?.results
  if (!data) return null
  return {
    ipsEnabled: data.ips?.status === 'licensed' || data.ips?.status === 'valid',
    avEnabled: data.antivirus?.status === 'licensed' || data.antivirus?.status === 'valid',
    webFilterEnabled: data.web_filtering?.status === 'licensed' || data.webfilter?.status === 'licensed',
    appControlEnabled: data.appctrl?.status === 'licensed' || data.application_control?.status === 'licensed',
  }
}

const APP_NAMES: Record<number, { name: string; category: string }> = {
  40169: { name: 'QUIC (YouTube/Google)', category: 'Video/Audio' },
  16492: { name: 'Amazon Services', category: 'Cloud' },
  39243: { name: 'Apple Push', category: 'Network' },
  42662: { name: 'Apple Services', category: 'Cloud' },
  16195: { name: 'DNS', category: 'Network-Protocol' },
  47013: { name: 'SSL/TLS v1.3', category: 'Network-Protocol' },
  41540: { name: 'SSL/TLS v1.2', category: 'Network-Protocol' },
  17405: { name: 'HTTP', category: 'Network-Protocol' },
  15893: { name: 'HTTPS', category: 'Network-Protocol' },
  24466: { name: 'ICMP', category: 'Network-Protocol' },
  16270: { name: 'NTP', category: 'Network-Protocol' },
  43541: { name: 'Microsoft 365', category: 'Business' },
  56851: { name: 'Zoom', category: 'Video/Audio' },
  35151: { name: 'Spotify', category: 'Video/Audio' },
  38900: { name: 'Netflix', category: 'Video/Audio' },
  37359: { name: 'Cloudflare', category: 'Cloud' },
  52452: { name: 'iCloud', category: 'Cloud' },
  56688: { name: 'SSL_TLSv1.3.PQC', category: 'Network Service' },
  15816: { name: 'Google Services', category: 'Cloud' },
  15817: { name: 'Google', category: 'Cloud' },
  15832: { name: 'Google Play', category: 'Cloud' },
  41468: { name: 'Google.Accounts', category: 'Cloud' },
  45300: { name: 'Facebook', category: 'Social' },
  43714: { name: 'Twitter/X', category: 'Social' },
  41475: { name: 'Instagram', category: 'Social' },
}

export function normalizeTopApplications(
  res: any,
  catalog: Map<number, { name: string; category: string }> = new Map()
): TopApplication[] {
  const data = res?.results?.details
  if (!Array.isArray(data)) return []

  const appTotals: Record<number, { sent: number; rcvd: number; sessions: number }> = {}
  for (const entry of data) {
    const apps = entry.apps || []
    // app.count is the number of the entry's sessions identified as that app
    const totalCount = apps.reduce((sum: number, app: any) => sum + (app.count || 1), 0)
    for (const app of apps) {
      const appId = app.id
      if (!appId) continue
      appTotals[appId] ??= { sent: 0, rcvd: 0, sessions: 0 }
      // An entry's bytes are split across its apps in proportion to each app's session count
      const proportion = (app.count || 1) / totalCount
      appTotals[appId].sent += (entry.sentbyte || 0) * proportion
      appTotals[appId].rcvd += (entry.rcvdbyte || 0) * proportion
      appTotals[appId].sessions += app.count || 1
    }
  }

  return Object.entries(appTotals)
    .map(([id, totals]) => {
      const appId = parseInt(id)
      const appInfo = catalog.get(appId) || APP_NAMES[appId] || { name: `App ${appId}`, category: 'Unknown' }
      return {
        id: appId,
        name: appInfo.name,
        category: appInfo.category,
        sentBytes: Math.round(totals.sent),
        rcvdBytes: Math.round(totals.rcvd),
        sessions: totals.sessions,
      }
    })
    .sort((a, b) => (b.sentBytes + b.rcvdBytes) - (a.sentBytes + a.rcvdBytes))
    .slice(0, 10)
}

export function normalizeDhcpLeases(res: any): DHCPLease[] {
  const data = res?.results
  if (!Array.isArray(data)) return []
  return data.map((lease: any) => ({
    ip: lease.ip || '',
    mac: lease.mac || '',
    hostname: lease.hostname || 'Unknown',
    interface: lease.interface || 'unknown',
    expiry: lease.expire_time || 0,
    status: lease.reserved ? 'reserved' : (lease.status === 'leased' ? 'leased' : 'expired'),
  }))
}

export function resolveDeviceHostnames(devices: TopDevice[], leases: DHCPLease[]): TopDevice[] {
  if (leases.length === 0) return devices
  const active = leases.filter(l => l.status !== 'expired' && l.hostname && l.hostname !== 'Unknown')
  const macKey = (mac: string) => mac.trim().toLowerCase().replace(/[:-]/g, '')
  const macToHostname = new Map(active.filter(l => l.mac).map(l => [macKey(l.mac), l.hostname]))
  const ipToHostname = new Map(active.filter(l => l.ip).map(l => [l.ip, l.hostname]))
  return devices.map(device => ({
    ...device,
    hostname: (device.mac ? macToHostname.get(macKey(device.mac)) : ipToHostname.get(device.ip)) || device.hostname,
  }))
}

// FortiOS eventtime is epoch nanoseconds on current firmware, but older builds
// report seconds, milliseconds or microseconds
function eventTimeToMs(eventtime: unknown): number | null {
  const value = Number(eventtime)
  if (!Number.isFinite(value) || value <= 0) return null
  if (value > 1e17) return Math.floor(value / 1e6)
  if (value > 1e14) return Math.floor(value / 1e3)
  if (value > 1e11) return Math.floor(value)
  return Math.floor(value * 1000)
}

function logTimestamp(log: any): string {
  const ms = eventTimeToMs(log.eventtime)
  if (ms !== null && Number.isFinite(new Date(ms).getTime())) return new Date(ms).toISOString()
  if (log.date) {
    // tz is formatted like "-0600"
    const tz = typeof log.tz === 'string' && /^[+-]\d{4}$/.test(log.tz)
      ? `${log.tz.slice(0, 3)}:${log.tz.slice(3)}`
      : ''
    const parsed = new Date(`${log.date}T${log.time || '00:00:00'}${tz}`)
    if (!isNaN(parsed.getTime())) return parsed.toISOString()
    return `${log.date} ${log.time || ''}`.trim()
  }
  return ''
}

export function normalizeSecurityLogs(ipsRes: any, virusRes: any, webfilterRes: any): SecurityLogEntry[] {
  const logs: SecurityLogEntry[] = []

  for (const log of ipsRes?.results || []) {
    logs.push({
      timestamp: logTimestamp(log),
      type: 'ips',
      severity: mapSeverity(log.severity || log.crlevel || 'medium'),
      srcIp: log.srcip || '',
      dstIp: log.dstip || '',
      srcPort: log.srcport,
      dstPort: log.dstport,
      action: log.action || 'unknown',
      message: log.attack || log.msg || 'IPS event',
      attack: log.attack,
    })
  }

  for (const log of virusRes?.results || []) {
    logs.push({
      timestamp: logTimestamp(log),
      type: 'virus',
      severity: 'high',
      srcIp: log.srcip || '',
      dstIp: log.dstip || '',
      action: log.action || 'unknown',
      message: log.virus || log.msg || 'Malware detected',
      virus: log.virus,
    })
  }

  for (const log of webfilterRes?.results || []) {
    logs.push({
      timestamp: logTimestamp(log),
      type: 'webfilter',
      severity: mapSeverity(log.crlevel || 'low'),
      srcIp: log.srcip || '',
      dstIp: log.dstip || '',
      action: log.action || 'unknown',
      message: log.msg || `Web filter: ${log.url || 'Unknown URL'}`,
      url: log.url,
      category: log.catdesc || log.cat,
      hostname: log.hostname,
      user: log.user,
    })
  }

  return logs
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
}

export function normalizeVpn(ipsecRes: any, sslvpnRes: any): VPNStatus {
  const vpnStatus: VPNStatus = {
    ipsecTunnels: [],
    sslvpnUsers: [],
    sslvpnStats: { activeUsers: 0, maxUsers: 0, activeTunnels: 0 },
  }

  const ipsecData = ipsecRes?.results || []
  if (Array.isArray(ipsecData)) {
    for (const tunnel of ipsecData) {
      vpnStatus.ipsecTunnels.push({
        name: tunnel.name || tunnel.p1name || 'Unknown',
        phase1Status: tunnel.status === 'up' || tunnel.connection === 'established' ? 'up' : 'down',
        phase2Status: tunnel.p2status === 'up' || (tunnel.proxyid && tunnel.proxyid.length > 0) ? 'up' : 'down',
        remoteGateway: tunnel.remote_gateway || tunnel.rgwy || '',
        inboundBytes: tunnel.incoming_bytes || tunnel.rx_bytes || 0,
        outboundBytes: tunnel.outgoing_bytes || tunnel.tx_bytes || 0,
        uptime: tunnel.uptime || 0,
      })
    }
  }

  const sslvpnData = sslvpnRes?.results || []
  if (Array.isArray(sslvpnData)) {
    for (const user of sslvpnData) {
      vpnStatus.sslvpnUsers.push({
        username: user.user_name || user.username || 'Unknown',
        srcIp: user.remote_host || user.src_ip || '',
        assignedIp: user.subsessions?.[0]?.aip || user.assigned_ip || '',
        loginTime: user.login_time || 0,
        duration: user.duration || 0,
        bytesIn: user.rx_bytes || 0,
        bytesOut: user.tx_bytes || 0,
      })
    }
  }

  vpnStatus.sslvpnStats.activeUsers = vpnStatus.sslvpnUsers.length
  vpnStatus.sslvpnStats.activeTunnels = vpnStatus.ipsecTunnels.filter(t => t.phase1Status === 'up').length
  return vpnStatus
}

export function normalizeSessions(sessionRes: any, policyRes: any): SessionsSummary {
  const summary: SessionsSummary = {
    totalSessions: 0,
    activeConnections: 0,
    tcpSessions: 0,
    udpSessions: 0,
    icmpSessions: 0,
    topPolicies: [],
  }

  // resource/usage?resource=session returns { results: { session: { current: N } } } or an array
  if (sessionRes?.results) {
    const sessionData = sessionRes.results.session || sessionRes.results
    if (Array.isArray(sessionData)) {
      summary.totalSessions = sessionData[0]?.current || sessionData[0]?.used || 0
    } else if (typeof sessionData === 'object') {
      summary.totalSessions = sessionData.current || sessionData.used || sessionData.total || 0
    }
  }

  const policyData = policyRes?.results || []
  if (Array.isArray(policyData)) {
    if (summary.totalSessions === 0) {
      summary.totalSessions = policyData.reduce((sum: number, p: any) => sum + (p.active_sessions || 0), 0)
    }
    summary.topPolicies = policyData
      .filter((p: any) => p.active_sessions > 0 || p.hit_count > 0)
      .map((policy: any) => ({
        policyId: policy.policyid || 0,
        policyName: policy.name || `Policy ${policy.policyid}`,
        hitCount: policy.hit_count || policy.active_sessions || 0,
        bytes: policy.byte || policy.bytes || 0,
      }))
      .sort((a: any, b: any) => b.hitCount - a.hitCount)
      .slice(0, 10)
  }

  return summary
}

// system/monitor-sensor (FortiOS 7.6): { results: { "hw-monitor": [{ type, name, value, alarm, thresholds }] } }
function normalizeHwMonitor(entries: any[]): HardwareStatus {
  const hardware: HardwareStatus = { sensors: [], fanSpeeds: [], powerSupplies: [] }
  for (const entry of entries) {
    if (!Number.isFinite(entry?.value)) continue
    const value = entry.value
    const thresholds = entry.thresholds || {}
    const alarmStatus: 'warning' | 'normal' = entry.alarm ? 'warning' : 'normal'
    switch (entry.type) {
      case 'temperature':
        hardware.sensors.push({
          name: entry.name || 'Temperature',
          value,
          unit: '°C',
          status: entry.alarm || !(thresholds.upper_critical || thresholds.upper_non_critical)
            ? alarmStatus
            : getSensorStatus(value, { warning: thresholds.upper_non_critical, critical: thresholds.upper_critical }),
          threshold: { warning: thresholds.upper_non_critical, critical: thresholds.upper_critical },
        })
        break
      case 'voltage':
        hardware.sensors.push({ name: entry.name || 'Voltage', value, unit: 'V', status: alarmStatus })
        break
      case 'fan':
        hardware.fanSpeeds.push({ name: entry.name || 'Fan', rpm: value, status: alarmStatus })
        break
      case 'power':
        // value is a presence/OK flag, not watts
        hardware.powerSupplies.push({ name: entry.name || 'PSU', status: alarmStatus })
        break
    }
  }
  return hardware
}

// Accepts system/monitor-sensor (FortiOS 7.6+) or the older system/sensor-info format
export function normalizeHardware(sensorRes: any): HardwareStatus {
  const hardware: HardwareStatus = { sensors: [], fanSpeeds: [], powerSupplies: [] }
  const data = sensorRes?.results
  if (!data) return hardware
  if (Array.isArray(data['hw-monitor'])) return normalizeHwMonitor(data['hw-monitor'])

  for (const sensor of Array.isArray(data.temp_sensors) ? data.temp_sensors : []) {
    hardware.sensors.push({
      name: sensor.name || 'Temperature',
      value: sensor.value || 0,
      unit: '°C',
      status: getSensorStatus(sensor.value, sensor.alarm_thresholds),
      threshold: {
        warning: sensor.alarm_thresholds?.warning,
        critical: sensor.alarm_thresholds?.critical,
      },
    })
  }
  for (const fan of Array.isArray(data.fan_sensors) ? data.fan_sensors : []) {
    hardware.fanSpeeds.push({
      name: fan.name || 'Fan',
      rpm: fan.value || 0,
      status: fan.alarm ? 'warning' : 'normal',
    })
  }
  for (const voltage of Array.isArray(data.voltage_sensors) ? data.voltage_sensors : []) {
    hardware.sensors.push({
      name: voltage.name || 'Voltage',
      value: voltage.value || 0,
      unit: 'V',
      status: voltage.alarm ? 'warning' : 'normal',
    })
  }
  for (const psu of Array.isArray(data.psu_sensors) ? data.psu_sensors : []) {
    hardware.powerSupplies.push({
      name: psu.name || 'PSU',
      status: psu.status || (psu.alarm ? 'warning' : 'normal'),
      watts: psu.value,
    })
  }
  return hardware
}
