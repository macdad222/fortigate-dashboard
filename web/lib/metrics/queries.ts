import type { DuckDBConnection } from '@duckdb/node-api'
import type {
  AnalyticsReportData,
  AnalyticsReportName,
  AnalyticsResponse,
  BandwidthRecord,
  ClientCountRecord,
  HistoricalAppRow,
  HistoricalDeviceRow,
  NewDeviceRow,
  SDWanRecord,
  SystemReport,
  ThreatReport,
  TimeRange,
  TrendData,
  WanSlaRow,
} from '@/lib/types'
import { interfaceDisplayName, interfaceRawName } from '@/lib/fortigate/aliases'
import { queryRows, withConnection } from './db'
import { RETENTION_DAYS } from './maintenance'
import { SDWAN_SLA, interfaceRatesCte } from './sql'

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
         coalesce(sum(rx_bytes), 0) AS rx_bytes,
         coalesce(sum(tx_bytes), 0) AS tx_bytes,
         coalesce(sum(avg_rx_rate * samples) / nullif(sum(samples), 0), 0) AS rx_rate,
         coalesce(sum(avg_tx_rate * samples) / nullif(sum(samples), 0), 0) AS tx_rate
       FROM hourly
       WHERE $2::VARCHAR IS NULL OR interface = $2
       GROUP BY ALL
       ORDER BY timestamp`
    : `WITH ${interfaceRatesCte('$1::TIMESTAMPTZ')}
       SELECT
         time_bucket(INTERVAL '${bucket}', ts) AS timestamp,
         interface,
         coalesce(sum(rx_delta), 0) AS rx_bytes,
         coalesce(sum(tx_delta), 0) AS tx_bytes,
         coalesce(avg(rx_rate), 0) AS rx_rate,
         coalesce(avg(tx_rate), 0) AS tx_rate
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
       coalesce(sum(latency * up_samples) / nullif(sum(up_samples), 0), 0) AS latency,
       coalesce(sum(jitter * up_samples) / nullif(sum(up_samples), 0), 0) AS jitter,
       coalesce(sum(packet_loss * up_samples) / nullif(sum(up_samples), 0), 0) AS packet_loss,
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
    status: up_fraction >= 0.5 ? 'up' : 'down',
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
       round(sum(wifi * samples) / sum(samples))::INTEGER AS wifi_clients,
       round(sum(switch * samples) / sum(samples))::INTEGER AS switch_clients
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

async function wanSlaReport(connection: DuckDBConnection, start: string): Promise<WanSlaRow[]> {
  const rows = await queryRows<WanSlaRow>(
    connection,
    `WITH ${interfaceRatesCte('$1::TIMESTAMPTZ')},
     sla AS (
       SELECT
         interface,
         count(*) AS samples,
         100.0 * count(*) FILTER (WHERE status = 'up') / count(*) AS uptime_pct,
         quantile_cont(latency, 0.5) FILTER (WHERE status = 'up') AS p50_latency,
         quantile_cont(latency, 0.95) FILTER (WHERE status = 'up') AS p95_latency,
         avg(jitter) FILTER (WHERE status = 'up') AS avg_jitter,
         avg(packet_loss) FILTER (WHERE status = 'up') AS avg_loss,
         max(packet_loss) FILTER (WHERE status = 'up') AS max_loss,
         100.0 * count(*) FILTER (
           WHERE status <> 'up' OR latency > $2 OR packet_loss > $3 OR jitter > $4
         ) / count(*) AS out_of_sla_pct,
         epoch(max(ts) - min(ts)) / 60 AS span_minutes
       FROM sdwan_metrics
       WHERE ts >= $1::TIMESTAMPTZ
       GROUP BY interface
     ),
     usage AS (
       SELECT interface, sum(rx_delta) AS download_bytes, sum(tx_delta) AS upload_bytes
       FROM interface_rates
       GROUP BY interface
     )
     SELECT
       sla.interface,
       samples,
       uptime_pct AS "uptimePct",
       p50_latency AS "p50LatencyMs",
       p95_latency AS "p95LatencyMs",
       avg_jitter AS "avgJitterMs",
       avg_loss AS "avgPacketLossPct",
       max_loss AS "maxPacketLossPct",
       out_of_sla_pct AS "outOfSlaPct",
       out_of_sla_pct / 100 * span_minutes AS "outOfSlaMinutes",
       coalesce(download_bytes, 0) AS "downloadBytes",
       coalesce(upload_bytes, 0) AS "uploadBytes"
     FROM sla
     LEFT JOIN usage USING (interface)
     ORDER BY sla.interface`,
    [start, SDWAN_SLA.latencyMs, SDWAN_SLA.packetLossPct, SDWAN_SLA.jitterMs]
  )
  return rows.map(row => ({ ...row, interface: interfaceDisplayName(row.interface) }))
}

async function topDevicesReport(connection: DuckDBConnection, start: string, limit: number): Promise<HistoricalDeviceRow[]> {
  return queryRows<HistoricalDeviceRow>(
    connection,
    `WITH polls AS (
       SELECT count(DISTINCT ts) AS n FROM device_traffic WHERE ts >= $1::TIMESTAMPTZ
     ),
     per_device AS (
       SELECT
         ip,
         arg_max(hostname, ts) AS hostname,
         arg_max(mac, ts) AS mac,
         count(*) AS polls_seen,
         sum(sent_bytes) AS sent,
         sum(rcvd_bytes) AS rcvd,
         max(sent_bytes + rcvd_bytes) AS peak,
         avg(sessions) AS avg_sessions,
         max(ts) AS last_seen
       FROM device_traffic
       WHERE ts >= $1::TIMESTAMPTZ
       GROUP BY ip
     )
     SELECT
       d.ip,
       coalesce(d.hostname, inv.hostname) AS hostname,
       coalesce(d.mac, inv.mac) AS mac,
       100.0 * d.polls_seen / polls.n AS "presencePct",
       d.sent / polls.n AS "avgSentBytes",
       d.rcvd / polls.n AS "avgRcvdBytes",
       d.peak AS "peakBytes",
       d.avg_sessions AS "avgSessions",
       d.last_seen AS "lastSeen"
     FROM per_device d
     CROSS JOIN polls
     LEFT JOIN (
       SELECT ip, arg_max(hostname, last_seen) AS hostname, arg_max(mac, last_seen) AS mac
       FROM devices WHERE ip IS NOT NULL GROUP BY ip
     ) inv ON inv.ip = d.ip
     ORDER BY d.sent + d.rcvd DESC
     LIMIT $2`,
    [start, limit]
  )
}

async function topAppsReport(connection: DuckDBConnection, start: string, limit: number): Promise<HistoricalAppRow[]> {
  return queryRows<HistoricalAppRow>(
    connection,
    `WITH polls AS (
       SELECT count(DISTINCT ts) AS n FROM app_traffic WHERE ts >= $1::TIMESTAMPTZ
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
     WHERE ts >= $1::TIMESTAMPTZ
     GROUP BY app_id
     ORDER BY sum(sent_bytes + rcvd_bytes) DESC
     LIMIT $2`,
    [start, limit]
  )
}

async function newDevicesReport(connection: DuckDBConnection, start: string): Promise<NewDeviceRow[]> {
  return queryRows<NewDeviceRow>(
    connection,
    `SELECT
       device_key AS "deviceKey", mac, source, ip, hostname, ssid,
       switch_name AS "switchName", port,
       first_seen AS "firstSeen", last_seen AS "lastSeen"
     FROM devices
     WHERE NOT baseline AND first_seen >= $1::TIMESTAMPTZ
     ORDER BY first_seen DESC
     LIMIT 200`,
    [start]
  )
}

async function threatsReport(connection: DuckDBConnection, range: TimeRange, start: string): Promise<ThreatReport> {
  const totals = await queryRows<ThreatReport['totals'][number]>(
    connection,
    `SELECT type, severity, count(*) AS count
     FROM security_events
     WHERE ts >= $1::TIMESTAMPTZ
     GROUP BY ALL
     ORDER BY count DESC`,
    [start]
  )
  const timeline = await queryRows<ThreatReport['timeline'][number]>(
    connection,
    `SELECT
       time_bucket(INTERVAL '${RANGES[range].bucket === '1 minute' ? '5 minutes' : RANGES[range].bucket}', ts) AS timestamp,
       count(*) FILTER (WHERE severity = 'critical') AS critical,
       count(*) FILTER (WHERE severity = 'high') AS high,
       count(*) FILTER (WHERE severity = 'medium') AS medium,
       count(*) FILTER (WHERE severity = 'low') AS low,
       count(*) FILTER (WHERE severity = 'info') AS info
     FROM security_events
     WHERE ts >= $1::TIMESTAMPTZ
     GROUP BY ALL
     ORDER BY timestamp`,
    [start]
  )
  const recent = await queryRows<ThreatReport['recent'][number]>(
    connection,
    `SELECT
       ts AS timestamp, type, severity, src_ip AS "srcIp", dst_ip AS "dstIp",
       action, message, url, category
     FROM security_events
     WHERE ts >= $1::TIMESTAMPTZ
     ORDER BY ts DESC
     LIMIT 50`,
    [start]
  )
  return { totals, timeline, recent }
}

async function systemReport(connection: DuckDBConnection, range: TimeRange, start: string): Promise<SystemReport> {
  const [summary] = await queryRows<SystemReport['summary']>(
    connection,
    `SELECT
       avg(cpu) AS "avgCpu", max(cpu) AS "maxCpu",
       avg(memory) AS "avgMemory", max(memory) AS "maxMemory",
       avg(sessions) AS "avgSessions", max(sessions) AS "maxSessions"
     FROM system_metrics
     WHERE ts >= $1::TIMESTAMPTZ`,
    [start]
  )
  const temperatures = await queryRows<SystemReport['temperatures'][number]>(
    connection,
    `SELECT sensor, avg(value) AS avg, max(value) AS max
     FROM hardware_metrics
     WHERE kind = 'temperature' AND ts >= $1::TIMESTAMPTZ
     GROUP BY sensor
     ORDER BY max DESC`,
    [start]
  )
  const timeline = await queryRows<SystemReport['timeline'][number]>(
    connection,
    `SELECT
       time_bucket(INTERVAL '${RANGES[range].bucket}', ts) AS timestamp,
       avg(cpu) AS cpu, avg(memory) AS memory, avg(sessions) AS sessions
     FROM system_metrics
     WHERE ts >= $1::TIMESTAMPTZ
     GROUP BY ALL
     ORDER BY timestamp`,
    [start]
  )
  return { summary, temperatures, timeline }
}

// Reports read raw rows, so they cover at most METRICS_RETENTION_DAYS
export async function getAnalyticsReport<R extends AnalyticsReportName>(
  report: R,
  range: TimeRange,
  limit = 10
): Promise<AnalyticsResponse<R>> {
  const start = rangeStart(range).toISOString()

  const data = await withConnection(async (connection): Promise<AnalyticsReportData[AnalyticsReportName]> => {
    switch (report) {
      case 'wan-sla':
        return wanSlaReport(connection, start)
      case 'top-devices':
        return topDevicesReport(connection, start, limit)
      case 'top-apps':
        return topAppsReport(connection, start, limit)
      case 'new-devices':
        return newDevicesReport(connection, start)
      case 'threats':
        return threatsReport(connection, range, start)
      case 'system':
        return systemReport(connection, range, start)
      default:
        throw new Error(`Unknown report: ${report}`)
    }
  })

  return {
    report,
    range,
    start,
    generatedAt: new Date().toISOString(),
    data: data as AnalyticsReportData[R],
  }
}
