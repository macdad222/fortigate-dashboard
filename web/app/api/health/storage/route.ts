import { stat } from 'node:fs/promises'
import path from 'node:path'
import Database from 'better-sqlite3'
import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth'
import { METRICS_DB_PATH, queryRows, withConnection } from '@/lib/metrics/db'
import { RETENTION_DAYS } from '@/lib/metrics/maintenance'

export const dynamic = 'force-dynamic'

const SQLITE_PATH = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'fortigate.db')

async function size(file: string, optional = false) {
  try {
    const info = await stat(file)
    return info.isFile() ? info.size : null
  } catch (error) {
    return optional && (error as NodeJS.ErrnoException).code === 'ENOENT' ? 0 : null
  }
}

function sqliteReadable() {
  try {
    const db = new Database(SQLITE_PATH, { readonly: true, fileMustExist: true })
    try {
      db.prepare('SELECT 1 FROM settings LIMIT 1').get()
      return true
    } finally {
      db.close()
    }
  } catch {
    return false
  }
}

interface MetricsSummary {
  lastAttemptAt: string | null
  lastReachableAt: string | null
  reachable: boolean | null
  schemaVersion: number
  lastMaintenanceAt: string | null
  rollupUntil: string | null
}

async function metricsSummary() {
  return withConnection(async connection => {
    const [row] = await queryRows<MetricsSummary>(connection, `
      SELECT max(ts) AS "lastAttemptAt", max(ts) FILTER (WHERE reachable) AS "lastReachableAt",
             arg_max(reachable, ts) AS reachable,
             (SELECT max(version) FROM schema_migrations) AS "schemaVersion",
             (SELECT value FROM metrics_meta WHERE key = 'maintenance_last_run') AS "lastMaintenanceAt",
             (SELECT value FROM metrics_meta WHERE key = 'rollup_until') AS "rollupUntil"
      FROM collection_attempts
    `)
    return row
  })
}

// A failed probe is data: the other store may still be readable.
async function storageHealth() {
  const [sqliteBytes, sqliteWal, metricsBytes, metricsWal] = await Promise.all([
    size(SQLITE_PATH), size(`${SQLITE_PATH}-wal`, true),
    size(METRICS_DB_PATH), size(`${METRICS_DB_PATH}.wal`, true),
  ])
  // Avoid creating an empty metrics DB from a status request.
  const metrics = metricsBytes ? await metricsSummary().catch(() => null) : null
  const ageSeconds = metrics?.lastAttemptAt
    ? Math.max(0, Math.floor((Date.now() - Date.parse(metrics.lastAttemptAt)) / 1000))
    : null

  return {
    sqlite: { readable: sqliteReadable(), bytes: sqliteBytes, walBytes: sqliteWal },
    duckdb: { readable: !!metrics, bytes: metricsBytes, walBytes: metricsWal },
    retentionDays: RETENTION_DAYS,
    metrics: metrics && { ...metrics, ageSeconds, stale: ageSeconds !== null && ageSeconds > 90 },
  }
}

export type StorageHealth = Awaited<ReturnType<typeof storageHealth>>

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!await getSessionFromRequest(request)) {
    return NextResponse.json({ error: 'Sign in to view storage health.' }, { status: 401, headers })
  }
  return NextResponse.json(await storageHealth(), { headers })
}
