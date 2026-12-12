import { ToolDeclaration } from './base-types';
import { TIME_RANGES, type DashboardData, type TimeRange, type TrendData, type AnalyticsReportName,
  type AnalyticsResponse, type ThreatReport, type SystemReport, type WanSlaRow } from '../types'
import { classifyWanHealth, type WanInterval } from '../incidents'
import { INTERFACE_ALIASES } from '../fortigate/aliases'
import { formatBytes, formatDuration, formatNumber } from '../format'
import { lastBriefingEnd } from '../briefing-cursor'
import { bandwidthLink, peakLabel, type BandwidthFocus, type BandwidthTarget } from '../bandwidth'
import type { bandwidthReport } from '../metrics/bandwidth'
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
    description: 'Current observed WAN throughput only. Use get_bandwidth_history for past usage, totals and peaks.',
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
  get_bandwidth_history: ['history', 'Historical WAN download and upload bytes, chart averages and peak times, overall and per WAN.'],
  compare_bandwidth: ['compare', 'Compare traffic to the preceding interval. Use today, this_week or this_month for calendar-to-date comparisons.'],
  get_bandwidth_anomalies: ['anomalies', 'Find unusual upload or download buckets versus the previous seven days on each WAN.'],
  explain_bandwidth_chart: ['chart', 'Read calculated values on the dashboard: exact peak labels, times, WAN contributions at each peak and trend. For visible peaks, spikes or lines, omit range and timestamps.'],
  get_wan_sla_report: ['wan-sla', 'WAN probe reliability, loss, latency, coverage and longest incidents.'],
  get_historical_top_devices: ['top-devices', 'Sampled device activity rankings, not byte totals.'],
  get_historical_top_apps: ['top-apps', 'Sampled application rankings over time.'],
  get_new_devices: ['new-devices', 'Newly confirmed identities by first observation, not necessarily new arrivals.'],
  get_system_history: ['system', 'Historical CPU, memory, sessions and sensor temperatures.'],
  get_recorded_events: ['threats', 'Recorded security events and explicit actions, with coverage limitations.'],
  get_briefing: ['briefing', 'What changed? Brief overnight or since the previous briefing.'],
  explain_call_quality: ['quality', 'Compare loss, jitter and concurrent traffic for a call. Correlations only.'],
} as const

const focusProperty = {
  type: 'string' as const,
  enum: ['window', 'download_peak', 'upload_peak', 'spike', 'previous'],
  description: 'Use a time interval from the last bandwidth answer. For a detected anomaly use spike; for highest download use download_peak.',
}

export const voiceAgentTools: ToolDeclaration[] = [
  ...liveDashboardTools.map(tool => ({ ...tool, behavior: 'BLOCKING' as const })),
  ...Object.entries(history).map(([name, [, description]]): ToolDeclaration => ({
    name, description, behavior: 'NON_BLOCKING',
    parameters: { type: 'object', required: [], properties: {
      range: { type: 'string', enum: [...TIME_RANGES, 'today', 'yesterday', 'overnight', 'this_week', 'last_week',
        'this_month', 'last_month', ...(name === 'get_briefing' ? ['since'] : [])],
        description: 'Omit to use the visible interval. Yesterday means the previous home calendar day.' },
      start: { type: 'string', description: 'Optional ISO start with date and time, home clock unless offset given. Supply end too.' },
      end: { type: 'string', description: 'Exclusive ISO end with date and time.' },
      interface_name: { type: 'string', description: 'Optional WAN name or all for all configured WANs. Device and app rankings are network-wide.' },
      ...(name === 'get_historical_top_devices' || name === 'get_historical_top_apps' ? { focus: focusProperty } : {}),
      limit: { type: 'number', description: 'Number of ranked results' },
    } },
  })),
  { name: 'show_evidence', behavior: 'BLOCKING', description: 'Open the last chart or report. Use focus for a specific bandwidth peak, spike or previous comparison. For the longest WAN incident use incident 1.',
    parameters: { type: 'object', required: [], properties: {
      focus: focusProperty,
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
  targets?: Partial<Record<BandwidthTarget, BandwidthFocus>>
  briefing?: boolean
}
export interface ToolHandlers {
  getDashboardData: () => DashboardData | null
  bandwidthChart?: TrendData['bandwidthChart'] | null
  view: { range: TimeRange; start?: string; end?: string; wan?: string; chart: string; fixed?: boolean }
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

function displayedChart(chart: NonNullable<TrendData['bandwidthChart']>, wan?: string): Result {
  const { start, end, range, bucketSeconds, coverage } = chart
  // The upper chart sums simultaneous measurements. The lower chart shows
  // individual download lines, whose maxima may occur at different times.
  const single = wan && !chart.wan ? chart.links.find(link => link.name === wan) : undefined
  const totals = single ?? chart.totals
  const targets: Evidence['targets'] = single ? {} : chart.targets
  const peaks = (['download', 'upload'] as const).map(key => {
    const peak = totals[key]?.peak
    if (!peak) return `${key} unavailable`
    if (single) targets[`${key}_peak`] = { start: peak.start, end: peak.end, wan }
    return `${key} ${peakLabel(peak)}`
  })
  const summary = `${wan || 'All WANs'} chart peaks (${bucketSeconds / 60}-minute averages): ${peaks.join('; ')}.`
  const href = bandwidthLink({ start, end, wan })
  const links = (single ? [single] : chart.links).map(link => ({
    ...link, downloadPeakLabel: link.download && peakLabel(link.download.peak),
    uploadPeakLabel: link.upload && peakLabel(link.upload.peak),
  }))
  return {
    start, end, range, wan, bucketSeconds, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    totals, links, summary, coverage,
    ...(!single && { atPeak: chart.atPeak, trend: chart.trend, busiest: chart.busiest }),
    evidence: { source: 'Displayed bandwidth chart', start, end, summary, coverage, href, targets },
  }
}

async function historical(name: keyof typeof history, args: Args, handlers: ToolHandlers, wan?: string): Promise<Result> {
  const [report] = history[name]
  const { view, bandwidthChart: chart } = handlers
  if (report === 'chart' || report === 'history') {
    const visible = !args.start && !args.end && !args.range
    const matches = chart && (visible || (args.start === chart.start && args.end === chart.end)
      || (!args.start && !args.end && args.range === chart.range && !view.fixed))
    if (matches && (!chart.wan || chart.wan === wan)) return displayedChart(chart, wan)
    if (report === 'chart' && visible && chart === null) {
      return { summary: 'The displayed bandwidth chart has not loaded. Do not substitute current speeds.' }
    }
  }
  const params = new URLSearchParams()
  const ranking = report === 'top-devices' || report === 'top-apps'
  if (ranking && args.focus) {
    const focus = args.focus === 'window' ? handlers.lastEvidence : handlers.lastEvidence?.targets?.[args.focus as BandwidthTarget]
    if (!focus?.start || !focus.end) return { summary: 'No matching bandwidth interval. Ask for a bandwidth report first.' }
    params.set('start', focus.start)
    params.set('end', focus.end)
  } else if (args.start || args.end) {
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
  if (report === 'history' || report === 'compare' || report === 'anomalies' || report === 'chart') {
    if (report === 'chart' && !chart && view.chart !== 'bandwidth' && !args.range && !args.start) {
      return { summary: `The selected chart is ${view.chart}. Use its corresponding tool or ask for bandwidth history.` }
    }
    params.set('mode', report)
    if (wan) params.set('interface', wan)
    const info = await read<Awaited<ReturnType<typeof bandwidthReport>>>(`/api/history?${params}`)
    const { start, end, summary, coverage, href, targets } = info
    return { ...info, evidence: { source: 'DuckDB · WAN bandwidth', start, end, summary, coverage, href, targets } }
  }
  if (ranking) wan = undefined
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
  if (ranking && args.focus) evidence.targets = handlers.lastEvidence?.targets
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
        ? `Highest network-wide sampled activity: ${'ip' in first ? first.hostname || first.ip : first.name}, ${formatBytes(first.avgSentBytes + first.avgRcvdBytes)} per poll. Not total transfer or proof of what caused a spike.`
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
  if (name === 'get_current_view') {
    const { view, bandwidthChart } = handlers
    if (bandwidthChart && view.chart === 'bandwidth') return { view, ...displayedChart(bandwidthChart, bandwidthChart.wan) }
    return { view, summary: `Selected chart: ${view.chart}.` }
  }
  if (name === 'show_evidence') {
    const evidence = handlers.lastEvidence
    const incident = evidence?.incidents?.[Number(args.incident) - 1]
    const focused = args.focus && args.focus !== 'window'
    const target = evidence?.targets?.[args.focus as BandwidthTarget]
    if (!evidence || (args.incident && !incident) || (focused && !target?.start)) return { summary: 'No matching interval to show.' }
    handlers.show(target ? bandwidthLink(target) : incident ? link(incident.start, incident.end, 'wan-sla', incident.interface) : evidence.href)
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
  const normalize = (value: string) => value.toLowerCase().replace(/[\s_-]/g, '')
  const requested = normalize(String(args.interface_name || handlers.view.wan || ''))
  const filter = ['all', 'allwans'].includes(requested) ? '' : requested
  const matches = Object.entries(INTERFACE_ALIASES).filter(([raw, label]) =>
    normalize(raw) === filter || normalize(label).includes(filter))
  const wan = matches.find(([raw]) => normalize(raw) === filter)?.[1] ?? (matches.length === 1 ? matches[0][1] : undefined)
  if (filter && !wan) return { summary: 'No unique matching configured WAN. Ask which WAN to use.' }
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

