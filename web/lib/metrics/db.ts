import fs from 'fs'
import path from 'path'
import { DuckDBInstance, type DuckDBConnection, type DuckDBValue } from '@duckdb/node-api'
import { applyMigrations } from './schema'
import { importLegacySqliteHistory } from './legacy-import'

export const METRICS_DB_PATH =
  process.env.METRICS_DB_PATH || path.join(process.cwd(), 'data', 'metrics.duckdb')

// DuckDB allows one read-write process per database file, so the instance is
// cached on globalThis to survive Next.js dev hot reloads within the process.
interface MetricsGlobal {
  instance?: Promise<DuckDBInstance>
  writeQueue: Promise<unknown>
}

const globalStore = globalThis as typeof globalThis & { __fortigateMetrics?: MetricsGlobal }
const metricsGlobal: MetricsGlobal = (globalStore.__fortigateMetrics ??= { writeQueue: Promise.resolve() })

async function openConnection(instance: DuckDBInstance): Promise<DuckDBConnection> {
  const connection = await instance.connect()
  // Timestamps are returned as UTC and day buckets align to UTC midnight
  await connection.run("SET TimeZone = 'UTC'")
  return connection
}

async function initialize(): Promise<DuckDBInstance> {
  fs.mkdirSync(path.dirname(METRICS_DB_PATH), { recursive: true })
  const instance = await DuckDBInstance.create(METRICS_DB_PATH)
  const connection = await openConnection(instance)
  try {
    await applyMigrations(connection)
    await importLegacySqliteHistory(connection)
  } finally {
    connection.closeSync()
  }
  return instance
}

function getInstance(): Promise<DuckDBInstance> {
  if (!metricsGlobal.instance) {
    metricsGlobal.instance = initialize().catch(error => {
      metricsGlobal.instance = undefined
      throw error
    })
  }
  return metricsGlobal.instance
}

export async function withConnection<T>(fn: (connection: DuckDBConnection) => Promise<T>): Promise<T> {
  const connection = await openConnection(await getInstance())
  try {
    return await fn(connection)
  } finally {
    connection.closeSync()
  }
}

// Writes are serialized so collection cycles and maintenance never interleave
// their transactions
export function withWriteTransaction<T>(fn: (connection: DuckDBConnection) => Promise<T>): Promise<T> {
  const run = metricsGlobal.writeQueue.then(() =>
    withConnection(async connection => {
      await connection.run('BEGIN TRANSACTION')
      try {
        const result = await fn(connection)
        await connection.run('COMMIT')
        return result
      } catch (error) {
        await connection.run('ROLLBACK')
        throw error
      }
    })
  )
  metricsGlobal.writeQueue = run.catch(() => undefined)
  return run
}

function toPlain(value: unknown): unknown {
  if (typeof value === 'bigint') return Number(value)
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(toPlain)
  return value
}

export async function queryRows<T>(
  connection: DuckDBConnection,
  sql: string,
  params: DuckDBValue[] = []
): Promise<T[]> {
  const reader = await connection.runAndReadAll(sql, params)
  return reader.getRowObjectsJS().map(
    row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, toPlain(value)])) as T
  )
}

export async function getMeta(connection: DuckDBConnection, key: string): Promise<string | null> {
  const rows = await queryRows<{ value: string }>(
    connection,
    'SELECT value FROM metrics_meta WHERE key = $1',
    [key]
  )
  return rows[0]?.value ?? null
}

export async function setMeta(connection: DuckDBConnection, key: string, value: string): Promise<void> {
  await connection.run(
    `INSERT INTO metrics_meta (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    [key, value]
  )
}
