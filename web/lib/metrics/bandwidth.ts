import type { DuckDBConnection } from '@duckdb/node-api'
import { formatInTimeZone } from 'date-fns-tz'
import { bandwidthLink, combineBandwidth, formatRate, type BandwidthFocus, type BandwidthTarget } from '../bandwidth'
import { INTERFACE_ALIASES, interfaceDisplayName, interfaceRawName } from '../fortigate/aliases'
import { formatNumber } from '../format'
import type { BandwidthRecord, TimeRange } from '../types'
import { queryRows } from './db'
import { rollupSplit } from './maintenance'
import { interfaceRatesCte } from './sql'
import { homeZone, type ReportWindow } from './windows'

const seconds: Record<TimeRange, number> = {
  '1h': 60, '6h': 60, '24h': 300, '7d': 3600, '30d': 3600, '90d': 86400,
}
const wanNames = Object.values(INTERFACE_ALIASES)
type Bucket = BandwidthRecord & { rxSeconds: number | null; txSeconds: number | null; rolled: boolean }
type Direction = 'rx' | 'tx'
export type BandwidthMode = 'history' | 'compare' | 'anomalies' | 'chart'

// Use the same counter pairs, [start,end) reading timestamps and UTC bucket
// boundaries for charts and speech. Never sum rates to calculate transfer.
export async function bandwidthBuckets(
  conn: DuckDBConnection, window: ReportWindow, raw: string | null, width = seconds[window.range],
  allowRollups = true,
): Promise<Bucket[]> {
  const { start, end } = window
  const split = allowRollups ? rollupSplit(new Date(start)) : null
  const rows = await queryRows<Bucket>(conn, `
    WITH ${interfaceRatesCte('$1::TIMESTAMPTZ', '$2::TIMESTAMPTZ')},
    rollups AS (
      SELECT bucket, interface, rx_bytes, tx_bytes, avg_rx_rate, avg_tx_rate, samples
      FROM interface_metrics_1h
      WHERE bucket >= $1::TIMESTAMPTZ AND bucket + INTERVAL 1 HOUR <= $2::TIMESTAMPTZ
        AND bucket < $4::TIMESTAMPTZ AND ($3::VARCHAR IS NULL OR interface = $3)
    ), readings AS (
      SELECT ts, interface, rx_delta AS rx, tx_delta AS tx, rx_rate, tx_rate,
             secs, 1 AS weight, false AS rolled
      FROM interface_rates r
      WHERE ($3::VARCHAR IS NULL OR interface = $3)
        AND NOT EXISTS (SELECT 1 FROM rollups h WHERE h.interface = r.interface AND h.bucket = date_trunc('hour', r.ts))
      UNION ALL
      SELECT bucket, interface, rx_bytes, tx_bytes, avg_rx_rate, avg_tx_rate,
             least(3600, samples * 30), samples, true FROM rollups
    )
    SELECT time_bucket(CASE WHEN EXISTS (SELECT 1 FROM rollups)
             THEN greatest($5::INTERVAL, INTERVAL 1 HOUR) ELSE $5::INTERVAL END, ts) AS timestamp, interface,
      sum(rx) AS rx_bytes, sum(tx) AS tx_bytes,
      sum(rx_rate * weight) / sum(weight) FILTER (WHERE rx_rate IS NOT NULL) AS rx_rate,
      sum(tx_rate * weight) / sum(weight) FILTER (WHERE tx_rate IS NOT NULL) AS tx_rate,
      sum(secs) FILTER (WHERE rx_rate IS NOT NULL) AS "rxSeconds",
      sum(secs) FILTER (WHERE tx_rate IS NOT NULL) AS "txSeconds", bool_or(rolled) AS rolled
    FROM readings GROUP BY ALL ORDER BY timestamp, interface`,
  [start, end, raw, split, `${width} seconds`])
  return rows.map(row => ({ ...row, id: 0, interface: interfaceDisplayName(row.interface) }))
}

function interval(timestamp: string, width: number, window: ReportWindow) {
  const at = Date.parse(timestamp)
  return {
    start: new Date(Math.max(at, Date.parse(window.start))).toISOString(),
    end: new Date(Math.min(at + width * 1000, Date.parse(window.end))).toISOString(),
  }
}

const mbps = (rate: number) => rate * 8 / 1e6
const duration = (window: BandwidthFocus) => (Date.parse(window.end) - Date.parse(window.start)) / 1000

function summarize(rows: Bucket[], window: ReportWindow, names: string[], width: number) {
  const combined = combineBandwidth(rows)
  function direction(key: Direction) {
    const rate = `${key}_rate` as const
    const points = combined.filter(p => p[rate] != null)
    if (!points.length) return null
    const peak = points.reduce((a, b) => b[rate]! > a[rate]! ? b : a)
    const bytes = rows.reduce((sum, p) => sum + (p[`${key}_bytes`] ?? 0), 0)
    const measured = rows.reduce((sum, p) => sum + (p[`${key}Seconds`] ?? 0), 0)
    const coveragePct = Math.min(100, 100 * measured / (names.length * duration(window)))
    return {
      bytes, coveragePct, buckets: points.length,
      averageMbps: mbps(points.reduce((sum, p) => sum + p[rate]!, 0) / points.length),
      // The first point's axis label may precede the selected interval. Keep
      // the plotted timestamp separate from the clipped drill-down bounds.
      peak: { ...interval(peak.timestamp, width, window), timestamp: peak.timestamp,
        mbps: mbps(peak[rate]!), label: formatRate(peak[rate]!) },
    }
  }
  return { download: direction('rx'), upload: direction('tx') }
}

function describe(data: ReturnType<typeof summarize>) {
  return (['download', 'upload'] as const).map(key => {
    const value = data[key]
    if (!value) return `${key} unavailable`
    const when = formatInTimeZone(value.peak.start, homeZone, 'MMM d HH:mm zzz')
    const unit = value.bytes >= 1e9 ? 'GB' : value.bytes >= 1e6 ? 'MB' : value.bytes >= 1000 ? 'KB' : 'B'
    const divisor = { GB: 1e9, MB: 1e6, KB: 1000, B: 1 }[unit]
    return `${key} ${formatNumber(value.bytes / divisor, unit === 'B' ? 0 : 2)} ${unit}, average ${formatNumber(value.averageMbps)} Mbps, peak ${value.peak.label} at ${when}`
  }).join('; ')
}

function compare(current: ReturnType<typeof summarize>, previous: ReturnType<typeof summarize>, comparable: boolean) {
  function change(key: 'download' | 'upload') {
    const a = current[key], b = previous[key]
    if (!a || !b || !comparable || Math.min(a.coveragePct, b.coveragePct) < 90) return null
    return {
      bytes: a.bytes - b.bytes,
      percent: b.bytes > 0 ? 100 * (a.bytes - b.bytes) / b.bytes : null,
      averageMbps: a.averageMbps - b.averageMbps,
    }
  }
  return { download: change('download'), upload: change('upload') }
}

function chartChanges(rows: Bucket[], window: ReportWindow, width: number) {
  const points = combineBandwidth(rows)
  function changes(direction: Direction) {
    const key = `${direction}_rate` as const
    // A link resuming collection is not an observed increase in traffic.
    const reporting = new Map<string, string>()
    for (const row of rows) {
      if (row[key] != null) reporting.set(row.timestamp, `${reporting.get(row.timestamp) ?? ''}|${row.interface}`)
    }
    let rise: (BandwidthFocus & { increaseMbps: number }) | undefined
    const thirds: number[][] = [[], [], []]
    points.forEach((p, i) => {
      const rate = p[key]
      if (rate == null) return
      const at = Date.parse(p.timestamp)
      const index = Math.floor(3 * (at - Date.parse(window.start)) / (1000 * duration(window)))
      thirds[Math.max(0, index)].push(mbps(rate))
      const prior = points[i - 1]
      if (prior?.[key] == null || at - Date.parse(prior.timestamp) !== width * 1000) return
      if (reporting.get(p.timestamp) !== reporting.get(prior.timestamp)) return
      const increaseMbps = mbps(rate - prior[key]!)
      if (increaseMbps > (rise?.increaseMbps ?? 0)) rise = { ...interval(p.timestamp, width, window), increaseMbps }
    })
    const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b) / values.length : null
    return { firstThirdMbps: mean(thirds[0]), lastThirdMbps: mean(thirds[2]), largestRise: rise ?? null }
  }
  return { download: changes('rx'), upload: changes('tx') }
}

// Compare equivalent local-clock buckets, never a WAN against another link or
// against the very spike being evaluated. Repeated DST slots count once per day.
function detectSpikes(rows: Bucket[], history: Bucket[], window: ReportWindow, width: number) {
  const clock = new Intl.DateTimeFormat('sv-SE', {
    timeZone: homeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const baseline = new Map<string, Map<string, number>>()
  const spikes: (BandwidthFocus & { direction: string; mbps: number; baselineMbps: number; days: number })[] = []
  let compared = 0
  function visit(row: Bucket, prior: boolean) {
    const local = clock.format(new Date(row.timestamp))
    const date = local.slice(0, 10)
    const time = local.slice(-5)
    for (const direction of ['rx', 'tx'] as const) {
      const rate = row[`${direction}_rate`]
      if (rate == null || (row[`${direction}Seconds`] ?? 0) < 0.7 * width) continue
      const id = `${row.interface}:${direction}:${width === 86400 ? 'day' : time}`
      const values = baseline.get(id) ?? new Map<string, number>()
      if (prior) {
        values.set(date, mbps(rate))
        baseline.set(id, values)
        continue
      }
      if (values.size < 3) continue
      compared++
      const samples = Array.from(values.values())
      const mean = samples.reduce((a, b) => a + b) / samples.length
      const sd = Math.sqrt(samples.reduce((a, b) => a + (b - mean) ** 2, 0) / (samples.length - 1))
      if (mbps(rate) > mean + Math.max(1, mean, 3 * sd)) {
        spikes.push({ ...interval(row.timestamp, width, window), wan: row.interface,
          direction: direction === 'rx' ? 'download' : 'upload', mbps: mbps(rate), baselineMbps: mean, days: samples.length })
      }
    }
  }
  history.forEach(row => visit(row, true))
  rows.forEach(row => visit(row, false))
  spikes.sort((a, b) => (b.mbps - b.baselineMbps) - (a.mbps - a.baselineMbps))
  return { compared, count: spikes.length, spikes: spikes.slice(0, 5) }
}

function selectSeries(buckets: Bucket[], wan: string | undefined, width: number) {
  const names = wan ? [wan] : wanNames
  return { names, rows: buckets.filter(row => names.includes(row.interface)),
    width: buckets.some(r => r.rolled) ? Math.max(3600, width) : width }
}

function bandwidthSummary({ rows, names, width }: ReturnType<typeof selectSeries>, window: ReportWindow, wan?: string) {
  const totals = summarize(rows, window, names, width)
  const links = names.map(name => ({ name, ...summarize(rows.filter(r => r.interface === name), window, [name], width) }))
  const targets: Partial<Record<BandwidthTarget, BandwidthFocus>> = {}
  for (const direction of ['download', 'upload'] as const) {
    const peak = totals[direction]?.peak
    if (peak) targets[`${direction}_peak`] = { start: peak.start, end: peak.end, wan }
  }
  const scope = wan || 'All WANs'
  const coverage = links.map(row => `${row.name}: ↓ ${formatNumber(row.download?.coveragePct ?? 0)}%, ↑ ${formatNumber(row.upload?.coveragePct ?? 0)}%`).join('; ')
  const busiest = links.filter(row => row.download && row.upload)
    .map(row => ({ name: row.name, observedBytes: row.download!.bytes + row.upload!.bytes }))
    .sort((a, b) => b.observedBytes - a.observedBytes)[0] ?? null
  return {
    ...window, wan, timeZone: homeZone, bucketSeconds: width, totals, links, targets, busiest,
    href: bandwidthLink({ ...window, wan }),
    coverage: `${coverage}. Observed counter deltas by reading time; long gaps and resets excluded. Peaks are ${width / 60}-minute chart averages, not instantaneous.${rows.some(r => r.rolled) ? ' Hourly rollup coverage estimated.' : ''}`,
    summary: totals.download || totals.upload ? `${scope}: ${describe(totals)}.` : `${scope}: no valid bandwidth readings in this interval.`,
  }
}

// Build this from the exact rows returned to Recharts, in the same response.
// The browser can answer a chart question even after a new poll is written.
export function bandwidthChart(buckets: Bucket[], window: ReportWindow, wan?: string) {
  const series = selectSeries(buckets, wan, seconds[window.range])
  const { rows, width, names } = series
  const result = bandwidthSummary(series, window, wan)
  const trend = chartChanges(rows, window, width)
  const direction = (trend.upload.largestRise?.increaseMbps ?? 0) > (trend.download.largestRise?.increaseMbps ?? 0)
    ? 'upload' : 'download'
  const rise = trend[direction].largestRise
  if (rise) result.targets.spike = { start: rise.start, end: rise.end, wan }
  function contributors(key: Direction, timestamp?: string) {
    if (!timestamp) return null
    const atPeak = rows.filter(row => row.timestamp === timestamp)
    return names.map(name => {
      const rate = atPeak.find(row => row.interface === name)?.[`${key}_rate`]
      return { name, mbps: rate == null ? null : mbps(rate), label: rate == null ? 'unavailable' : formatRate(rate) }
    })
  }
  const atPeak = {
    download: contributors('rx', result.totals.download?.peak.timestamp),
    upload: contributors('tx', result.totals.upload?.peak.timestamp),
  }
  return { ...result, mode: 'chart' as const, trend, atPeak, summary: result.summary + (rise
    ? ` Largest ${direction} increase: ${formatNumber(rise.increaseMbps)} Mbps at ${formatInTimeZone(rise.start, homeZone, 'MMM d HH:mm zzz')}.` : '') }
}

export async function bandwidthReport(
  conn: DuckDBConnection, mode: BandwidthMode, window: ReportWindow, wan?: string, previous?: ReportWindow,
) {
  if (wan && !wanNames.includes(wan)) throw new RangeError('Unknown WAN')
  const raw = wan ? interfaceRawName(wan) : null
  const buckets = await bandwidthBuckets(conn, window, raw)
  if (mode === 'chart') return bandwidthChart(buckets, window, wan)
  const series = selectSeries(buckets, wan, seconds[window.range])
  const { rows, width, names } = series
  const result = bandwidthSummary(series, window, wan)
  const { totals, links, targets } = result
  const scope = wan || 'All WANs'
  if (mode === 'compare') {
    if (!previous) throw new RangeError('Missing comparison window')
    const previousBuckets = await bandwidthBuckets(conn, previous, raw, width)
    const { rows: previousRows, width: priorWidth } = selectSeries(previousBuckets, wan, width)
    const prior = summarize(previousRows, previous, names, priorWidth)
    const comparable = Math.abs(duration(window) - duration(previous)) < 1
    const change = compare(totals, prior, comparable)
    const byWan = links.map(link => {
      const measured = summarize(previousRows.filter(row => row.interface === link.name), previous, [link.name], priorWidth)
      return { name: link.name, previous: measured, change: compare(link, measured, comparable) }
    })
    targets.previous = { ...previous, wan }
    const differences = (['download', 'upload'] as const).map(key => {
      const pct = change[key]?.percent
      return `${key} ${pct == null ? 'change unavailable' : `${pct > 0 ? '+' : ''}${formatNumber(pct)}%`}`
    })
    return { ...result, mode, previous: { ...previous, totals: prior, bucketSeconds: priorWidth }, change, byWan,
      summary: `${scope}: ${differences.join(', ')} versus the previous interval. ${describe(totals)}.`,
      coverage: `${result.coverage} Changes require equal durations, ≥90% coverage in both windows and a nonzero base for percentages.` }
  }
  if (mode === 'anomalies') {
    const end = Math.floor(Date.parse(window.start) / (1000 * width)) * 1000 * width
    // Do not coarsen a minute-level baseline when it straddles raw retention.
    const prior = await bandwidthBuckets(conn, { range: window.range, start: new Date(end - 7 * 86400000).toISOString(), end: new Date(end).toISOString() }, raw, width, width >= 3600)
    const anomalies = detectSpikes(rows, selectSeries(prior, wan, width).rows, window, width)
    const first = anomalies.spikes[0]
    if (first) targets.spike = { start: first.start, end: first.end, wan: first.wan }
    return { ...result, mode, anomalies, summary: first
      ? `${first.wan} ${first.direction} reached ${formatNumber(first.mbps)} Mbps at ${formatInTimeZone(first.start, homeZone, 'MMM d HH:mm zzz')}, versus ${formatNumber(first.baselineMbps)} Mbps over ${first.days} comparable days.`
      : anomalies.compared ? `No spikes in ${anomalies.compared} comparable readings. Other periods may lack coverage.`
        : 'Insufficient bandwidth history. At least three comparable days with measured traffic are needed.' }
  }
  return { ...result, mode }
}
