import type { DuckDBConnection } from '@duckdb/node-api'
import type { ThreatReport, TimeRange } from '@/lib/types'
import { queryRows } from './db'

const BUCKETS: Record<TimeRange, string> = {
  '1h': '5 minutes', '6h': '5 minutes', '24h': '5 minutes',
  '7d': '1 hour', '30d': '1 hour', '90d': '1 day',
}

const WINDOW = 'ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ'

// Earlier collectors supplied default actions. Use ingestion time, not event
// time: a new poll can return older events from the rolling log.
const EVENTS = `WITH events AS (
  SELECT ts, coalesce(type, 'unknown') AS type, coalesce(severity, 'info') AS severity,
         src_ip, dst_ip, message, url, category,
         collected_at >= first_attempt AS tracked,
         CASE WHEN tracked THEN nullif(trim(action), '') END AS disposition
  FROM security_events
  CROSS JOIN (SELECT min(ts) AS first_attempt FROM collection_attempts)
  WHERE ${WINDOW}
)`

const SOURCES = { ips: 'IPS', virus: 'Antivirus', webfilter: 'Web filter' }
type PollGroup = Record<keyof typeof SOURCES, string | null> & { reachable: boolean; n: number }

function describeCoverage(start: string, end: string, polls: PollGroup[], legacy: number): string {
  const attempts = polls.reduce((sum, row) => sum + row.n, 0)
  const down = polls.reduce((sum, row) => sum + (row.reachable ? 0 : row.n), 0)
  const hours = (Date.parse(end) - Date.parse(start)) / 3_600_000
  const label = Number.isInteger(hours) ? `${hours}h` : `${start} to ${end}`
  const notes = [`${label} · Rolling memory logs (up to 20 entries per source per poll) can miss events.`]
  if (!attempts) {
    notes.push('No collection attempts recorded in this window; coverage unknown.')
  } else {
    if (down) notes.push(`FortiGate unreachable on ${down}/${attempts} polls.`)
    if (attempts > down) {
      const sources = Object.entries(SOURCES).map(([key, label]) => {
        let ok = 0
        let failed = 0
        for (const poll of polls) {
          if (!poll.reachable) continue
          const status = poll[key as keyof typeof SOURCES]
          if (status === 'true') ok += poll.n
          if (status === 'false') failed += poll.n
        }
        const missing = attempts - down - ok - failed
        const summary = [`${label}: ${ok}/${attempts - down} OK`]
        if (failed) summary.push(`${failed} failed`)
        if (missing) summary.push(`${missing} missing`)
        return summary.join(', ')
      })
      notes.push(`On reachable polls: ${sources.join('; ')}.`)
    }
  }
  if (legacy) notes.push(`Legacy events (${legacy}) have unverified actions and are excluded from action counts.`)
  return notes.join(' ')
}

export async function threatsReport(
  conn: DuckDBConnection, range: TimeRange, start: string, end: string
): Promise<ThreatReport> {
  const bounds = [start, end]
  const polls = await queryRows<PollGroup>(conn, `
    SELECT reachable, sources->>'$.ips.ok' AS ips, sources->>'$.virus.ok' AS virus,
           sources->>'$.webfilter.ok' AS webfilter, count(*) AS n
    FROM collection_attempts WHERE ${WINDOW}
    GROUP BY ALL`, bounds)

  type Group = ThreatReport['totals'][number] & { blocked: number; detected: number; legacy: number }
  const groups = await queryRows<Group>(conn, `${EVENTS}
    SELECT type, severity, count(*) AS count,
           count(*) FILTER (WHERE lower(disposition) IN
             ('block', 'blocked', 'deny', 'denied', 'drop', 'dropped', 'drop_session')) AS blocked,
           count(*) FILTER (WHERE lower(disposition) IN ('detect', 'detected')) AS detected,
           count(*) FILTER (WHERE tracked IS NOT TRUE) AS legacy
    FROM events
    GROUP BY ALL ORDER BY count DESC, type, severity`, bounds)

  const counts = { blocked: 0, detected: 0, malwareBlocked: 0, sitesBlocked: 0 }
  let legacy = 0
  for (const group of groups) {
    counts.blocked += group.blocked
    counts.detected += group.detected
    if (group.type === 'virus') counts.malwareBlocked += group.blocked
    if (group.type === 'webfilter') counts.sitesBlocked += group.blocked
    legacy += group.legacy
  }
  const totals = groups.map(({ type, severity, count }) => ({ type, severity, count }))
  const timeline = await queryRows<ThreatReport['timeline'][number]>(conn, `${EVENTS}
    SELECT time_bucket($3::INTERVAL, ts) AS timestamp,
           count(*) FILTER (WHERE severity = 'critical') AS critical,
           count(*) FILTER (WHERE severity = 'high') AS high,
           count(*) FILTER (WHERE severity = 'medium') AS medium,
           count(*) FILTER (WHERE severity = 'low') AS low,
           count(*) FILTER (WHERE severity = 'info') AS info
    FROM events
    GROUP BY ALL ORDER BY timestamp`, [...bounds, BUCKETS[range]])
  const recent = await queryRows<ThreatReport['recent'][number]>(conn, `${EVENTS}
    SELECT ts AS timestamp, type, severity, src_ip AS "srcIp", dst_ip AS "dstIp",
           disposition AS action, url, category,
           CASE WHEN tracked IS NOT TRUE AND
                     (message LIKE 'Blocked: %' OR message = 'Malware detected')
                THEN NULL ELSE message END AS message
    FROM events
    ORDER BY ts DESC LIMIT 50`, bounds)

  return { start, end, totals, timeline, recent, counts, coverage: describeCoverage(start, end, polls, legacy) }
}
