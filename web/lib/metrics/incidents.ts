export { INCIDENT_SCHEMA } from './incident-schema'
import type { DuckDBConnection } from '@duckdb/node-api'
import { interfaceDisplayName } from '../fortigate/aliases'
import {
  advanceWanIncident, classifyWanHealth, WAN_MAX_GAP_SECONDS,
  type WanInterval, type WanLossAnomaly, type WanNotice, type WanProgress,
} from '../incidents'
import type { SDWanHealth, WanSlaRow } from '../types'
import { queryRows } from './db'
import { interfaceRatesCte, SDWAN_SLA } from './sql'

interface PollState extends WanProgress {
  interface: string
  healthCheck: string
  lastPoll: string
  observed: boolean
}

function key(iface: string, check: string): string {
  return JSON.stringify([iface, check])
}

// The snapshot writer owns both the transaction and the raw sdwan_metrics rows.
// Call even on failed polls, with available=false and no synthetic measurements.
export async function recordWanPoll(
  connection: DuckDBConnection, ts: Date, rows: SDWanHealth[], available: boolean
): Promise<void> {
  const previous = await queryRows<PollState>(connection, `
    SELECT interface, health_check AS "healthCheck", last_poll AS "lastPoll",
           observed, is_open AS "open", streak FROM wan_poll_state
  `)
  // A poll is one complete snapshot. Ignore replays, including late retries.
  if (previous.some(row => Date.parse(row.lastPoll) >= ts.getTime())) return

  const pairs = new Map(previous.map(row => [key(row.interface, row.healthCheck), row]))
  const measurements = new Map<string, SDWanHealth>()
  for (const row of available ? rows : []) {
    const id = key(row.interface, row.name)
    if (measurements.has(id)) continue
    measurements.set(id, row)
    if (!pairs.has(id)) {
      pairs.set(id, {
        interface: row.interface, healthCheck: row.name, lastPoll: ts.toISOString(),
        observed: false, open: false, streak: 0,
      })
    }
  }

  for (const [id, prior] of Array.from(pairs)) {
    const row = measurements.get(id)
    const state = row ? classifyWanHealth(row) : 'unknown'
    const consecutive = ts.getTime() - Date.parse(prior.lastPoll) <= WAN_MAX_GAP_SECONDS * 1000
    const next = advanceWanIncident(prior, state, consecutive)
    const params = [ts.toISOString(), prior.interface, prior.healthCheck]
    if (!row && prior.observed) {
      await connection.run('INSERT INTO wan_missing VALUES ($1::TIMESTAMPTZ, $2, $3)', params)
    }
    if (next.open !== prior.open) {
      await connection.run(
        `INSERT INTO wan_notices (ts, interface, health_check, kind) VALUES ($1::TIMESTAMPTZ, $2, $3, $4)`,
        [...params, next.open ? 'opened' : 'recovered']
      )
    }
    await connection.run(
      `INSERT INTO wan_poll_state (interface, health_check, first_seen, last_poll, observed, is_open, streak)
       VALUES ($2, $3, $1::TIMESTAMPTZ, $1::TIMESTAMPTZ, $4, $5, $6)
       ON CONFLICT (interface, health_check) DO UPDATE SET
         last_poll = excluded.last_poll, observed = excluded.observed,
         is_open = excluded.is_open, streak = excluded.streak`,
      [...params, !!row, next.open, next.streak]
    )
  }
}

export async function getNotices(connection: DuckDBConnection, since: Date): Promise<WanNotice[]> {
  const rows = await queryRows<Omit<WanNotice, 'message'>>(
    connection,
    `SELECT id::VARCHAR AS id, ts AS "timestamp", interface, health_check AS "healthCheck", kind
     FROM wan_notices WHERE ts >= $1::TIMESTAMPTZ ORDER BY ts, interface, health_check`,
    [since.toISOString()]
  )
  return rows.map(row => {
    const iface = interfaceDisplayName(row.interface)
    const reason = row.kind === 'opened'
      ? 'outside SLA for 3 consecutive polls'
      : 'recovered after 2 healthy polls'
    return { ...row, interface: iface, message: `${iface} (${row.healthCheck}): ${reason}` }
  })
}

// Match classifyWanHealth, including null legacy measurements. Use the first
// row per poll just as the writer does; retries must not weight the statistics.
function samplesCte(from: string, until: string): string {
  return `
    samples AS (
      SELECT ts, interface, coalesce(health_check, '') AS health_check, latency, jitter, packet_loss,
        CASE
          WHEN lower(status) = 'down' THEN 'down'
          WHEN lower(status) = 'up' AND isfinite(latency) AND latency >= 0
            AND isfinite(jitter) AND jitter >= 0 AND packet_loss BETWEEN 0 AND 100
          THEN CASE WHEN latency > ${SDWAN_SLA.latencyMs} OR jitter > ${SDWAN_SLA.jitterMs}
                      OR packet_loss > ${SDWAN_SLA.packetLossPct} THEN 'degraded' ELSE 'healthy' END
          ELSE 'unknown'
        END AS state
      FROM sdwan_metrics
      WHERE ts >= ${from} AND ts < ${until}
      QUALIFY row_number() OVER (
        PARTITION BY interface, coalesce(health_check, ''), ts ORDER BY rowid
      ) = 1
    )`
}

const startTs = '$1::TIMESTAMPTZ'
const endTs = '$2::TIMESTAMPTZ'
const maxGap = `INTERVAL ${WAN_MAX_GAP_SECONDS} SECOND`
const lookback = `${startTs} - ${maxGap}`

// One partition of the requested window per link/check, shared by both reports.
// An unknown seed covers leading gaps and whole windows with no observations.
// A pre-window poll can contribute time but never enters the sample statistics.
const intervalsCte = `
  ${samplesCte(lookback, endTs)},
  pairs AS (
    SELECT interface, health_check FROM samples
    UNION
    SELECT interface, health_check FROM wan_poll_state WHERE first_seen < ${endTs}
  ),
  points AS (
    SELECT interface, health_check, ts, state FROM samples WHERE ts > ${lookback}
    UNION ALL
    SELECT interface, health_check, ts, 'unknown' FROM wan_missing
      WHERE ts > ${lookback} AND ts < ${endTs}
    UNION ALL
    SELECT interface, health_check, ${lookback}, 'unknown' FROM pairs
  ),
  spans AS (
    SELECT interface, health_check, state, greatest(ts, ${startTs}) AS begins,
           ts + ${maxGap} AS expires,
           lead(ts, 1, ${endTs}) OVER (PARTITION BY interface, health_check ORDER BY ts) AS ends
    FROM points
  ),
  intervals AS (
    SELECT interface, health_check, state, begins, least(expires, ends) AS ends
    FROM spans WHERE begins < least(expires, ends)
    UNION ALL
    SELECT interface, health_check, 'unknown', expires, ends FROM spans WHERE expires < ends
  )`

function displayNames<T extends { interface: string }>(rows: T[]): T[] {
  return rows.map(row => ({ ...row, interface: interfaceDisplayName(row.interface) }))
}

export async function wanSlaReport(
  connection: DuckDBConnection, start: string, end: string
): Promise<WanSlaRow[]> {
  const rows = await queryRows<WanSlaRow>(
    connection,
    `WITH ${intervalsCte}, ${interfaceRatesCte(startTs, endTs)},
     durations AS (
       SELECT interface, health_check,
         sum(IF(state = 'healthy', ms, 0)) AS healthy,
         sum(IF(state = 'degraded', ms, 0)) AS degraded,
         sum(IF(state = 'down', ms, 0)) AS down_ms,
         sum(IF(state = 'unknown', ms, 0)) AS missing,
         sum(IF(state <> 'unknown', ms, 0)) AS measured
       FROM (SELECT *, epoch_ms(ends) - epoch_ms(begins) AS ms FROM intervals)
       GROUP BY interface, health_check
     ),
     stats AS (
       SELECT interface, health_check, count(*) AS sample_count,
         quantile_cont(latency, 0.5) FILTER (WHERE state IN ('healthy', 'degraded')) AS "p50LatencyMs",
         quantile_cont(latency, 0.95) FILTER (WHERE state IN ('healthy', 'degraded')) AS "p95LatencyMs",
         avg(jitter) FILTER (WHERE state IN ('healthy', 'degraded')) AS "avgJitterMs",
         avg(packet_loss) FILTER (WHERE state IN ('healthy', 'degraded')) AS "avgPacketLossPct",
         max(packet_loss) FILTER (WHERE state IN ('healthy', 'degraded')) AS "maxPacketLossPct"
       FROM samples WHERE ts >= ${startTs} GROUP BY interface, health_check
     ),
     usage AS (
       SELECT interface, sum(rx_delta) AS downloaded, sum(tx_delta) AS uploaded
       FROM interface_rates GROUP BY interface
     )
     SELECT interface, health_check AS "healthCheck", coalesce(sample_count, 0) AS samples,
       healthy / 60000 AS "healthyMinutes", degraded / 60000 AS "degradedMinutes",
       down_ms / 60000 AS "downMinutes", missing / 60000 AS "unknownMinutes",
       100.0 * measured / (measured + missing) AS "coveragePct",
       100.0 * (healthy + degraded) / nullif(measured, 0) AS "uptimePct",
       100.0 * (degraded + down_ms) / nullif(measured, 0) AS "outOfSlaPct",
       (degraded + down_ms) / 60000 AS "outOfSlaMinutes",
       "p50LatencyMs", "p95LatencyMs", "avgJitterMs", "avgPacketLossPct", "maxPacketLossPct",
       downloaded AS "downloadBytes", uploaded AS "uploadBytes"
     FROM durations LEFT JOIN stats USING (interface, health_check) LEFT JOIN usage USING (interface)
     ORDER BY interface, health_check`,
    [start, end]
  )
  return displayNames(rows)
}

export async function getIncidentTimeline(
  connection: DuckDBConnection, start: string, end: string
): Promise<WanInterval[]> {
  const rows = await queryRows<WanInterval>(
    connection,
    `WITH ${intervalsCte},
     runs AS (
       SELECT *, row_number() OVER (PARTITION BY interface, health_check ORDER BY begins)
               - row_number() OVER (PARTITION BY interface, health_check, state ORDER BY begins) AS run_id
       FROM intervals
     )
     SELECT interface, health_check AS "healthCheck", state,
       min(begins) AS "start", max(ends) AS "end",
       (epoch_ms(max(ends)) - epoch_ms(min(begins))) / 60000 AS minutes
     FROM runs WHERE state <> 'healthy'
     GROUP BY interface, health_check, state, run_id
     ORDER BY "start", interface, health_check`,
    [start, end]
  )
  return displayNames(rows)
}

// Compare up-link loss to the same UTC window on seven earlier days. For
// multi-day reports, shift by whole days far enough to avoid overlapping windows.
export async function getUnusualPacketLoss(
  connection: DuckDBConnection, start: string, end: string
): Promise<WanLossAnomaly[]> {
  const duration = Date.parse(end) - Date.parse(start)
  const strideDays = Math.ceil(duration / 86_400_000)
  const earliest = new Date(Date.parse(start) - 7 * strideDays * 86_400_000)
  const rows = await queryRows<WanLossAnomaly>(
    connection,
    `WITH ${samplesCte('$3::TIMESTAMPTZ', endTs)},
     periods AS (
       SELECT i, i * $4::INTEGER * INTERVAL 24 HOUR AS shift FROM range(8) t(i)
     ),
     averages AS (
       SELECT interface, health_check, i, avg(packet_loss) AS loss
       FROM samples JOIN periods ON ts >= ${startTs} - shift AND ts < ${endTs} - shift
       WHERE state IN ('healthy', 'degraded')
       GROUP BY interface, health_check, i
       HAVING count(*) >= $5
     )
     SELECT interface, health_check AS "healthCheck",
       max(loss) FILTER (WHERE i = 0) AS "currentLossPct",
       avg(loss) FILTER (WHERE i > 0) AS "baselineLossPct",
       count(*) FILTER (WHERE i > 0) AS "baselinePeriods"
     FROM averages GROUP BY interface, health_check
     HAVING "baselinePeriods" >= 3 AND "currentLossPct" > "baselineLossPct"
       + greatest(1.0, 3 * stddev_samp(loss) FILTER (WHERE i > 0))
     ORDER BY interface, health_check`,
    // Require at least three observations and half the nominal 30s polls per period.
    [start, end, earliest.toISOString(), strideDays, Math.max(3, Math.ceil(duration / 60_000))]
  )
  return displayNames(rows)
}
