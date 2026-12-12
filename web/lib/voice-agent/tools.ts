import { ToolDeclaration } from './base-types';
import { TIME_RANGES, type DashboardData, type TimeRange, type AnalyticsReportName,
  type AnalyticsResponse, type ThreatReport, type SystemReport, type WanSlaRow } from '../types'
import { classifyWanHealth, type WanInterval } from '../incidents'
import { INTERFACE_ALIASES } from '../fortigate/aliases'
import { formatBytes, formatDuration, formatNumber } from '../format'
import { lastBriefingEnd } from '../briefing-cursor'
/**
 * Tools that read the live dashboard data already loaded in the browser
 */
const liveDashboardTools: ToolDeclaration[] = [
  {
    name: 'get_current_view',
    description: 'Read the currently selected chart, WAN and time window before answering questions about this view.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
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
    description: 'Observed WAN throughput in bits per second, optionally by interface. Not a speed test.',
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
    description: 'Get current download and upload throughput from the latest valid WAN sample pair, not ISP capacity.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_client_count',
    description: 'Get observed WiFi clients and active switch ports separately, not a unique household device count.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_wifi_clients',
    description: 'Get observed WiFi hostnames, signal and SSID.',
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
    description: 'Get active FortiSwitch ports and VLANs. These do not identify individual wired devices.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_security_stats',
    description: 'Get recorded event dispositions over 24h and reported license flags. Licenses do not establish active protection.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_recent_threats',
    description: 'Get recent recorded security events, including type, severity and reported disposition.',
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

const history = {
  get_wan_sla_report: ['wan-sla', 'WAN probe reliability, loss, latency, coverage and longest incidents.'],
  get_historical_top_devices: ['top-devices', 'Sampled device activity rankings, not byte totals.'],
  get_historical_top_apps: ['top-apps', 'Sampled application rankings over time.'],
  get_new_devices: ['new-devices', 'Newly confirmed identities by first observation, not necessarily new arrivals.'],
  get_system_history: ['system', 'Historical CPU, memory, sessions and sensor temperatures.'],
  get_recorded_events: ['threats', 'Recorded security events and explicit actions, with coverage limitations.'],
  get_briefing: ['briefing', 'What changed? Brief overnight or since the previous briefing.'],
  explain_call_quality: ['quality', 'Compare loss, jitter and concurrent traffic for a call. Correlations only.'],
} as const

export const voiceAgentTools: ToolDeclaration[] = [
  ...liveDashboardTools.map(tool => ({ ...tool, behavior: 'BLOCKING' as const })),
  ...Object.entries(history).map(([name, [, description]]): ToolDeclaration => ({
    name, description, behavior: 'NON_BLOCKING',
    parameters: { type: 'object', required: [], properties: {
      range: { type: 'string', enum: [...TIME_RANGES, 'today', 'yesterday', 'overnight', ...(name === 'get_briefing' ? ['since'] : [])],
        description: 'Omit to use the visible interval. Yesterday means the previous home calendar day.' },
      start: { type: 'string', description: 'Optional ISO start with date and time, home clock unless offset given. Supply end too.' },
      end: { type: 'string', description: 'Exclusive ISO end with date and time.' },
      interface_name: { type: 'string', description: 'Optional WAN name' },
      limit: { type: 'number', description: 'Number of ranked results' },
    } },
  })),
  { name: 'show_evidence', behavior: 'BLOCKING', description: 'Open the last result in Insights. For "the longer one" use incident 1; incidents are longest first.',
    parameters: { type: 'object', required: [], properties: {
      incident: { type: 'number', description: 'One-based incident number, longest first. Omit for entire answer window.' },
    } } },
]

export interface Evidence {
  source: string
  start: string
  end: string
  coverage: string
  href: string
  summary: string
  incidents?: WanInterval[]
  briefing?: boolean
}
export interface ToolHandlers {
  getDashboardData: () => DashboardData | null
  view: { range: TimeRange; start?: string; end?: string; wan?: string; chart: string }
  changeTimeRange: (range: TimeRange) => void
  refreshDashboard: () => void
  show: (href: string) => void
  lastEvidence?: Evidence
}
type Args = Record<string, unknown>
type Result = Args & { summary: string; evidence?: Evidence }

function link(start: string, end: string, chart: string, wan?: string) {
  const params = new URLSearchParams({ start, end, chart })
  if (wan) params.set('wan', wan)
  return `/insights?${params}#${chart}`
}

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error('Report unavailable')
  return response.json()
}

function activity(report: ThreatReport, severity?: unknown) {
  const recent = report.recent.filter(row => !severity || row.severity === severity).slice(0, 10)
    .map(({ timestamp, type, action, severity }) => ({ timestamp, type, action, severity }))
  const total = report.totals.reduce((sum, row) => sum + row.count, 0)
  return { recent, counts: report.counts, totals: report.totals, coverage: report.coverage,
    summary: `${total} recorded events, ${report.counts.blocked} explicitly blocked. Rolling logs can miss events.` }
}

async function historical(name: keyof typeof history, args: Args, handlers: ToolHandlers, wan?: string): Promise<Result> {
  const [report] = history[name]
  const { view } = handlers
  const params = new URLSearchParams()
  if (args.start || args.end) {
    params.set('start', String(args.start))
    params.set('end', String(args.end))
  } else if (!args.range && view.start && view.end && report !== 'briefing') {
    params.set('start', view.start)
    params.set('end', view.end)
  } else {
    const period = String(args.range || (report === 'briefing' ? 'since' : view.range))
    params.set('period', period)
    if (period === 'since') {
      const since = lastBriefingEnd()
      if (since) params.set('since', since)
      else params.set('period', '24h')
    }
  }
  if (wan) params.set('wan', wan)
  if (report === 'briefing' || report === 'quality') {
    params.set('mode', report)
    const info = await read<Evidence & { samples?: unknown[] }>(`/api/monitor?${params}`)
    return { ...info, evidence: { source: report === 'briefing' ? 'DuckDB · WAN probes and inventory' : 'DuckDB · probes and counters',
      briefing: report === 'briefing', start: info.start, end: info.end,
      coverage: info.coverage || `${info.samples?.length ?? 0} matching minutes, limited to five per link`,
      href: info.href, summary: info.summary, incidents: info.incidents } }
  }
  params.set('report', report)
  params.set('limit', String(Math.min(20, Math.max(1, Number(args.limit) || 5))))
  const { data, start, end, coverage } = await read<AnalyticsResponse<AnalyticsReportName>>(`/api/analytics?${params}`)
  const evidence: Evidence = { source: `DuckDB · ${report}`, start, end, coverage,
    href: link(start, end, report, wan), summary: '' }
  let result: Result
  if (report === 'wan-sla') {
    const rows = (data as WanSlaRow[]).filter(row => !wan || row.interface === wan)
    const query = new URLSearchParams({ mode: 'timeline', start, end })
    if (wan) query.set('wan', wan)
    const { intervals } = await read<{ intervals: WanInterval[] }>(`/api/monitor?${query}`)
    evidence.incidents = intervals.filter(i => i.state !== 'unknown').sort((a,b) => b.minutes - a.minutes).slice(0, 10)
    result = { interfaces: rows, summary: rows.map(row =>
      `${row.interface} (${row.healthCheck}): ${formatDuration(row.downMinutes)} down, ${formatDuration(row.degradedMinutes)} degraded, ${formatDuration(row.unknownMinutes)} unknown.`
    ).join(' ') || 'No matching probe observations.' }
  } else if (report === 'threats') {
    result = activity(data as ThreatReport)
    evidence.coverage = String(result.coverage)
  } else if (report === 'system') {
    const { summary, temperatures } = data as SystemReport
    result = { metrics: summary, temperatures, summary: summary.maxCpu == null ? 'CPU history unavailable.'
      : `Peak CPU ${formatNumber(summary.maxCpu)}%, peak memory ${formatNumber(summary.maxMemory)}%.` }
  } else {
    const rows = Array.isArray(data) ? data : []
    const first = rows[0]
    result = { rows: rows.slice(0, 20), summary: report === 'new-devices'
      ? `${rows.length} confirmed devices first observed in this window (up to 200).`
      : first && 'avgSentBytes' in first
        ? `Highest sampled activity: ${'ip' in first ? first.hostname || first.ip : first.name}, ${formatBytes(first.avgSentBytes + first.avgRcvdBytes)} per poll, not total transfer.`
        : 'No matching activity samples.' }
  }
  return { ...result, evidence: { ...evidence, summary: result.summary } }
}

function live(name: string, args: Args, data: DashboardData, wan?: string): Result {
  const limit = Math.max(1, Math.min(15, Number(args.limit) || 5))
  const ok = (key: string) => data.sources?.[key]?.ok === true
  switch (name) {
    case 'get_current_speeds':
    case 'get_bandwidth_stats': {
      const rate = data.throughput
      if (!rate || Date.now() - Date.parse(rate.timestamp) > 90000) return { summary: 'Fresh throughput unavailable.' }
      const links = rate.links.filter(l => !wan || wan === l.name)
      if (!links.length) return { summary: 'No recent valid counter pair for that WAN.' }
      const down = links.reduce((a, b) => a + b.downloadBps, 0)
      const up = links.reduce((a, b) => a + b.uploadBps, 0)
      const missing = wan ? [] : rate.missing
      const seconds = Array.from(new Set(links.map(l => Math.round(l.seconds)))).join(' / ')
      return { links, missing, currentDownloadBps: down, currentUploadBps: up,
        summary: `${formatNumber(down / 1e6)} Mbps down, ${formatNumber(up / 1e6)} Mbps up over ${seconds} seconds. Observed traffic, not capacity.${missing.length ? ` Missing: ${missing.join(', ')}.` : ''}` }
    }
    case 'get_system_status': {
      const sys = data.system
      if (!sys || !ok('resources')) return { summary: 'System metrics unavailable.' }
      const usage = (n: number) => Number.isFinite(n) ? `${n}%` : 'unavailable'
      return { firmware: sys.version, uptimeSeconds: ok('uptime') ? sys.uptime : null,
        summary: `${sys.hostname} running ${sys.version}: CPU ${usage(sys.cpu_usage)}, memory ${usage(sys.memory_usage)}, disk ${usage(sys.disk_usage)}.` }
    }
    case 'get_sdwan_health': {
      const probes = data.sdwan.filter(p => !wan || p.interface === wan).map(p => {
        const state = classifyWanHealth(p)
        return { interface: p.interface, probe: p.name, state, ...(['healthy','degraded'].includes(state)
          ? { lossPct: p.packet_loss, latencyMs: p.latency, jitterMs: p.jitter } : {}) }
      })
      return { probes, summary: probes.map(p => `${p.interface}: ${p.state}${p.lossPct == null ? '' : `, ${p.lossPct}% loss, ${formatNumber(p.latencyMs)} ms latency`}`).join('; ') || 'Probe readings unavailable.' }
    }
    case 'get_client_count':
      return { wifiClients: ok('wifi') ? data.wifiClients.length : null, activePorts: ok('switches') ? data.switchClients.length : null,
        summary: `WiFi client count: ${ok('wifi') ? data.wifiClients.length : 'unavailable'}. Active switch ports: ${ok('switches') ? data.switchClients.length : 'unavailable'}. Ports are not device identities.` }
    case 'get_wifi_clients': {
      if (!ok('wifi')) return { summary: 'WiFi client count unavailable.' }
      const clients = data.wifiClients.filter(c => !args.ssid || c.ssid.toLowerCase().includes(String(args.ssid).toLowerCase()))
      return { clients: clients.map(({ hostname, ssid, signal, channel }) => ({ hostname, ssid, signal, channel })),
        summary: `${clients.length} matching WiFi clients.` }
    }
    case 'get_switch_clients':
      return ok('switches') ? { ports: data.switchClients, summary: `${data.switchClients.length} active ports, not unique devices.` }
        : { summary: 'Switch data unavailable.' }
    case 'get_security_stats':
    case 'get_recent_threats':
      return data.activity ? { ...activity(data.activity, args.severity), licenseFlagsOnly: data.security }
        : { summary: 'Recorded events unavailable. No all-clear can be inferred.' }
    case 'get_top_devices':
    case 'get_top_applications': {
      const apps = name === 'get_top_applications'
      const rows = apps ? data.topApplications : data.topDevices
      const first = rows[0]
      if (!first || !ok(apps ? 'apps' : 'devices')) return { summary: 'FortiView ranking unavailable.' }
      return { rows: rows.slice(0, limit), summary: `Largest sampled active session volume: ${'ip' in first ? first.hostname || first.ip : first.name}, ${formatBytes(first.sentBytes + first.rcvdBytes)}. Not a transfer total.` }
    }
    default: return { summary: 'Unknown tool.' }
  }
}

export async function executeToolCall(name: string, args: Args, handlers: ToolHandlers): Promise<Result> {
  if (name === 'get_current_view') return { view: handlers.view, summary: `Selected chart: ${handlers.view.chart}.` }
  if (name === 'show_evidence') {
    const evidence = handlers.lastEvidence
    const incident = evidence?.incidents?.[Number(args.incident) - 1]
    if (!evidence || (args.incident && !incident)) return { summary: 'No matching interval to show.' }
    handlers.show(incident ? link(incident.start, incident.end, 'wan-sla', incident.interface) : evidence.href)
    return { summary: 'Opened the referenced interval.' }
  }
  if (name === 'change_time_range' && TIME_RANGES.includes(args.range as TimeRange)) {
    handlers.changeTimeRange(args.range as TimeRange)
    return { summary: `Showing ${args.range}.` }
  }
  if (name === 'refresh_dashboard') {
    handlers.refreshDashboard()
    return { summary: 'Refresh requested.' }
  }
  const data = handlers.getDashboardData()
  if (data?.demo) return { summary: 'Demo mode. No live network claims are available.' }
  const filter = String(args.interface_name || handlers.view.wan || '').toLowerCase()
  const wan = Object.values(INTERFACE_ALIASES).find(n => n.toLowerCase().includes(filter))
  if (filter && !wan) return { summary: 'No matching configured WAN.' }
  if (Object.hasOwn(history, name)) return historical(name as keyof typeof history, args, handlers, filter ? wan : undefined)
  if (!data?.collectedAt || !data.system || !(Date.now() - Date.parse(data.collectedAt) <= 90000)) {
    return { summary: 'Live data unavailable or stale. Refresh before drawing conclusions.' }
  }
  const result = live(name, args, data, filter ? wan : undefined)
  const speed = name === 'get_current_speeds' || name === 'get_bandwidth_stats'
  const security = name === 'get_security_stats' || name === 'get_recent_threats'
  const seconds = Math.max(0, ...(data.throughput?.links ?? []).filter(l => !filter || l.name === wan).map(l => l.seconds))
  const end = security && data.activity?.end ? data.activity.end : speed && data.throughput ? data.throughput.timestamp : data.collectedAt
  const start = security && data.activity?.start ? data.activity.start :
    new Date(Date.parse(end) - (security ? 86400000 : speed ? seconds * 1000 : 0)).toISOString()
  const missing = Object.entries(data.sources ?? {}).filter(([, s]) => !s.ok).map(([key]) => key)
  const coverage = missing.length ? `Unavailable: ${missing.join(', ')}` : 'Single snapshot'
  const chart = name === 'get_sdwan_health' ? 'sdwan' : name.includes('client') ? 'clients' : 'bandwidth'
  return { ...result, evidence: { source: security ? 'DuckDB · memory logs' : speed ? 'DuckDB · WAN counters' : 'FortiGate',
    start, end, coverage: String(result.coverage || (speed ? `Valid pairs: ${data.throughput?.links.length ?? 0} WANs` : coverage)), summary: result.summary,
    href: security ? link(start, end, 'threats') : name === 'get_system_status' ? '/insights?range=1h&chart=system#system' : `/?range=1h&chart=${chart}#trends` } }
}

