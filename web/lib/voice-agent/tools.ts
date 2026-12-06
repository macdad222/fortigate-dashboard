import { ToolDeclaration } from './base-types';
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
import { TIME_RANGES } from '@/lib/types';
import type { AnalyticsReportName, AnalyticsResponse } from '@/lib/types';
import { formatBytes, formatDuration, formatNumber } from '@/lib/format';

/**
 * Tools that read the live dashboard data already loaded in the browser
 */
const liveDashboardTools: ToolDeclaration[] = [
  {
    name: 'get_system_status',
    description: 'Get the current FortiGate system status including CPU usage, memory usage, disk usage, uptime, hostname, and firmware version. Use this when the user asks about system health, resource usage, or general status.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_sdwan_health',
    description: 'Get SD-WAN health metrics for all WAN interfaces including latency (in milliseconds), jitter, packet loss percentage, and connection status. Use this when the user asks about internet connection quality, WAN performance, or SD-WAN status.',
    parameters: {
      type: 'object',
      properties: {
        interface_name: {
          type: 'string',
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
      type: 'object',
      properties: {
        interface_name: {
          type: 'string',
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
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_client_count',
    description: 'Get the count of connected clients - both WiFi clients and devices connected to the switch. Use this when the user asks how many devices are connected to the network.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_wifi_clients',
    description: 'Get detailed information about connected WiFi clients including their IP address, hostname, signal strength, and which SSID they are connected to. Use this when the user asks about WiFi devices or wireless connections.',
    parameters: {
      type: 'object',
      properties: {
        ssid: {
          type: 'string',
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
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_security_stats',
    description: 'Get security statistics including threats blocked, intrusions detected, malware blocked, and sites blocked. Also reports on which security features are enabled (IPS, antivirus, web filter, app control). Use this when the user asks about security, threats, or protection status.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_recent_threats',
    description: 'Get recent security threat events including the type, severity, source/destination IPs, and action taken. Use this when the user asks about recent attacks, blocked threats, or security incidents.',
    parameters: {
      type: 'object',
      properties: {
        severity: {
          type: 'string',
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
      type: 'object',
      properties: {
        limit: {
          type: 'number',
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
      type: 'object',
      properties: {
        limit: {
          type: 'number',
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
      type: 'object',
      properties: {
        range: {
          type: 'string',
          description: 'Time range to display. Options: "1h" (last hour), "6h" (last 6 hours), "24h" (last 24 hours), "7d" (last 7 days), "30d" (last 30 days), "90d" (last 90 days)',
        },
      },
      required: ['range'],
    },
  },
  {
    name: 'refresh_dashboard',
    description: 'Refresh all dashboard data immediately. Use this when the user asks to refresh or update the display.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
];

const historyRangeParameter = {
  type: 'string' as const,
  description: 'Time window to analyze. Defaults to "24h".',
  enum: [...TIME_RANGES],
};

/**
 * Tools that query the historical metrics database through /api/analytics
 */
const historicalTools: ToolDeclaration[] = [
  {
    name: 'get_wan_sla_report',
    description: 'Get historical reliability for each WAN connection over a time window: uptime percentage, median and 95th percentile latency, jitter, packet loss, time spent out of SLA, and data downloaded/uploaded. Use this for questions about how reliable or fast a connection has been over hours, days or weeks (e.g. "how was Starlink this week?").',
    parameters: {
      type: 'object',
      properties: {
        range: historyRangeParameter,
        interface_name: {
          type: 'string',
          description: 'Optional: Only report this WAN connection (e.g., "Starlink")',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_historical_top_devices',
    description: 'Get the devices that used the most bandwidth over a past time window, with how often each was active. Use this for questions like "who used the most data today?" or "which device was busiest this week?". For right-now usage use get_top_devices instead.',
    parameters: {
      type: 'object',
      properties: {
        range: historyRangeParameter,
        limit: {
          type: 'number',
          description: 'Optional: Number of devices to return (default: 5)',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_new_devices',
    description: 'List devices that joined the network for the first time within a time window, with hostname, IP, MAC and how they connected. Use this when the user asks about new, unknown or unfamiliar devices.',
    parameters: {
      type: 'object',
      properties: {
        range: historyRangeParameter,
      },
      required: [],
    },
  },
];

/**
 * Provider-agnostic tool declarations for the voice agent to query FortiGate dashboard data
 */
export const voiceAgentTools: ToolDeclaration[] = [
  ...liveDashboardTools.map(tool => ({ ...tool, behavior: 'BLOCKING' as const })),
  ...historicalTools.map(tool => ({ ...tool, behavior: 'NON_BLOCKING' as const })),
];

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

function rangeArg(args: Record<string, unknown>): TimeRange {
  const range = args.range as TimeRange | undefined;
  return range && TIME_RANGES.includes(range) ? range : '24h';
}

async function fetchAnalytics<R extends AnalyticsReportName>(
  report: R,
  range: TimeRange,
  limit?: number
): Promise<AnalyticsResponse<R>> {
  const params = new URLSearchParams({ report, range });
  if (limit) params.set('limit', String(limit));
  const response = await fetch(`/api/analytics?${params}`);
  if (!response.ok) {
    throw new Error(`Analytics request failed with status ${response.status}`);
  }
  return response.json();
}

async function executeHistoricalToolCall(
  toolName: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  const range = rangeArg(args);

  switch (toolName) {
    case 'get_wan_sla_report': {
      const { data } = await fetchAnalytics('wan-sla', range);
      const interfaceName = (args.interface_name as string | undefined)?.toLowerCase();
      const rows = interfaceName
        ? data.filter(row => row.interface.toLowerCase().includes(interfaceName))
        : data;
      if (rows.length === 0) {
        return { range, interfaces: [], summary: `No SD-WAN history recorded for the ${range} window.` };
      }
      const interfaces = rows.map(row => ({
        interface: row.interface,
        uptime: `${formatNumber(row.uptimePct, 2)}%`,
        medianLatency: `${formatNumber(row.p50LatencyMs)}ms`,
        p95Latency: `${formatNumber(row.p95LatencyMs)}ms`,
        averageJitter: `${formatNumber(row.avgJitterMs)}ms`,
        averagePacketLoss: `${formatNumber(row.avgPacketLossPct, 2)}%`,
        timeOutOfSla: formatDuration(row.outOfSlaMinutes),
        downloaded: formatBytes(row.downloadBytes),
        uploaded: formatBytes(row.uploadBytes),
      }));
      return {
        range,
        interfaces,
        summary: interfaces
          .map(i => `${i.interface}: ${i.uptime} uptime, median latency ${i.medianLatency} (95th percentile ${i.p95Latency}), ${i.averagePacketLoss} average loss, out of SLA for ${i.timeOutOfSla}`)
          .join('. '),
      };
    }

    case 'get_historical_top_devices': {
      const limit = Math.min(20, Math.max(1, Number(args.limit) || 5));
      const { data } = await fetchAnalytics('top-devices', range, limit);
      if (data.length === 0) {
        return { range, devices: [], summary: `No device traffic recorded for the ${range} window.` };
      }
      const devices = data.map((device, index) => ({
        rank: index + 1,
        hostname: device.hostname || 'Unknown',
        ip: device.ip,
        averageActiveTraffic: formatBytes(device.avgSentBytes + device.avgRcvdBytes),
        activeShareOfTime: `${formatNumber(device.presencePct, 0)}%`,
      }));
      const top = devices[0];
      return {
        range,
        devices,
        note: 'Traffic is the average volume of each device\'s active sessions per poll, not a byte-exact total.',
        summary: `Busiest device over the ${range} window was ${top.hostname} (${top.ip}), active in ${top.activeShareOfTime} of polls.`,
      };
    }

    case 'get_new_devices': {
      const { data } = await fetchAnalytics('new-devices', range);
      if (data.length === 0) {
        return { range, devices: [], summary: `No new devices joined the network in the ${range} window.` };
      }
      const devices = data.map(device => ({
        hostname: device.hostname || 'Unknown',
        ip: device.ip,
        mac: device.mac,
        connectedVia: device.source === 'switch' ? `switch port ${device.port}` : device.ssid ? `WiFi (${device.ssid})` : device.source,
        firstSeen: device.firstSeen,
      }));
      return {
        range,
        devices,
        count: devices.length,
        summary: `${devices.length} new device${devices.length !== 1 ? 's' : ''} joined in the ${range} window: ${devices.slice(0, 5).map(d => d.hostname).join(', ')}.`,
      };
    }

    default:
      return null;
  }
}

/**
 * Execute a tool call with the given handlers
 */
export async function executeToolCall(
  toolName: string,
  args: Record<string, unknown>,
  handlers: ToolHandlers
): Promise<Record<string, unknown>> {
  const historical = await executeHistoricalToolCall(toolName, args);
  return historical ?? executeLiveToolCall(toolName, args, handlers);
}

function executeLiveToolCall(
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
      if (!TIME_RANGES.includes(range)) {
        return { 
          error: `Invalid time range. Valid options: ${TIME_RANGES.join(', ')}`,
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
        '90d': 'last 90 days',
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

