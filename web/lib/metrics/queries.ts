import type { DuckDBConnection } from '@duckdb/node-api'
import type {
  AnalyticsReportData,
  AnalyticsReportName,
  AnalyticsResponse,
  BandwidthRecord,
  ClientCountRecord,
  HistoricalAppRow,
  SDWanRecord,
  SystemReport,
  TimeRange,
  TrendData,
  Throughput,
} from '@/lib/types'
import { INTERFACE_ALIASES, interfaceDisplayName, interfaceRawName } from '@/lib/fortigate/aliases'
import { queryRows, withConnection } from './db'
import { RETENTION_DAYS } from './maintenance'
import { interfaceRatesCte } from './sql'
import { wanSlaReport } from './incidents'
import { topDevicesReport, newDevicesReport } from './inventory'
import { threatsReport } from './activity'

const HOUR_MS = 60 * 60 * 1000

const RANGES: Record<TimeRange, { ms: number; bucket: string }> = {
  '1h': { ms: HOUR_MS, bucket: '1 minute' },
  '6h': { ms: 6 * HOUR_MS, bucket: '1 minute' },
  '24h': { ms: 24 * HOUR_MS, bucket: '5 minutes' },
  '7d': { ms: 7 * 24 * HOUR_MS, bucket: '1 hour' },
  '30d': { ms: 30 * 24 * HOUR_MS, bucket: '1 hour' },
  '90d': { ms: 90 * 24 * HOUR_MS, bucket: '1 day' },
}

export function rangeStart(range: TimeRange, now = new Date()): Date {
  return new Date(now.getTime() - RANGES[range].ms)
}

// Raw rows older than the retention window only exist as hourly rollups. When
// a range reaches past that point, history before the split comes from rollups.
function rollupSplit(start: Date, now = new Date()): string | null {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 24 * HOUR_MS)
  cutoff.setUTCMinutes(0, 0, 0)
  cutoff.setUTCHours(cutoff.getUTCHours() + 1)
  return start < cutoff ? cutoff.toISOString() : null
}

async function bandwidthHistory(
  connection: DuckDBConnection,
  range: TimeRange,
  start: string,
  split: string | null,
  rawInterface: string | null
): Promise<BandwidthRecord[]> {
  const bucket = RANGES[range].bucket
  const sql = split
    ? `WITH ${interfaceRatesCte('$3::TIMESTAMPTZ')},
       hourly AS (
         SELECT bucket, interface, rx_bytes, tx_bytes, avg_rx_rate, avg_tx_rate, samples
         FROM interface_metrics_1h
         WHERE bucket >= $1::TIMESTAMPTZ AND bucket < $3::TIMESTAMPTZ
         UNION ALL
         SELECT time_bucket(INTERVAL 1 HOUR, ts), interface, sum(rx_delta), sum(tx_delta), avg(rx_rate), avg(tx_rate), count(*)
         FROM interface_rates
         GROUP BY ALL
       )
       SELECT
         time_bucket(INTERVAL '${bucket}', bucket) AS timestamp,
         interface,
         sum(rx_bytes) AS rx_bytes,
         sum(tx_bytes) AS tx_bytes,
         sum(avg_rx_rate * samples) / sum(samples) FILTER (WHERE avg_rx_rate IS NOT NULL) AS rx_rate,
         sum(avg_tx_rate * samples) / sum(samples) FILTER (WHERE avg_tx_rate IS NOT NULL) AS tx_rate
       FROM hourly
       WHERE $2::VARCHAR IS NULL OR interface = $2
       GROUP BY ALL
       ORDER BY timestamp`
    : `WITH ${interfaceRatesCte('$1::TIMESTAMPTZ')}
       SELECT
         time_bucket(INTERVAL '${bucket}', ts) AS timestamp,
         interface,
         sum(rx_delta) AS rx_bytes,
         sum(tx_delta) AS tx_bytes,
         avg(rx_rate) AS rx_rate,
         avg(tx_rate) AS tx_rate
       FROM interface_rates
       WHERE $2::VARCHAR IS NULL OR interface = $2
       GROUP BY ALL
       ORDER BY timestamp`

  const rows = await queryRows<Omit<BandwidthRecord, 'id'>>(
    connection,
    sql,
    split ? [start, rawInterface, split] : [start, rawInterface]
  )
  return rows.map(row => ({ id: 0, ...row, interface: interfaceDisplayName(row.interface) }))
}

async function sdwanHistory(
  connection: DuckDBConnection,
  range: TimeRange,
  start: string,
  split: string | null,
  rawInterface: string | null
): Promise<SDWanRecord[]> {
  const bucket = RANGES[range].bucket
  const hourly = split
    ? `SELECT bucket, interface, avg_latency AS latency, avg_jitter AS jitter, avg_packet_loss AS packet_loss, samples, up_samples
       FROM sdwan_metrics_1h
       WHERE bucket >= $1::TIMESTAMPTZ AND bucket < $3::TIMESTAMPTZ
       UNION ALL`
    : ''
  const rawStart = split ? '$3::TIMESTAMPTZ' : '$1::TIMESTAMPTZ'
  const rawBucket = split ? 'INTERVAL 1 HOUR' : `INTERVAL '${bucket}'`

  const rows = await queryRows<Omit<SDWanRecord, 'id'> & { up_fraction: number }>(
    connection,
    `WITH samples AS (
       ${hourly}
       SELECT
         time_bucket(${rawBucket}, ts) AS bucket,
         interface,
         avg(latency) FILTER (WHERE status = 'up') AS latency,
         avg(jitter) FILTER (WHERE status = 'up') AS jitter,
         avg(packet_loss) FILTER (WHERE status = 'up') AS packet_loss,
         count(*) AS samples,
         count(*) FILTER (WHERE status = 'up') AS up_samples
       FROM sdwan_metrics
       WHERE ts >= ${rawStart}
       GROUP BY ALL
     )
     SELECT
       time_bucket(INTERVAL '${bucket}', bucket) AS timestamp,
       interface,
       sum(latency * up_samples) / nullif(sum(up_samples), 0) AS latency,
       sum(jitter * up_samples) / nullif(sum(up_samples), 0) AS jitter,
       sum(packet_loss * up_samples) / nullif(sum(up_samples), 0) AS packet_loss,
       sum(up_samples) / sum(samples) AS up_fraction
     FROM samples
     WHERE $2::VARCHAR IS NULL OR interface = $2
     GROUP BY ALL
     ORDER BY timestamp`,
    split ? [start, rawInterface, split] : [start, rawInterface]
  )
  return rows.map(({ up_fraction, ...row }) => ({
    id: 0,
    ...row,
    interface: interfaceDisplayName(row.interface),
    status: up_fraction >= 0.5 ? 'up' : 'unknown',
  }))
}

async function clientHistory(
  connection: DuckDBConnection,
  range: TimeRange,
  start: string,
  split: string | null
): Promise<ClientCountRecord[]> {
  const bucket = RANGES[range].bucket
  const hourly = split
    ? `SELECT bucket, avg_wifi_clients AS wifi, avg_switch_clients AS switch, samples
       FROM client_counts_1h
       WHERE bucket >= $1::TIMESTAMPTZ AND bucket < $2::TIMESTAMPTZ
       UNION ALL`
    : ''
  const rawStart = split ? '$2::TIMESTAMPTZ' : '$1::TIMESTAMPTZ'
  const rawBucket = split ? 'INTERVAL 1 HOUR' : `INTERVAL '${bucket}'`

  const rows = await queryRows<Omit<ClientCountRecord, 'id'>>(
    connection,
    `WITH samples AS (
       ${hourly}
       SELECT time_bucket(${rawBucket}, ts) AS bucket, avg(wifi_clients) AS wifi, avg(switch_clients) AS switch, count(*) AS samples
       FROM client_counts
       WHERE ts >= ${rawStart}
       GROUP BY ALL
     )
     SELECT
       time_bucket(INTERVAL '${bucket}', bucket) AS timestamp,
       round(sum(wifi * samples) / sum(samples) FILTER (WHERE wifi IS NOT NULL))::INTEGER AS wifi_clients,
       round(sum(switch * samples) / sum(samples) FILTER (WHERE switch IS NOT NULL))::INTEGER AS switch_clients
     FROM samples
     GROUP BY ALL
     ORDER BY timestamp`,
    split ? [start, split] : [start]
  )
  return rows.map(row => ({ id: 0, ...row }))
}

export async function getTrendData(range: TimeRange, interfaceName?: string): Promise<TrendData> {
  const startDate = rangeStart(range)
  const start = startDate.toISOString()
  const split = rollupSplit(startDate)
  const rawInterface = interfaceName ? interfaceRawName(interfaceName) : null

  return withConnection(async connection => ({
    bandwidth: await bandwidthHistory(connection, range, start, split, rawInterface),
    sdwan: await sdwanHistory(connection, range, start, split, rawInterface),
    clients: await clientHistory(connection, range, start, split),
  }))
}

// Rank before filtering invalid deltas: after a reset, never substitute the
// previous, seemingly valid rate. Only combine counters from the same poll.
export async function currentThroughput(connection: DuckDBConnection, now = new Date()): Promise<Throughput | null> {
  const rows = await queryRows<{ interface: string; ts: string; secs: number; rx: number | null; tx: number | null }>(
    connection,
    `WITH ${interfaceRatesCte('$1::TIMESTAMPTZ', '$2::TIMESTAMPTZ')}
     SELECT interface, ts, secs, rx_rate * 8 AS rx, tx_rate * 8 AS tx
     FROM interface_rates WHERE ts = (SELECT max(ts) FROM collection_attempts)
       AND secs <= 90`,
    [new Date(+now - 90_000).toISOString(), new Date(+now + 1).toISOString()])
  const links: Throughput['links'] = []
  const missing: string[] = []
  for (const [raw, name] of Object.entries(INTERFACE_ALIASES)) {
    const row = rows.find(r => r.interface === raw)
    if (!row || row.rx == null || row.tx == null) missing.push(name)
    else links.push({ name, seconds: row.secs, downloadBps: row.rx, uploadBps: row.tx })
  }
  if (!links.length) return null
  return {
    timestamp: rows[0].ts, links, missing,
    downloadBps: links.reduce((n, link) => n + link.downloadBps, 0),
    uploadBps: links.reduce((n, link) => n + link.uploadBps, 0),
  }
}

async function topAppsReport(connection: DuckDBConnection, start: string, limit: number, end: string): Promise<HistoricalAppRow[]> {
  return queryRows<HistoricalAppRow>(
    connection,
    `WITH polls AS (
       SELECT count(DISTINCT ts) AS n FROM app_traffic WHERE ts >= $1::TIMESTAMPTZ AND ts < $3::TIMESTAMPTZ
     )
     SELECT
       app_id AS id,
       arg_max(app_name, ts) AS name,
       arg_max(category, ts) AS category,
       100.0 * count(*) / any_value(polls.n) AS "presencePct",
       sum(sent_bytes) / any_value(polls.n) AS "avgSentBytes",
       sum(rcvd_bytes) / any_value(polls.n) AS "avgRcvdBytes",
       max(sent_bytes + rcvd_bytes) AS "peakBytes",
       avg(sessions) AS "avgSessions"
     FROM app_traffic
     CROSS JOIN polls
     WHERE ts >= $1::TIMESTAMPTZ AND ts < $3::TIMESTAMPTZ
     GROUP BY app_id
     ORDER BY sum(sent_bytes + rcvd_bytes) DESC
     LIMIT $2`,
    [start, limit, end]
  )
}

async function systemReport(connection: DuckDBConnection, range: TimeRange, start: string, end: string): Promise<SystemReport> {
  const [summary] = await queryRows<SystemReport['summary']>(
    connection,
    `SELECT
       avg(cpu) AS "avgCpu", max(cpu) AS "maxCpu",
       avg(memory) AS "avgMemory", max(memory) AS "maxMemory",
       avg(sessions) AS "avgSessions", max(sessions) AS "maxSessions"
     FROM system_metrics
     WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ`,
    [start, end]
  )
  const temperatures = await queryRows<SystemReport['temperatures'][number]>(
    connection,
    `SELECT sensor, avg(value) AS avg, max(value) AS max
     FROM hardware_metrics
     WHERE kind = 'temperature' AND ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ
     GROUP BY sensor
     ORDER BY max DESC`,
    [start, end]
  )
  const timeline = await queryRows<SystemReport['timeline'][number]>(
    connection,
    `SELECT
       time_bucket(INTERVAL '${RANGES[range].bucket}', ts) AS timestamp,
       avg(cpu) AS cpu, avg(memory) AS memory, avg(sessions) AS sessions
     FROM system_metrics
     WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ
     GROUP BY ALL
     ORDER BY timestamp`,
    [start, end]
  )
  return { summary, temperatures, timeline }
}

// Reports read raw rows, so they cover at most METRICS_RETENTION_DAYS
export async function getAnalyticsReport<R extends AnalyticsReportName>(
  report: R,
  range: TimeRange,
  limit = 10,
  window?: { start: string; end: string }
): Promise<AnalyticsResponse<R>> {
  const end = window?.end ?? new Date().toISOString()
  const start = window?.start ?? rangeStart(range, new Date(end)).toISOString()
  const source = { 'top-devices': 'devices', 'top-apps': 'apps', 'wan-sla': 'sdwan',
    'new-devices': 'dhcp', threats: 'ips', system: 'resources' }[report]
  let coverage = ''

  const data = await withConnection(async (connection): Promise<AnalyticsReportData[AnalyticsReportName]> => {
    const [polls] = await queryRows<{ n: number; ok: number }>(connection,
      `SELECT count(*) AS n, count(*) FILTER (WHERE reachable AND json_extract_string(sources, $3) = 'true') AS ok
       FROM collection_attempts WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ`,
      [start, end, `$.${source}.ok`])
    coverage = `${source}: ${polls.ok} successful of ${polls.n} recorded polls. Gaps and older data may lack poll records.`
    switch (report) {
      case 'wan-sla':
        return wanSlaReport(connection, start, end)
      case 'top-devices':
        return topDevicesReport(connection, start, limit, end)
      case 'top-apps':
        return topAppsReport(connection, start, limit, end)
      case 'new-devices':
        return newDevicesReport(connection, start, end)
      case 'threats':
        return threatsReport(connection, range, start, end)
      case 'system':
        return systemReport(connection, range, start, end)
      default:
        throw new Error(`Unknown report: ${report}`)
    }
  })

  return {
    report,
    range,
    start,
    end,
    coverage,
    generatedAt: new Date().toISOString(),
    data: data as AnalyticsReportData[R],
  }
}
