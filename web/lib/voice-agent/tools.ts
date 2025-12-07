import { FunctionDeclaration, Type } from '@google/genai';
import type { 
  DashboardData, 
  TrendData,
  TimeRange, 
  SystemStatus, 
  SDWanHealth, 
  InterfaceStats,
  WifiClient,
  SwitchClient,
  SecurityStats,
  ThreatEvent,
  TopDevice,
  TopApplication,
  BandwidthRecord
} from '@/lib/types';

/**
 * Tool declarations for the voice agent to query FortiGate dashboard data
 */
export const voiceAgentTools: FunctionDeclaration[] = [
  {
    name: 'get_system_status',
    description: 'Get the current FortiGate system status including CPU usage, memory usage, disk usage, uptime, hostname, and firmware version. Use this when the user asks about system health, resource usage, or general status.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_sdwan_health',
    description: 'Get SD-WAN health metrics for all WAN interfaces including latency (in milliseconds), jitter, packet loss percentage, and connection status. Use this when the user asks about internet connection quality, WAN performance, or SD-WAN status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        interface_name: {
          type: Type.STRING,
          description: 'Optional: Filter by specific interface name (e.g., "FiberInternet", "Starlink", "SpectrumInternet")',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_bandwidth_stats',
    description: 'Get current bandwidth/throughput statistics for network interfaces. Use this when the user asks about network speed, data transfer rates, or bandwidth usage.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        interface_name: {
          type: Type.STRING,
          description: 'Optional: Filter by specific interface name',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_current_speeds',
    description: 'Get the current download and upload speeds from the network bandwidth chart. Use this when the user asks about current internet speed, how fast the connection is, download speed, or upload speed.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_client_count',
    description: 'Get the count of connected clients - both WiFi clients and devices connected to the switch. Use this when the user asks how many devices are connected to the network.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_wifi_clients',
    description: 'Get detailed information about connected WiFi clients including their IP address, hostname, signal strength, and which SSID they are connected to. Use this when the user asks about WiFi devices or wireless connections.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        ssid: {
          type: Type.STRING,
          description: 'Optional: Filter by specific SSID/network name',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_switch_clients',
    description: 'Get detailed information about devices connected to the FortiSwitch via ethernet cables, including port information and VLAN assignment. Use this when the user asks about wired/ethernet connected devices.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_security_stats',
    description: 'Get security statistics including threats blocked, intrusions detected, malware blocked, and sites blocked. Also reports on which security features are enabled (IPS, antivirus, web filter, app control). Use this when the user asks about security, threats, or protection status.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_recent_threats',
    description: 'Get recent security threat events including the type, severity, source/destination IPs, and action taken. Use this when the user asks about recent attacks, blocked threats, or security incidents.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        severity: {
          type: Type.STRING,
          description: 'Optional: Filter by severity level (critical, high, medium, low, info)',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_top_devices',
    description: 'Get the top devices by bandwidth consumption, showing which devices are using the most network resources. Use this when the user asks about bandwidth hogs or which devices are using the most data.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.NUMBER,
          description: 'Optional: Number of top devices to return (default: 5)',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_top_applications',
    description: 'Get the top applications by bandwidth usage, showing which apps and services are consuming the most bandwidth. Use this when the user asks about what applications are using the network.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.NUMBER,
          description: 'Optional: Number of top applications to return (default: 5)',
        },
      },
      required: [],
    },
  },
  {
    name: 'change_time_range',
    description: 'Change the dashboard time range for historical charts. Use this when the user wants to see data from a different time period.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        range: {
          type: Type.STRING,
          description: 'Time range to display. Options: "1h" (last hour), "6h" (last 6 hours), "24h" (last 24 hours), "7d" (last 7 days), "30d" (last 30 days)',
        },
      },
      required: ['range'],
    },
  },
  {
    name: 'refresh_dashboard',
    description: 'Refresh all dashboard data immediately. Use this when the user asks to refresh or update the display.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
];

/**
 * Format bytes to human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Format uptime seconds to human-readable string
 */
function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days !== 1 ? 's' : ''}`);
  if (hours > 0) parts.push(`${hours} hour${hours !== 1 ? 's' : ''}`);
  if (minutes > 0) parts.push(`${minutes} minute${minutes !== 1 ? 's' : ''}`);
  
  return parts.join(', ') || 'less than a minute';
}

/**
 * Format bytes per second to human-readable speed (converts to bits)
 */
function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec === 0) return '0 bps';
  const bitsPerSec = bytesPerSec * 8; // Convert bytes to bits (same as BandwidthChart)
  const k = 1000;
  const sizes = ['bps', 'Kbps', 'Mbps', 'Gbps'];
  const i = Math.floor(Math.log(bitsPerSec) / Math.log(k));
  return parseFloat((bitsPerSec / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Tool handler type for dashboard actions
 */
export interface ToolHandlers {
  getDashboardData: () => DashboardData | null;
  getTrendData: () => TrendData | null;
  changeTimeRange: (range: TimeRange) => void;
  refreshDashboard: () => void;
}

/**
 * Execute a tool call with the given handlers
 */
export function executeToolCall(
  toolName: string,
  args: Record<string, unknown>,
  handlers: ToolHandlers
): Record<string, unknown> {
  const data = handlers.getDashboardData();

  switch (toolName) {
    case 'get_system_status': {
      if (!data?.system) {
        return { error: 'System status not available' };
      }
      const sys = data.system;
      return {
        hostname: sys.hostname,
        version: sys.version,
        serial: sys.serial,
        uptime: formatUptime(sys.uptime),
        uptimeSeconds: sys.uptime,
        cpuUsage: `${sys.cpu_usage}%`,
        memoryUsage: `${sys.memory_usage}%`,
        diskUsage: `${sys.disk_usage}%`,
        summary: `${sys.hostname} is running FortiOS ${sys.version}, uptime ${formatUptime(sys.uptime)}. CPU at ${sys.cpu_usage}%, memory at ${sys.memory_usage}%, disk at ${sys.disk_usage}%.`,
      };
    }

    case 'get_sdwan_health': {
      if (!data?.sdwan || data.sdwan.length === 0) {
        return { error: 'SD-WAN health data not available' };
      }
      
      let sdwanData = data.sdwan;
      const interfaceName = args.interface_name as string | undefined;
      
      if (interfaceName) {
        sdwanData = sdwanData.filter(s => 
          s.interface.toLowerCase().includes(interfaceName.toLowerCase())
        );
      }
      
      const results = sdwanData.map(s => ({
        interface: s.interface,
        status: s.status,
        latency: `${s.latency.toFixed(1)}ms`,
        jitter: `${s.jitter.toFixed(1)}ms`,
        packetLoss: `${s.packet_loss.toFixed(1)}%`,
        slaTargetsMet: s.sla_targets_met,
      }));
      
      const summary = sdwanData.map(s => 
        `${s.interface}: ${s.status}, latency ${s.latency.toFixed(1)}ms, packet loss ${s.packet_loss.toFixed(1)}%`
      ).join('. ');
      
      return { interfaces: results, summary };
    }

    case 'get_bandwidth_stats': {
      if (!data?.interfaces || data.interfaces.length === 0) {
        return { error: 'Interface data not available' };
      }
      
      let interfaces = data.interfaces;
      const interfaceName = args.interface_name as string | undefined;
      
      if (interfaceName) {
        interfaces = interfaces.filter(i => 
          i.name.toLowerCase().includes(interfaceName.toLowerCase())
        );
      }
      
      // Filter to WAN interfaces for summary
      const wanInterfaces = ['FiberInternet', 'SpectrumInternet', 'Starlink'];
      const wanData = interfaces.filter(i => wanInterfaces.includes(i.name));
      
      const results = (interfaceName ? interfaces : wanData).map(i => ({
        interface: i.name,
        status: i.status,
        txBytes: formatBytes(i.tx_bytes),
        rxBytes: formatBytes(i.rx_bytes),
        txPackets: i.tx_packets,
        rxPackets: i.rx_packets,
      }));
      
      return { 
        interfaces: results,
        summary: `${results.length} interface${results.length !== 1 ? 's' : ''} reporting bandwidth data.`,
      };
    }

    case 'get_client_count': {
      const wifiCount = data?.wifiClients?.length || 0;
      const switchCount = data?.switchClients?.length || 0;
      const total = wifiCount + switchCount;
      
      return {
        wifiClients: wifiCount,
        switchClients: switchCount,
        total,
        summary: `There are ${total} devices connected: ${wifiCount} via WiFi and ${switchCount} via ethernet switch.`,
      };
    }

    case 'get_wifi_clients': {
      if (!data?.wifiClients || data.wifiClients.length === 0) {
        return { clients: [], summary: 'No WiFi clients currently connected.' };
      }
      
      let clients = data.wifiClients;
      const ssid = args.ssid as string | undefined;
      
      if (ssid) {
        clients = clients.filter(c => 
          c.ssid.toLowerCase().includes(ssid.toLowerCase())
        );
      }
      
      const results = clients.map(c => ({
        hostname: c.hostname || 'Unknown',
        ip: c.ip,
        mac: c.mac,
        ssid: c.ssid,
        signalStrength: `${c.signal} dBm`,
        channel: c.channel,
      }));
      
      return {
        clients: results,
        count: results.length,
        summary: `${results.length} WiFi client${results.length !== 1 ? 's' : ''} connected${ssid ? ` to ${ssid}` : ''}.`,
      };
    }

    case 'get_switch_clients': {
      if (!data?.switchClients || data.switchClients.length === 0) {
        return { clients: [], summary: 'No switch clients currently connected.' };
      }
      
      const results = data.switchClients.map(c => ({
        hostname: c.hostname || 'Unknown',
        ip: c.ip,
        mac: c.mac,
        switchName: c.switch_name,
        port: c.port,
        vlan: c.vlan,
        status: c.status,
      }));
      
      return {
        clients: results,
        count: results.length,
        summary: `${results.length} device${results.length !== 1 ? 's' : ''} connected via ethernet switch.`,
      };
    }

    case 'get_security_stats': {
      if (!data?.security) {
        return { 
          error: 'Security statistics not available',
          summary: 'Security data is not currently available from the firewall.',
        };
      }
      
      const sec = data.security;
      const features: string[] = [];
      if (sec.ipsEnabled) features.push('IPS');
      if (sec.avEnabled) features.push('Antivirus');
      if (sec.webFilterEnabled) features.push('Web Filter');
      if (sec.appControlEnabled) features.push('App Control');
      
      return {
        enabledFeatures: features,
        threatsBlocked: sec.threatsBlocked,
        intrusionsDetected: sec.intrusionsDetected,
        malwareBlocked: sec.malwareBlocked,
        sitesBlocked: sec.sitesBlocked,
        summary: `Security features enabled: ${features.join(', ')}. ${sec.threatsBlocked} threats blocked, ${sec.intrusionsDetected} intrusions detected, ${sec.malwareBlocked} malware blocked.`,
      };
    }

    case 'get_recent_threats': {
      if (!data?.recentThreats || data.recentThreats.length === 0) {
        return { threats: [], summary: 'No recent threat events recorded.' };
      }
      
      let threats = data.recentThreats;
      const severity = args.severity as string | undefined;
      
      if (severity) {
        threats = threats.filter(t => t.severity === severity);
      }
      
      const results = threats.slice(0, 10).map(t => ({
        timestamp: t.timestamp,
        type: t.type,
        severity: t.severity,
        sourceIp: t.srcIp,
        destinationIp: t.dstIp,
        action: t.action,
        details: t.details,
      }));
      
      return {
        threats: results,
        count: results.length,
        summary: `${results.length} recent threat event${results.length !== 1 ? 's' : ''}${severity ? ` with ${severity} severity` : ''}.`,
      };
    }

    case 'get_top_devices': {
      if (!data?.topDevices || data.topDevices.length === 0) {
        return { devices: [], summary: 'No top device data available.' };
      }
      
      const limit = (args.limit as number) || 5;
      const results = data.topDevices.slice(0, limit).map((d, i) => ({
        rank: i + 1,
        hostname: d.hostname || 'Unknown',
        ip: d.ip,
        totalBytes: formatBytes(d.sentBytes + d.rcvdBytes),
        sent: formatBytes(d.sentBytes),
        received: formatBytes(d.rcvdBytes),
        sessions: d.sessions,
      }));
      
      const topDevice = results[0];
      return {
        devices: results,
        summary: `Top bandwidth user is ${topDevice?.hostname || topDevice?.ip} with ${topDevice?.totalBytes} transferred.`,
      };
    }

    case 'get_top_applications': {
      if (!data?.topApplications || data.topApplications.length === 0) {
        return { applications: [], summary: 'No application data available.' };
      }
      
      const limit = (args.limit as number) || 5;
      const results = data.topApplications.slice(0, limit).map((a, i) => ({
        rank: i + 1,
        name: a.name,
        category: a.category,
        totalBytes: formatBytes(a.sentBytes + a.rcvdBytes),
        sessions: a.sessions,
      }));
      
      const topApp = results[0];
      return {
        applications: results,
        summary: `Top application by bandwidth is ${topApp?.name} with ${topApp?.totalBytes} transferred.`,
      };
    }

    case 'change_time_range': {
      const range = args.range as TimeRange;
      const validRanges: TimeRange[] = ['1h', '6h', '24h', '7d', '30d'];
      
      if (!validRanges.includes(range)) {
        return { 
          error: `Invalid time range. Valid options: ${validRanges.join(', ')}`,
          success: false,
        };
      }
      
      handlers.changeTimeRange(range);
      
      const rangeLabels: Record<TimeRange, string> = {
        '1h': 'last hour',
        '6h': 'last 6 hours',
        '24h': 'last 24 hours',
        '7d': 'last 7 days',
        '30d': 'last 30 days',
      };
      
      return {
        success: true,
        newRange: range,
        summary: `Dashboard time range changed to ${rangeLabels[range]}.`,
      };
    }

    case 'refresh_dashboard': {
      handlers.refreshDashboard();
      return {
        success: true,
        summary: 'Dashboard data is being refreshed.',
      };
    }

    case 'get_current_speeds': {
      const trendData = handlers.getTrendData();
      
      if (!trendData?.bandwidth || trendData.bandwidth.length === 0) {
        return { 
          error: 'Bandwidth speed data not available yet',
          summary: 'No bandwidth history data available. The collector may still be gathering data.',
        };
      }
      
      // SD-WAN interfaces to aggregate (same as BandwidthChart)
      const SDWAN_INTERFACES = ['FiberInternet', 'SpectrumInternet', 'Starlink'];
      
      // Filter to only SD-WAN interfaces
      const sdwanRecords = trendData.bandwidth.filter(r => SDWAN_INTERFACES.includes(r.interface));
      
      if (sdwanRecords.length === 0) {
        return { 
          error: 'No SD-WAN bandwidth data available',
          summary: 'No bandwidth data available for WAN interfaces.',
        };
      }
      
      // Group by timestamp and sum rates across interfaces (same logic as BandwidthChart)
      const grouped = sdwanRecords.reduce((acc, record) => {
        const ts = record.timestamp;
        if (!acc[ts]) {
          acc[ts] = { timestamp: ts, rx_rate: 0, tx_rate: 0 };
        }
        acc[ts].rx_rate += record.rx_rate;
        acc[ts].tx_rate += record.tx_rate;
        return acc;
      }, {} as Record<string, { timestamp: string; rx_rate: number; tx_rate: number }>);
      
      // Sort by timestamp and get aggregated data points
      const aggregatedData = Object.values(grouped).sort((a, b) => 
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      
      // Get recent records for averages and peaks
      const recentRecords = aggregatedData.slice(-10);
      
      let totalDownload = 0;
      let totalUpload = 0;
      let maxDownload = 0;
      let maxUpload = 0;
      
      recentRecords.forEach(record => {
        totalDownload += record.rx_rate;
        totalUpload += record.tx_rate;
        maxDownload = Math.max(maxDownload, record.rx_rate);
        maxUpload = Math.max(maxUpload, record.tx_rate);
      });
      
      const avgDownload = recentRecords.length > 0 ? totalDownload / recentRecords.length : 0;
      const avgUpload = recentRecords.length > 0 ? totalUpload / recentRecords.length : 0;
      
      // Get the most recent aggregated record for "current" speed (matches chart header)
      const latestRecord = aggregatedData[aggregatedData.length - 1];
      const currentDownload = latestRecord?.rx_rate || 0;
      const currentUpload = latestRecord?.tx_rate || 0;
      
      return {
        currentDownloadSpeed: formatSpeed(currentDownload),
        currentUploadSpeed: formatSpeed(currentUpload),
        averageDownloadSpeed: formatSpeed(avgDownload),
        averageUploadSpeed: formatSpeed(avgUpload),
        peakDownloadSpeed: formatSpeed(maxDownload),
        peakUploadSpeed: formatSpeed(maxUpload),
        currentDownloadBps: currentDownload,
        currentUploadBps: currentUpload,
        summary: `Current combined speed across all WAN connections: ${formatSpeed(currentDownload)} download, ${formatSpeed(currentUpload)} upload. Recent peak: ${formatSpeed(maxDownload)} download, ${formatSpeed(maxUpload)} upload.`,
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

