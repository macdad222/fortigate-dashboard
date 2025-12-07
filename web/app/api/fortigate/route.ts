import { NextResponse } from 'next/server'
import type { DashboardData } from '@/lib/types'
import { getAllSettings } from '@/lib/settings'

// Get FortiGate credentials from settings (with fallback to env vars for backwards compatibility)
function getFortiGateConfig() {
  try {
    const settings = getAllSettings()
    return {
      host: settings.fortigateHost || process.env.FORTIGATE_HOST || 'localhost',
      apiKey: settings.fortigateApiKey || process.env.FORTIGATE_API_KEY || '',
    }
  } catch {
    // Fallback to env vars if settings DB not available
    return {
      host: process.env.FORTIGATE_HOST || 'localhost',
      apiKey: process.env.FORTIGATE_API_KEY || '',
    }
  }
}

// Friendly names for SD-WAN interfaces
const INTERFACE_NAMES: Record<string, string> = {
  'wan1': 'FiberInternet',
  'a': 'SpectrumInternet',
  'port1': 'Starlink',
}

// Helper to map FortiGate severity levels to our standard levels
function mapSeverity(level: string | number): 'critical' | 'high' | 'medium' | 'low' | 'info' {
  const levelStr = String(level).toLowerCase()
  if (levelStr === 'critical' || levelStr === '5' || levelStr === 'emergency') return 'critical'
  if (levelStr === 'high' || levelStr === '4' || levelStr === 'alert') return 'high'
  if (levelStr === 'medium' || levelStr === '3' || levelStr === 'warning') return 'medium'
  if (levelStr === 'low' || levelStr === '2' || levelStr === 'notice') return 'low'
  return 'info'
}

// Helper to determine sensor status based on thresholds
function getSensorStatus(value: number, thresholds?: { warning?: number; critical?: number }): 'normal' | 'warning' | 'critical' | 'unknown' {
  if (!thresholds) return 'unknown'
  if (thresholds.critical && value >= thresholds.critical) return 'critical'
  if (thresholds.warning && value >= thresholds.warning) return 'warning'
  return 'normal'
}

// Helper to make FortiGate API calls (GET) with extended timeout
async function fortigateAPI(endpoint: string, config?: { host: string; apiKey: string }) {
  const { host, apiKey } = config || getFortiGateConfig()
  const url = `https://${host}${endpoint}`
  
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 30000) // 30 second timeout
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal: controller.signal,
    })
    
    clearTimeout(timeoutId)

    if (!response.ok) {
      console.log(`FortiGate API ${endpoint} returned ${response.status}`)
      return null
    }

    const data = await response.json()
    return data
  } catch (error: any) {
    if (error.name === 'AbortError') {
      console.error(`FortiGate API ${endpoint} timed out`)
    } else {
      console.error(`Error calling FortiGate API ${endpoint}:`, error.message || error)
    }
    return null
  }
}

// Helper for POST requests (needed for some FortiOS 7.x endpoints)
async function fortigateAPIPost(endpoint: string, body: object = {}, config?: { host: string; apiKey: string }) {
  const { host, apiKey } = config || getFortiGateConfig()
  const url = `https://${host}${endpoint}`
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    })

    if (!response.ok) {
      console.log(`FortiGate API POST ${endpoint} returned ${response.status}`)
      return null
    }

    const data = await response.json()
    return data
  } catch (error) {
    console.error(`Error calling FortiGate API POST ${endpoint}:`, error)
    return null
  }
}

export async function GET() {
  try {
    // Fetch all data in parallel using FortiOS 7.x endpoints for FortiGate 90F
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
      // MODULAR FEATURES - Comment out any of these to disable
      dhcpRes,
      ipsLogRes,
      virusLogRes,
      webfilterLogRes,
      ipsecRes,
      sslvpnRes,
      sessionRes,
      policyRes,
      sensorRes,
    ] = await Promise.all([
      // System status
      fortigateAPI('/api/v2/monitor/system/status'),
      // Resource usage (CPU, memory, disk)
      fortigateAPI('/api/v2/monitor/system/resource/usage'),
      // CSF (contains utc_last_reboot for uptime calculation)
      fortigateAPI('/api/v2/monitor/system/csf'),
      // Network interfaces
      fortigateAPI('/api/v2/monitor/system/interface'),
      // SD-WAN health check - correct endpoint for FortiOS 7.x
      fortigateAPI('/api/v2/monitor/virtual-wan/health-check'),
      // WiFi clients
      fortigateAPI('/api/v2/monitor/wifi/client'),
      // FortiSwitch - correct endpoint with /status suffix
      fortigateAPI('/api/v2/monitor/switch-controller/managed-switch/status'),
      // FortiView top sources (for traffic insights)
      fortigateAPI('/api/v2/monitor/fortiview/statistics?realtime=true&report_by=source&sort_by=bytes&count=15'),
      // License status (for security feature status)
      fortigateAPI('/api/v2/monitor/license/status'),
      // FortiView top applications
      fortigateAPI('/api/v2/monitor/fortiview/statistics?realtime=true&report_by=application&sort_by=bytes&count=10'),
      // ============================================
      // MODULAR FEATURES - Comment out to disable
      // ============================================
      // Feature 1: DHCP Leases
      fortigateAPI('/api/v2/monitor/system/dhcp'),
      // Feature 2: Security Logs (IPS, Virus, WebFilter)
      fortigateAPI('/api/v2/log/memory/utm/ips?rows=20'),
      fortigateAPI('/api/v2/log/memory/utm/virus?rows=20'),
      fortigateAPI('/api/v2/log/memory/utm/webfilter?rows=20'),
      // Feature 3: VPN Status
      fortigateAPI('/api/v2/monitor/vpn/ipsec'),
      fortigateAPI('/api/v2/monitor/vpn/ssl'),
      // Feature 4: Sessions Summary
      fortigateAPI('/api/v2/monitor/system/resource/usage?resource=session'),
      fortigateAPI('/api/v2/monitor/firewall/policy'),
      // Feature 5: Hardware Sensors
      fortigateAPI('/api/v2/monitor/system/sensor-info'),
    ])

    // Process system status
    // Note: version, build, serial are at TOP LEVEL of response, not inside results
    let system = null
    const statusResults = statusRes?.results || {}
    const resourceResults = resourceRes?.results || {}
    
    // Extract CPU value - it's an array with objects containing 'current'
    let cpuUsage = 0
    if (Array.isArray(resourceResults.cpu) && resourceResults.cpu[0]?.current !== undefined) {
      cpuUsage = resourceResults.cpu[0].current
    } else if (typeof resourceResults.cpu === 'number') {
      cpuUsage = resourceResults.cpu
    }
    
    // Extract Memory value - same structure as CPU
    let memUsage = 0
    if (Array.isArray(resourceResults.mem) && resourceResults.mem[0]?.current !== undefined) {
      memUsage = resourceResults.mem[0].current
    } else if (typeof resourceResults.mem === 'number') {
      memUsage = resourceResults.mem
    }
    
    // Extract Disk value
    let diskUsage = 0
    if (Array.isArray(resourceResults.disk) && resourceResults.disk[0]?.current !== undefined) {
      diskUsage = resourceResults.disk[0].current
    } else if (typeof resourceResults.disk === 'number') {
      diskUsage = resourceResults.disk
    }
    
    // Calculate uptime from CSF endpoint's utc_last_reboot (milliseconds since epoch)
    let uptimeSeconds = 0
    try {
      const csfDevices = csfRes?.results?.devices?.fortigate
      if (Array.isArray(csfDevices) && csfDevices.length > 0) {
        const utcLastReboot = csfDevices[0]?.state?.utc_last_reboot
        if (utcLastReboot) {
          // utc_last_reboot is in milliseconds
          const bootTimeMs = utcLastReboot
          const nowMs = Date.now()
          uptimeSeconds = Math.floor((nowMs - bootTimeMs) / 1000)
        }
      }
    } catch (e) {
      console.error('Error calculating uptime:', e)
    }
    
    if (statusRes) {
      system = {
        // Hostname is in results
        hostname: statusResults.hostname || 'FortiGate',
        // Serial, version, build are at TOP LEVEL of response
        serial: statusRes.serial || 'Unknown',
        version: statusRes.version || 'Unknown',
        build: statusRes.build || 0,
        // Uptime from system/time endpoint
        uptime: uptimeSeconds,
        cpu_usage: cpuUsage,
        memory_usage: memUsage,
        disk_usage: diskUsage,
      }
    }

    // Process interfaces - handle both object and array formats
    let interfaces: DashboardData['interfaces'] = []
    const ifaceData = interfacesRes?.results || interfacesRes
    
    if (ifaceData) {
      if (typeof ifaceData === 'object' && !Array.isArray(ifaceData)) {
        // Object format: { "wan1": {...}, "wan2": {...} }
        interfaces = Object.entries(ifaceData).map(([name, iface]: [string, any]) => ({
          name: INTERFACE_NAMES[name] || name,
          ip: iface.ip || iface.ipv4?.ip || '',
          status: iface.status || 'unknown',
          link: iface.link || iface.state || 'down',
          speed: iface.speed || 0,
          duplex: iface.duplex || 'unknown',
          tx_bytes: iface.tx_bytes || 0,
          rx_bytes: iface.rx_bytes || 0,
          tx_packets: iface.tx_packets || 0,
          rx_packets: iface.rx_packets || 0,
          tx_errors: iface.tx_errors || 0,
          rx_errors: iface.rx_errors || 0,
        }))
      } else if (Array.isArray(ifaceData)) {
        // Array format
        interfaces = ifaceData.map((iface: any) => {
          const rawName = iface.name || iface.interface || 'unknown'
          return {
            name: INTERFACE_NAMES[rawName] || rawName,
            ip: iface.ip || iface.ipv4?.ip || '',
            status: iface.status || 'unknown',
            link: iface.link || iface.state || 'down',
            speed: iface.speed || 0,
            duplex: iface.duplex || 'unknown',
            tx_bytes: iface.tx_bytes || 0,
            rx_bytes: iface.rx_bytes || 0,
            tx_packets: iface.tx_packets || 0,
            rx_packets: iface.rx_packets || 0,
            tx_errors: iface.tx_errors || 0,
            rx_errors: iface.rx_errors || 0,
          }
        })
      }
    }

    // Process SD-WAN health - FortiOS 7.x format
    // Response: { results: { "HEALTH_CHECK_NAME": { "interface1": {...}, "interface2": {...} } } }
    let sdwan: DashboardData['sdwan'] = []
    const sdwanData = sdwanRes?.results
    
    if (sdwanData && typeof sdwanData === 'object') {
      // Iterate over health check names (e.g., "FIND_BEST_PATH")
      for (const [healthCheckName, interfaces] of Object.entries(sdwanData)) {
        if (interfaces && typeof interfaces === 'object') {
          // Iterate over interfaces within this health check
          for (const [ifaceName, metrics] of Object.entries(interfaces as Record<string, any>)) {
            // Use friendly name if available, otherwise use original interface name
            const displayName = INTERFACE_NAMES[ifaceName] || ifaceName
            sdwan.push({
              name: healthCheckName,
              interface: displayName,
              status: metrics.status || 'unknown',
              latency: metrics.latency || 0,
              jitter: metrics.jitter || 0,
              packet_loss: metrics.packet_loss || 0,
              sla_targets_met: metrics.sla_targets_met || [],
            })
          }
        }
      }
    }

    // Process WiFi clients
    let wifiClients: DashboardData['wifiClients'] = []
    const wifiData = wifiRes?.results || wifiRes
    
    if (wifiData && Array.isArray(wifiData)) {
      wifiClients = wifiData.map((client: any) => ({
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

    // Process FortiSwitch data - FortiOS 7.x format
    // Response: { results: [{ "switch-id": "name", "ports": [...], ... }] }
    let switchClients: DashboardData['switchClients'] = []
    const switchData = switchRes?.results
    
    if (switchData && Array.isArray(switchData)) {
      for (const sw of switchData) {
        const switchName = sw['switch-id'] || sw.name || 'Unknown'
        const switchSerial = sw.serial || ''
        const switchStatus = sw.status || 'Unknown'
        
        // Get ports with status=up that aren't fortilink/ISL ports
        const ports = sw.ports || []
        if (Array.isArray(ports)) {
          for (const port of ports) {
            // Only show ports that are up and not FortiLink/ISL connections
            const isUp = port.status === 'up'
            const isFortilink = port.fortilink_port === true
            const isISL = port.isl_peer_device_name && port.isl_peer_device_name !== ''
            
            if (isUp && !isFortilink && !isISL) {
              switchClients.push({
                mac: '', // MAC not available in this endpoint
                ip: '', // IP not available in this endpoint
                hostname: `Port ${port.interface}`,
                switch_name: switchName,
                port: port.interface || '',
                vlan: typeof port.vlan === 'string' ? port.vlan : String(port.vlan || 0),
                status: `${port.speed || 0} Mbps`,
              })
            }
          }
        }
      }
    }

    // Process top devices from FortiView
    let topDevices: DashboardData['topDevices'] = []
    const fortiviewData = fortiviewRes?.results?.details
    
    if (fortiviewData && Array.isArray(fortiviewData)) {
      topDevices = fortiviewData.map((device: any) => ({
        ip: device.srcaddr || 'unknown',
        mac: device.srcmac || undefined,
        hostname: undefined, // Would need to resolve from DHCP leases
        sentBytes: device.sentbyte || 0,
        rcvdBytes: device.rcvdbyte || 0,
        sessions: device.sessions || 0,
        txBandwidth: device.tx_bandwidth || 0,
        rxBandwidth: device.rx_bandwidth || 0,
      }))
    }

    // Process security status from license info
    let security: DashboardData['security'] = null
    const licenseData = licenseRes?.results
    
    if (licenseData) {
      security = {
        ipsEnabled: licenseData.ips?.status === 'licensed' || licenseData.ips?.status === 'valid',
        avEnabled: licenseData.antivirus?.status === 'licensed' || licenseData.antivirus?.status === 'valid',
        webFilterEnabled: licenseData.web_filtering?.status === 'licensed' || licenseData.webfilter?.status === 'licensed',
        appControlEnabled: licenseData.appctrl?.status === 'licensed' || licenseData.application_control?.status === 'licensed',
        threatsBlocked: 0, // Would need to query threat logs
        intrusionsDetected: 0,
        malwareBlocked: 0,
        sitesBlocked: 0,
      }
    }

    // Recent threats - placeholder for now (would need to query threat logs)
    const recentThreats: DashboardData['recentThreats'] = []

    // Process top applications
    let topApplications: DashboardData['topApplications'] = []
    const appsData = appsRes?.results?.details
    
    if (appsData && Array.isArray(appsData)) {
      // Known app ID to name mapping (common apps)
      const appNames: Record<number, { name: string; category: string }> = {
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
        56688: { name: 'Teams', category: 'Business' },
        15816: { name: 'Google Services', category: 'Cloud' },
        15817: { name: 'Google', category: 'Cloud' },
        15832: { name: 'Google Play', category: 'Cloud' },
        41468: { name: 'Google.Accounts', category: 'Cloud' },
        45300: { name: 'Facebook', category: 'Social' },
        43714: { name: 'Twitter/X', category: 'Social' },
        41475: { name: 'Instagram', category: 'Social' },
      }
      
      // Aggregate apps from all entries
      const appTotals: Record<number, { sent: number; rcvd: number; sessions: number }> = {}
      
      for (const entry of appsData) {
        const apps = entry.apps || []
        const entrySent = entry.sentbyte || 0
        const entryRcvd = entry.rcvdbyte || 0
        const entrySessions = entry.sessions || 0
        
        for (const app of apps) {
          const appId = app.id
          if (appId && appId !== 0) {
            if (!appTotals[appId]) {
              appTotals[appId] = { sent: 0, rcvd: 0, sessions: 0 }
            }
            // Distribute bytes proportionally by app count
            const proportion = (app.count || 1) / apps.length
            appTotals[appId].sent += entrySent * proportion
            appTotals[appId].rcvd += entryRcvd * proportion
            appTotals[appId].sessions += entrySessions
          }
        }
      }
      
      // Convert to array and sort
      topApplications = Object.entries(appTotals)
        .map(([id, totals]) => {
          const appId = parseInt(id)
          const appInfo = appNames[appId] || { name: `App ${appId}`, category: 'Unknown' }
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

    // ============================================
    // MODULAR FEATURES PROCESSING
    // ============================================

    // Feature 1: DHCP Leases - for hostname resolution
    let dhcpLeases: DashboardData['dhcpLeases'] = []
    const dhcpData = dhcpRes?.results
    
    if (dhcpData && Array.isArray(dhcpData)) {
      // FortiOS 7.x format: flat array of leases with interface on each lease
      for (const lease of dhcpData) {
        dhcpLeases.push({
          ip: lease.ip || '',
          mac: lease.mac || '',
          hostname: lease.hostname || 'Unknown',
          interface: lease.interface || 'unknown',
          expiry: lease.expire_time || 0,
          status: lease.reserved ? 'reserved' : (lease.status === 'leased' ? 'leased' : 'expired'),
        })
      }
    }
    // Use DHCP to resolve hostnames in topDevices
    if (dhcpLeases.length > 0) {
      const ipToHostname = new Map(dhcpLeases.map(l => [l.ip, l.hostname]))
      topDevices = topDevices.map(device => ({
        ...device,
        hostname: ipToHostname.get(device.ip) || device.hostname,
      }))
    }

    // Feature 2: Security Logs (IPS, Virus, WebFilter)
    let securityLogs: DashboardData['securityLogs'] = []
    // Process IPS logs
    const ipsLogs = ipsLogRes?.results || []
    for (const log of ipsLogs.slice(0, 10)) {
      securityLogs.push({
        timestamp: log.date ? `${log.date} ${log.time || ''}` : new Date().toISOString(),
        type: 'ips',
        severity: mapSeverity(log.severity || log.crlevel || 'medium'),
        srcIp: log.srcip || '',
        dstIp: log.dstip || '',
        srcPort: log.srcport,
        dstPort: log.dstport,
        action: log.action || 'detected',
        message: log.attack || log.msg || 'IPS event',
        attack: log.attack,
      })
    }
    // Process Virus logs
    const virusLogs = virusLogRes?.results || []
    for (const log of virusLogs.slice(0, 10)) {
      securityLogs.push({
        timestamp: log.date ? `${log.date} ${log.time || ''}` : new Date().toISOString(),
        type: 'virus',
        severity: 'high',
        srcIp: log.srcip || '',
        dstIp: log.dstip || '',
        action: log.action || 'blocked',
        message: log.virus || log.msg || 'Malware detected',
        virus: log.virus,
      })
    }
    // Process WebFilter logs
    const webfilterLogs = webfilterLogRes?.results || []
    for (const log of webfilterLogs.slice(0, 10)) {
      securityLogs.push({
        timestamp: log.date ? `${log.date} ${log.time || ''}` : new Date().toISOString(),
        type: 'webfilter',
        severity: mapSeverity(log.crlevel || 'low'),
        srcIp: log.srcip || '',
        dstIp: log.dstip || '',
        action: log.action || 'blocked',
        message: log.msg || `Blocked: ${log.url || 'Unknown URL'}`,
        url: log.url,
        category: log.catdesc || log.cat,
        hostname: log.hostname,
        user: log.user,
      })
    }
    // Sort by timestamp descending, limit to 20
    securityLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    securityLogs = securityLogs.slice(0, 20)

    // Feature 3: VPN Status
    let vpnStatus: DashboardData['vpnStatus'] = {
      ipsecTunnels: [],
      sslvpnUsers: [],
      sslvpnStats: { activeUsers: 0, maxUsers: 0, activeTunnels: 0 },
    }
    // Process IPsec tunnels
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
    // Process SSL VPN users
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

    // Feature 4: Sessions Summary
    let sessionsSummary: DashboardData['sessionsSummary'] = {
      totalSessions: 0,
      activeConnections: 0,
      tcpSessions: 0,
      udpSessions: 0,
      icmpSessions: 0,
      topPolicies: [],
    }
    // Get session counts from resource/usage?resource=session
    // FortiOS 7.x returns: { results: { session: { current: N, ... } } }
    if (sessionRes?.results) {
      const sessionData = sessionRes.results.session || sessionRes.results
      if (Array.isArray(sessionData)) {
        // Sometimes it's an array with session objects
        sessionsSummary.totalSessions = sessionData[0]?.current || sessionData[0]?.used || 0
      } else if (typeof sessionData === 'object') {
        sessionsSummary.totalSessions = sessionData.current || sessionData.used || sessionData.total || 0
      }
    }
    // Fallback: try to get session count from policy active_sessions sum
    if (sessionsSummary.totalSessions === 0 && policyRes?.results) {
      const policyResults = policyRes.results || []
      if (Array.isArray(policyResults)) {
        const totalFromPolicies = policyResults.reduce((sum: number, p: any) => sum + (p.active_sessions || 0), 0)
        if (totalFromPolicies > 0) {
          sessionsSummary.totalSessions = totalFromPolicies
        }
      }
    }
    // Process policy hit counts
    const policyData = policyRes?.results || []
    if (Array.isArray(policyData)) {
      sessionsSummary.topPolicies = policyData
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

    // Feature 5: Hardware Sensors
    let hardwareStatus: DashboardData['hardwareStatus'] = {
      sensors: [],
      fanSpeeds: [],
      powerSupplies: [],
    }
    const sensorData = sensorRes?.results
    if (sensorData) {
      // Temperature sensors
      if (sensorData.temp_sensors && Array.isArray(sensorData.temp_sensors)) {
        for (const sensor of sensorData.temp_sensors) {
          hardwareStatus.sensors.push({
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
      }
      // Fan sensors
      if (sensorData.fan_sensors && Array.isArray(sensorData.fan_sensors)) {
        for (const fan of sensorData.fan_sensors) {
          hardwareStatus.fanSpeeds.push({
            name: fan.name || 'Fan',
            rpm: fan.value || 0,
            status: fan.alarm ? 'warning' : 'normal',
          })
        }
      }
      // Voltage sensors (as additional sensors)
      if (sensorData.voltage_sensors && Array.isArray(sensorData.voltage_sensors)) {
        for (const voltage of sensorData.voltage_sensors) {
          hardwareStatus.sensors.push({
            name: voltage.name || 'Voltage',
            value: voltage.value || 0,
            unit: 'V',
            status: voltage.alarm ? 'warning' : 'normal',
          })
        }
      }
      // Power status
      if (sensorData.psu_sensors && Array.isArray(sensorData.psu_sensors)) {
        for (const psu of sensorData.psu_sensors) {
          hardwareStatus.powerSupplies.push({
            name: psu.name || 'PSU',
            status: psu.status || (psu.alarm ? 'warning' : 'normal'),
            watts: psu.value,
          })
        }
      }
    }

    // ============================================
    // END MODULAR FEATURES PROCESSING
    // ============================================

    const data: DashboardData = {
      system,
      interfaces,
      sdwan,
      wifiClients,
      switchClients,
      topDevices,
      topApplications,
      security,
      recentThreats,
      // MODULAR FEATURES - Comment out any line to disable that feature
      dhcpLeases,
      securityLogs,
      vpnStatus,
      sessionsSummary,
      hardwareStatus,
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error('Error fetching FortiGate data:', error)
    return NextResponse.json(
      { error: 'Failed to fetch FortiGate data', details: String(error) },
      { status: 500 }
    )
  }
}
