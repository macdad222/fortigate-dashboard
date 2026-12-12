import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { DuckDBInstance } from '@duckdb/node-api'
import { threatsReport } from '../lib/metrics/activity'
import { applyMigrations } from '../lib/metrics/schema'

const start = '2026-03-01T12:00:00.000Z'
const end = '2026-03-01T13:00:00.000Z'
const sources = '{"ips":{"ok":true},"virus":{"ok":true},"webfilter":{"ok":true}}'
const zero = { blocked: 0, detected: 0, malwareBlocked: 0, sitesBlocked: 0 }

async function database(t: TestContext) {
  const db = await DuckDBInstance.create(':memory:')
  const conn = await db.connect()
  t.after(() => {
    conn.closeSync()
    db.closeSync()
  })
  await conn.run("SET TimeZone = 'UTC'")
  await applyMigrations(conn)
  return conn
}

test('threat activity counts only explicit dispositions in [start, end)', async t => {
  const conn = await database(t)
  await conn.run(`INSERT INTO collection_attempts VALUES
    ('${start}', true, '${sources}'), ('${end}', false, '{}')`)
  await conn.run(`INSERT INTO security_events (event_hash, ts, collected_at, type, severity, action) VALUES
    ('before', '2026-03-01 11:59:59+00', '${start}', 'ips', 'low', 'blocked'),
    ('a', '${start}', '${start}', 'ips', 'critical', ' DETECTED '),
    ('b', '2026-03-01 12:01:00+00', '${start}', 'virus', 'high', 'blocked'),
    ('c', '2026-03-01 12:02:00+00', '${start}', 'webfilter', 'low', 'deny'),
    ('d', '2026-03-01 12:03:00+00', '${start}', 'ips', 'critical', 'dropped'),
    ('e', '2026-03-01 12:04:00+00', '${start}', 'virus', 'high', null),
    ('f', '2026-03-01 12:05:00+00', '${start}', 'webfilter', 'low', 'allowed'),
    ('g', '2026-03-01 12:06:00+00', '${start}', 'ips', 'info', 'unblocked'),
    ('after', '${end}', '${end}', 'virus', 'high', 'blocked')`)

  const report = await threatsReport(conn, '1h', start, end)
  assert.deepEqual(report.counts, { blocked: 3, detected: 1, malwareBlocked: 1, sitesBlocked: 1 })
  assert.equal(report.totals.reduce((sum, row) => sum + row.count, 0), 7)
  assert.deepEqual(report.timeline, [
    { timestamp: start, critical: 2, high: 2, medium: 0, low: 1, info: 0 },
    { timestamp: '2026-03-01T12:05:00.000Z', critical: 0, high: 0, medium: 0, low: 1, info: 1 },
  ])
  assert.deepEqual(report.recent.map(event => event.action), [
    'unblocked', 'allowed', null, 'dropped', 'deny', 'blocked', 'DETECTED',
  ])
  assert.match(report.coverage, /rolling memory logs/i)
  assert.match(report.coverage, /IPS: 1\/1 OK/)
  assert.doesNotMatch(report.coverage, /unreachable|legacy/i)
})

test('legacy rows remain visible without inferred actions; delayed logs use collection time for provenance', async t => {
  const conn = await database(t)
  await conn.run(`INSERT INTO security_events (event_hash, ts, collected_at, type, severity, action, message) VALUES
    ('a', '${start}', '${start}', 'webfilter', 'low', 'blocked', 'Blocked: example.test'),
    ('b', '${start}', '${start}', 'ips', 'high', 'detected', 'IPS event')`)
  const legacy = await threatsReport(conn, '1h', start, end)
  assert.deepEqual(legacy.counts, zero)
  assert.match(legacy.coverage, /no collection attempts/i)
  assert.match(legacy.coverage, /legacy/i)
  assert.deepEqual(legacy.recent.map(event => event.action), [null, null])
  assert.equal(legacy.recent.find(event => event.type === 'webfilter')?.message, null)

  await conn.run(`INSERT INTO collection_attempts VALUES ('2026-03-01 12:30:00+00', true, '${sources}')`)
  await conn.run(`INSERT INTO security_events (event_hash, ts, collected_at, type, severity, action) VALUES
    ('c', '2026-03-01 12:01:00+00', '2026-03-01 12:30:00+00', 'virus', 'high', 'block')`)
  const mixed = await threatsReport(conn, '1h', start, end)
  assert.deepEqual(mixed.counts, { ...zero, blocked: 1, malwareBlocked: 1 })
  assert.deepEqual(mixed.recent.map(event => event.action), ['block', null, null])
  assert.match(mixed.coverage, /legacy events \(2\)/i)
})

test('empty windows distinguish no attempts, unreachable devices, failed reads and missing sources', async t => {
  const conn = await database(t)
  const empty = await threatsReport(conn, '1h', start, end)
  assert.deepEqual(empty.counts, zero)
  assert.deepEqual(empty.timeline, [])
  assert.deepEqual(empty.recent, [])
  assert.deepEqual(empty.totals, [])
  assert.match(empty.coverage, /no collection attempts/i)

  await conn.run(`INSERT INTO collection_attempts VALUES ('${start}', false, '{}')`)
  const down = await threatsReport(conn, '1h', start, end)
  assert.match(down.coverage, /unreachable on 1\/1/i)
  await conn.run(`INSERT INTO collection_attempts VALUES
    ('2026-03-01 12:01:00+00', true, '{"ips":{"ok":true},"virus":{"ok":false}}'),
    ('2026-03-01 12:02:00+00', true, '${sources}')`)
  const partial = await threatsReport(conn, '1h', start, end)
  assert.match(partial.coverage, /unreachable on 1\/3/i)
  assert.match(partial.coverage, /IPS: 2\/2 OK/)
  assert.match(partial.coverage, /Antivirus: 1\/2 OK, 1 failed/)
  assert.match(partial.coverage, /Web filter: 1\/2 OK, 1 missing/)
})

test('recent display limit does not cap aggregates or reset the legacy cutoff at window start', async t => {
  const conn = await database(t)
  await conn.run(`INSERT INTO collection_attempts VALUES ('2026-02-28 12:00:00+00', true, '${sources}')`)
  await conn.run(`INSERT INTO security_events (event_hash, ts, collected_at, type, severity, action)
    SELECT i::VARCHAR, '${start}'::TIMESTAMPTZ + i * INTERVAL 1 SECOND, '${end}', 'ips', 'high', 'detected'
    FROM range(60) AS r(i)`)
  const report = await threatsReport(conn, '1h', start, end)
  assert.equal(report.recent.length, 50)
  assert.equal(report.recent[0].timestamp, '2026-03-01T12:00:59.000Z')
  assert.deepEqual(report.totals, [{ type: 'ips', severity: 'high', count: 60 }])
  assert.equal(report.counts.detected, 60)
  assert.equal(report.timeline[0].high, 60)
  assert.match(report.coverage, /no collection attempts/i)
})
