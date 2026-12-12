import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, stat, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { DuckDBInstance } from '@duckdb/node-api'
import Database from 'better-sqlite3'
import type { StorageHealth } from '../app/api/health/storage/route'

test('storage health distinguishes missing stores, no polls, stale polls and unreachable polls', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'storage-health-'))
  const sqlite = join(dir, 'test.db')
  const duckdb = join(dir, 'test.duckdb')
  // node:test isolates this file. Set both overrides before loading any app modules.
  process.env.DATABASE_PATH = sqlite
  process.env.METRICS_DB_PATH = duckdb
  process.env.METRICS_RETENTION_DAYS = '17'
  process.env.JWT_SECRET = 'synthetic-test-only'
  process.env.ENCRYPTION_SECRET = 'synthetic-test-only'
  t.after(async () => {
    const store = globalThis as typeof globalThis & { __fortigateMetrics?: { instance?: Promise<DuckDBInstance> } }
    const instance = await store.__fortigateMetrics?.instance
    instance?.closeSync()
    await rm(dir, { recursive: true, force: true })
  })

  const { GET } = await import('../app/api/health/storage/route')
  const { setMeta, withConnection } = await import('../lib/metrics/db')
  const url = 'https://dashboard.invalid/api/health/storage'
  assert.equal((await GET(new Request(url))).status, 401)
  assert.deepEqual(await readdir(dir), [])
  const { createToken } = await import('../lib/auth')
  const token = await createToken({ id: 1, username: 'fixture', role: 'admin', createdAt: '', lastLogin: null })
  const request = new Request(url, { headers: { cookie: `fortigate-session=${token}` } })
  async function health(): Promise<StorageHealth> {
    const response = await GET(request)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control')!, /no-store/)
    const body = await response.text()
    assert.ok(!body.includes(dir) && !body.includes('private-fixture'))
    return JSON.parse(body)
  }

  const missing = await health()
  assert.equal(missing.metrics, null)
  assert.equal(missing.sqlite.readable, false)
  assert.deepEqual(await readdir(dir), ['secrets.json'])

  const db = new Database(sqlite)
  db.exec(`CREATE TABLE settings (value TEXT); INSERT INTO settings VALUES ('private-fixture')`)
  db.close()
  await withConnection(connection => setMeta(connection, 'other', 'private-fixture'))
  const empty = await health()
  assert.equal(empty.sqlite.readable, true)
  assert.equal(empty.sqlite.bytes, (await stat(sqlite)).size)
  assert.equal(empty.duckdb.readable, true)
  assert.equal(empty.duckdb.bytes, (await stat(duckdb)).size)
  assert.equal(empty.metrics?.ageSeconds, null)
  assert.equal(empty.metrics?.reachable, null)
  assert.equal(empty.retentionDays, 17)

  const previous = new Date(Date.now() - 180_000).toISOString()
  await withConnection(async connection => {
    await connection.run(`INSERT INTO collection_attempts VALUES ($1, true, '{}')`, [previous])
    await setMeta(connection, 'maintenance_last_run', previous)
    await setMeta(connection, 'rollup_until', previous)
  })
  const stale = await health()
  assert.equal(stale.metrics?.stale, true)
  assert.equal(stale.metrics?.lastMaintenanceAt, previous)
  assert.equal(stale.metrics?.rollupUntil, previous)
  assert.ok((stale.metrics?.ageSeconds ?? 0) >= 180)

  await unlink(sqlite)
  await withConnection(async connection => {
    await connection.run(`INSERT INTO collection_attempts VALUES (now(), false, '{"private-fixture": false}')`)
  })
  const current = await health()
  assert.equal(current.sqlite.readable, false)
  assert.equal(current.metrics?.stale, false)
  assert.equal(current.metrics?.reachable, false)
  assert.equal(current.metrics?.lastReachableAt, previous)
})
