import type { DuckDBConnection } from '@duckdb/node-api'
import { getMeta, queryRows, setMeta, withWriteTransaction } from './db'
import { interfaceRatesCte } from './sql'

export const RETENTION_DAYS = Math.max(1, Number(process.env.METRICS_RETENTION_DAYS) || 90)

// Do not combine a partially retained raw hour with its hourly rollup.
export function rollupSplit(start: Date, now = new Date()): string | null {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000)
  cutoff.setUTCMinutes(0, 0, 0)
  cutoff.setUTCHours(cutoff.getUTCHours() + 1)
  return start < cutoff ? cutoff.toISOString() : null
}

const MAINTENANCE_INTERVAL_MS = 60 * 60 * 1000
const LAST_RUN_KEY = 'maintenance_last_run'
// Exclusive end of the newest hour already rolled up
const ROLLUP_UNTIL_KEY = 'rollup_until'

const ROLLED_UP_TABLES = ['interface_metrics', 'sdwan_metrics', 'system_metrics', 'client_counts']
const RAW_ONLY_TABLES = ['collection_attempts', 'client_snapshots', 'device_traffic', 'app_traffic', 'vpn_status', 'hardware_metrics', 'security_events']

async function earliestRawHour(connection: DuckDBConnection): Promise<string | null> {
  const [row] = await queryRows<{ earliest: string | null }>(
    connection,
    `SELECT date_trunc('hour', min(ts)) AS earliest FROM (
       ${ROLLED_UP_TABLES.map(table => `SELECT min(ts) AS ts FROM ${table}`).join(' UNION ALL ')}
     )`
  )
  return row?.earliest ?? null
}

async function rollupHours(connection: DuckDBConnection, from: string, until: string): Promise<void> {
  const params = [from, until]

  await connection.run(
    `INSERT OR REPLACE INTO interface_metrics_1h
     WITH ${interfaceRatesCte('$1::TIMESTAMPTZ', '$2::TIMESTAMPTZ')}
     SELECT
       time_bucket(INTERVAL 1 HOUR, ts) AS bucket,
       interface,
       avg(rx_rate), avg(tx_rate), max(rx_rate), max(tx_rate),
       sum(rx_delta), sum(tx_delta),
       count(*)
     FROM interface_rates
     GROUP BY ALL`,
    params
  )

  await connection.run(
    `INSERT OR REPLACE INTO sdwan_metrics_1h
     SELECT
       time_bucket(INTERVAL 1 HOUR, ts) AS bucket,
       coalesce(health_check, '') AS health_check,
       interface,
       avg(latency) FILTER (WHERE status = 'up'),
       quantile_cont(latency, 0.95) FILTER (WHERE status = 'up'),
       max(latency) FILTER (WHERE status = 'up'),
       avg(jitter) FILTER (WHERE status = 'up'),
       avg(packet_loss) FILTER (WHERE status = 'up'),
       max(packet_loss) FILTER (WHERE status = 'up'),
       count(*),
       count(*) FILTER (WHERE status = 'up')
     FROM sdwan_metrics
     WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ
     GROUP BY ALL`,
    params
  )

  await connection.run(
    `INSERT OR REPLACE INTO system_metrics_1h
     SELECT
       time_bucket(INTERVAL 1 HOUR, ts) AS bucket,
       avg(cpu), max(cpu), avg(memory), max(memory), avg(disk),
       avg(sessions), max(sessions),
       count(*)
     FROM system_metrics
     WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ
     GROUP BY ALL`,
    params
  )

  await connection.run(
    `INSERT OR REPLACE INTO client_counts_1h
     SELECT
       time_bucket(INTERVAL 1 HOUR, ts) AS bucket,
       avg(wifi_clients), avg(switch_clients), max(wifi_clients), max(switch_clients),
       count(*)
     FROM client_counts
     WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ
     GROUP BY ALL`,
    params
  )
}

async function applyRetention(connection: DuckDBConnection, now: Date, rolledUntil: string | null): Promise<void> {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString()

  // Raw rows are only removed once their hour is safely in the rollups
  if (rolledUntil) {
    const rolledCutoff = rolledUntil < cutoff ? rolledUntil : cutoff
    for (const table of ROLLED_UP_TABLES) {
      await connection.run(`DELETE FROM ${table} WHERE ts < $1::TIMESTAMPTZ`, [rolledCutoff])
    }
  }
  for (const table of RAW_ONLY_TABLES) {
    await connection.run(`DELETE FROM ${table} WHERE ts < $1::TIMESTAMPTZ`, [cutoff])
  }
}

// Rolls up completed hours and enforces retention at most once per hour
export function runMaintenanceIfDue(now = new Date()): Promise<boolean> {
  return withWriteTransaction(async connection => {
    const lastRun = await getMeta(connection, LAST_RUN_KEY)
    if (lastRun && now.getTime() - Date.parse(lastRun) < MAINTENANCE_INTERVAL_MS) {
      return false
    }

    const currentHour = new Date(now)
    currentHour.setUTCMinutes(0, 0, 0)
    const until = currentHour.toISOString()

    let from = await getMeta(connection, ROLLUP_UNTIL_KEY)
    if (!from) from = await earliestRawHour(connection)

    let rolledUntil: string | null = from
    if (from && from < until) {
      await rollupHours(connection, from, until)
      await setMeta(connection, ROLLUP_UNTIL_KEY, until)
      rolledUntil = until
    }

    await applyRetention(connection, now, rolledUntil)
    await setMeta(connection, LAST_RUN_KEY, now.toISOString())
    return true
  })
}
