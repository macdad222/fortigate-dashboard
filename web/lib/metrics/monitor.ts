import type { DuckDBConnection } from '@duckdb/node-api'
import { interfaceDisplayName, INTERFACE_ALIASES } from '../fortigate/aliases'
import { formatDuration, formatNumber } from '../format'
import type { WanInterval } from '../incidents'
import { queryRows } from './db'
import { getIncidentTimeline, getNotices, getUnusualPacketLoss, wanSlaReport } from './incidents'
import { newDevicesReport } from './inventory'
import { interfaceRatesCte } from './sql'
import { homeZone, type ReportWindow } from './windows'

export async function heartbeat(conn: DuckDBConnection, now = new Date()) {
  const [poll] = await queryRows<{ lastPoll: string | null }>(conn, 'SELECT max(ts) AS "lastPoll" FROM collection_attempts')
  return {
    ...poll, timeZone: homeZone, links: Object.values(INTERFACE_ALIASES),
    notices: await getNotices(conn, new Date(+now - 86_400_000)),
  }
}

export async function timeline(conn: DuckDBConnection, window: ReportWindow, wan?: string) {
  const { start, end } = window
  const intervals = await getIncidentTimeline(conn, start, end)
  return { ...window, intervals: wan ? intervals.filter(row => row.interface === wan) : intervals }
}

export function insightsLink(window: Pick<ReportWindow, 'start' | 'end'>, wan?: string, chart = 'wan-sla') {
  const params = new URLSearchParams({ start: window.start, end: window.end, chart })
  if (wan) params.set('wan', wan)
  return `/insights?${params}#${chart}`
}

export async function briefing(conn: DuckDBConnection, window: ReportWindow, selected?: string) {
  const { start, end } = window
  const matches = (row: { interface: string }) => !selected || row.interface === selected
  const wan = (await wanSlaReport(conn, start, end)).filter(matches)
  const { intervals } = await timeline(conn, window, selected)
  const devices = await newDevicesReport(conn, start, end)
  const anomalies = (await getUnusualPacketLoss(conn, start, end)).filter(matches)
  // Use the last transition before the requested end, not the live state for
  // a historical briefing. An unresolved alarm is not proof of continued loss.
  const changes = await queryRows<{ interface: string; healthCheck: string; kind: string; ts: string }>(conn,
    `SELECT interface, health_check AS "healthCheck", kind, ts FROM wan_notices
     WHERE ts < $2::TIMESTAMPTZ
     QUALIFY row_number() OVER (PARTITION BY interface, health_check ORDER BY ts DESC) = 1
       AND (kind = 'opened' OR ts >= $1::TIMESTAMPTZ) ORDER BY ts DESC`, [start, end])
  const facts: string[] = []
  if (!wan.length) facts.push('No WAN measurements available.')
  const gaps = wan.filter(row => row.unknownMinutes > 0)
  if (gaps.length) facts.push(`Up to ${formatDuration(Math.max(...gaps.map(row => row.unknownMinutes)))} unobserved per probe.`)
  const transitions = changes.map(row => ({ ...row, interface: interfaceDisplayName(row.interface) })).filter(matches)
  for (const row of transitions.sort((a, b) => a.kind.localeCompare(b.kind))) {
    const duration = wan.find(w => w.interface === row.interface && w.healthCheck === row.healthCheck)?.outOfSlaMinutes
    const status = row.kind === 'opened' ? 'had no confirmed recovery' : 'recovered'
    facts.push(`${row.interface} (${row.healthCheck}) ${status}${duration ? `; ${formatDuration(duration)} outside targets` : ''}.`)
  }
  for (const row of anomalies) {
    facts.push(`${row.interface} loss averaged ${formatNumber(row.currentLossPct)}% versus ${formatNumber(row.baselineLossPct)}% normally.`)
  }
  if (devices.length) facts.push(`${devices.length} newly confirmed device${devices.length === 1 ? '' : 's'}.`)
  for (const row of wan.filter(row => row.outOfSlaMinutes > 0)) {
    if (transitions.some(t => t.interface === row.interface && t.healthCheck === row.healthCheck)) continue
    facts.push(`${row.interface} (${row.healthCheck}) was outside targets for ${formatDuration(row.outOfSlaMinutes)}.`)
  }
  const [inventory] = await queryRows<{ n: number }>(conn,
    `SELECT count(*) AS n FROM collection_attempts WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ
       AND reachable AND ((sources->>'$.wifi.ok') = 'true' OR (sources->>'$.dhcp.ok') = 'true')`, [start, end])
  if (!inventory.n) facts.push('Device observations unavailable.')
  const summary = facts.slice(0, 4).join(' ') || 'No notable changes in the recorded samples.'
  return { ...window, summary, facts, href: insightsLink(window, selected), timeZone: homeZone,
    coverage: wan.map(row => `${row.interface}/${row.healthCheck}: ${formatNumber(row.coveragePct)}%`).join('; ') || 'Unknown',
    incidents: longestIncidents(intervals) }
}

export function longestIncidents(intervals: WanInterval[]) {
  return intervals.filter(item => item.state !== 'unknown').sort((a, b) => b.minutes - a.minutes).slice(0, 10)
}

// Link speed is not an ISP plan limit. Compare observed throughput with the
// same probe's loss and jitter in aligned buckets, without inferring causality.
export async function callQuality(conn: DuckDBConnection, window: ReportWindow, wan?: string) {
  const { start, end } = window
  const rows = await queryRows<{ interface: string; probe: string; ts: string; lossPct: number | null;
    jitterMs: number | null; downloadMbps: number | null; uploadMbps: number | null; downSamples: number;
    portUtilizationPct: number | null }>(conn,
    `WITH ${interfaceRatesCte('$1::TIMESTAMPTZ', '$2::TIMESTAMPTZ')},
     probes AS (
       SELECT interface, health_check AS probe, time_bucket(INTERVAL 1 MINUTE, ts) AS bucket,
         max(packet_loss) FILTER (WHERE status = 'up') AS "lossPct",
         max(jitter) FILTER (WHERE status = 'up') AS "jitterMs",
         count(*) FILTER (WHERE status = 'down') AS "downSamples"
       FROM sdwan_metrics WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ GROUP BY ALL
     ), rates AS (
       SELECT interface, time_bucket(INTERVAL 1 MINUTE, ts) AS bucket,
         avg(rx_rate) * 8 / 1000000 AS "downloadMbps", avg(tx_rate) * 8 / 1000000 AS "uploadMbps",
         avg(greatest(rx_rate, tx_rate) * 8 / 10000 / speed)
           FILTER (WHERE speed > 0 AND rx_rate IS NOT NULL AND tx_rate IS NOT NULL) AS "portUtilizationPct"
       FROM interface_rates WHERE secs <= 90 AND ts - secs * INTERVAL 1 SECOND >= $1::TIMESTAMPTZ GROUP BY ALL
     )
     SELECT interface, probe, bucket AS ts, "lossPct", "jitterMs", "downSamples", "downloadMbps", "uploadMbps", "portUtilizationPct"
     FROM probes LEFT JOIN rates USING (interface, bucket)
     QUALIFY row_number() OVER (PARTITION BY interface ORDER BY "downSamples" DESC,
       "lossPct" DESC, "jitterMs" DESC, bucket DESC) <= 5
     ORDER BY "downSamples" DESC, "lossPct" DESC, "jitterMs" DESC, ts DESC`, [start, end])
  const samples = rows.map(row => ({ ...row, interface: interfaceDisplayName(row.interface) }))
    .filter(row => !wan || row.interface === wan)
  const peak = samples[0]
  const value = (n: number | null, unit: string) => n == null ? 'unavailable' : `${formatNumber(n)}${unit}`
  const coverage = (await wanSlaReport(conn, start, end)).filter(r => !wan || r.interface === wan)
    .map(r => `${r.interface}/${r.healthCheck}: ${formatNumber(r.coveragePct)}%`).join('; ')
  return { ...window, samples, href: insightsLink(window, wan, 'quality'), timeZone: homeZone,
    coverage: `${coverage || 'No probe coverage'}. Up to five down or high-loss probe minutes per link.`,
    summary: peak ? `${peak.interface} at ${peak.ts}: ${peak.downSamples ? 'probe down; ' : ''}loss ${value(peak.lossPct, '%')}, jitter ${value(peak.jitterMs, ' ms')}, port utilization ${value(peak.portUtilizationPct, '%')}. Correlation only; no call path or ISP capacity measurement.`
      : 'No matching probe data. Call quality cannot be inferred.' }
}
