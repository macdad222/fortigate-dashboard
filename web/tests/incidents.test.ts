import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api'
import { classifyWanHealth } from '../lib/incidents'
import {
  getIncidentTimeline, getNotices, getUnusualPacketLoss, recordWanPoll, wanSlaReport,
} from '../lib/metrics/incidents'
import { applyMigrations } from '../lib/metrics/schema'
import type { SDWanHealth } from '../lib/types'

const healthy: SDWanHealth = {
  name: 'probe', interface: 'wan1', status: 'up', latency: 20, jitter: 1, packet_loss: 0, sla_targets_met: [],
}
const degraded = { ...healthy, packet_loss: 4 }
const down = { ...healthy, status: 'down', packet_loss: 100 }
const unknown = { ...healthy, status: 'unknown' }
const at = (seconds: number) => new Date(Date.UTC(2026, 0, 15, 12) + seconds * 1000)
const iso = (seconds: number) => at(seconds).toISOString()

async function database(t: TestContext, persistent = false) {
  const dir = persistent ? mkdtempSync(join(tmpdir(), 'wan-tests-')) : undefined
  const path = dir ? join(dir, 'test.duckdb') : ':memory:'
  let db: DuckDBInstance
  let conn: DuckDBConnection
  const close = () => {
    conn.closeSync()
    db.closeSync()
  }
  const open = async () => {
    db = await DuckDBInstance.create(path)
    conn = await db.connect()
    await conn.run("SET TimeZone = 'UTC'")
    await applyMigrations(conn)
    return conn
  }
  t.after(() => {
    close()
    if (dir) rmSync(dir, { recursive: true, force: true })
  })
  return { conn: await open(), restart: () => { close(); return open() } }
}

// Mirror the writer's transaction, including its separate raw sample append.
async function poll(conn: DuckDBConnection, seconds: number, rows: SDWanHealth[], available = true) {
  await conn.run('BEGIN')
  try {
    for (const row of available ? rows : []) {
      await conn.run('INSERT INTO sdwan_metrics VALUES ($1::TIMESTAMPTZ, $2, $3, $4, $5, $6, $7)',
        [iso(seconds), row.name, row.interface, row.latency, row.jitter, row.packet_loss, row.status])
    }
    await recordWanPoll(conn, at(seconds), rows, available)
    await conn.run('COMMIT')
  } catch (error) {
    await conn.run('ROLLBACK')
    throw error
  }
}

test('strict SLA thresholds and invalid readings', () => {
  assert.equal(classifyWanHealth({ ...healthy, latency: 150, jitter: 50, packet_loss: 3 }), 'healthy')
  assert.equal(classifyWanHealth({ ...healthy, latency: 151 }), 'degraded')
  assert.equal(classifyWanHealth({ ...healthy, jitter: 51 }), 'degraded')
  assert.equal(classifyWanHealth({ ...healthy, packet_loss: NaN }), 'unknown')
  assert.equal(classifyWanHealth(unknown), 'unknown')
  assert.equal(classifyWanHealth(down), 'down')
})

test('pending streaks, open incidents and stable, once-only notices survive a database restart', async t => {
  const db = await database(t, true)
  let conn = db.conn
  const other = { ...healthy, name: 'other' }
  await poll(conn, 0, [degraded, degraded, other])
  await poll(conn, 0, [degraded, other])
  await poll(conn, 30, [down, other])
  assert.deepEqual(await getNotices(conn, at(0)), [])
  conn = await db.restart()
  await poll(conn, 60, [degraded, other])
  await poll(conn, 60, [degraded, other])
  await poll(conn, 90, [down, other])
  const [opened] = await getNotices(conn, at(60))
  assert.ok(opened.id)
  assert.equal(opened.interface, 'FiberInternet')
  assert.equal(opened.healthCheck, 'probe')
  assert.match(opened.message, /FiberInternet.*probe/)
  await poll(conn, 120, [healthy, other])
  conn = await db.restart()
  await poll(conn, 150, [healthy, other])
  await poll(conn, 180, [healthy, other])
  await recordWanPoll(conn, at(60), [down], true)
  const notices = await getNotices(conn, at(0))
  assert.deepEqual(notices[0], opened)
  assert.notEqual(notices[1].id, opened.id)
  assert.deepEqual(notices.map(n => [n.timestamp, n.kind]), [
    [iso(60), 'opened'], [iso(150), 'recovered'],
  ])
  assert.deepEqual(await getNotices(conn, at(61)), [notices[1]])
})

test('gaps, unavailable, omitted and unknown checks break streaks without closing incidents', async t => {
  const { conn } = await database(t)
  await poll(conn, 0, [down])
  await poll(conn, 30, [down])
  await poll(conn, 120, [down])
  await poll(conn, 150, [down])
  await poll(conn, 180, [])
  await poll(conn, 210, [down])
  await poll(conn, 240, [degraded])
  assert.deepEqual(await getNotices(conn, at(0)), [])
  await conn.run('BEGIN')
  await recordWanPoll(conn, at(270), [down], true)
  await conn.run('ROLLBACK')
  assert.deepEqual(await getNotices(conn, at(0)), [])
  await poll(conn, 270, [down])
  await poll(conn, 300, [healthy])
  await poll(conn, 330, [healthy], false)
  await poll(conn, 360, [healthy])
  await poll(conn, 390, [unknown])
  await poll(conn, 420, [healthy])
  await poll(conn, 450, [{ ...healthy, interface: 'a' }])
  await poll(conn, 480, [healthy])
  await poll(conn, 600, [healthy])
  assert.deepEqual((await getNotices(conn, at(0))).map(n => n.kind), ['opened'])
  await poll(conn, 630, [healthy])
  assert.deepEqual((await getNotices(conn, at(0))).map(n => n.kind), ['opened', 'recovered'])
})

test('bounded SLA and merged timeline agree across retries, clipping, misses and long gaps', async t => {
  const { conn } = await database(t)
  await poll(conn, -30, [degraded])
  await poll(conn, 0, [degraded, degraded])
  await poll(conn, 30, [degraded])
  await poll(conn, 60, [healthy])
  await poll(conn, 90, [down])
  await poll(conn, 120, [], false)
  await poll(conn, 150, [unknown])
  await poll(conn, 240, [down])
  await poll(conn, 330, [healthy])
  await poll(conn, 360, [down])
  await conn.run(`INSERT INTO interface_metrics (ts, interface, rx_bytes, tx_bytes) VALUES
    ($1::TIMESTAMPTZ, 'wan1', 10, 20), ($2::TIMESTAMPTZ, 'wan1', 110, 220),
    ($3::TIMESTAMPTZ, 'wan1', 1000, 2000)`, [iso(-30), iso(0), iso(360)])

  const [report] = await wanSlaReport(conn, iso(0), iso(360))
  assert.deepEqual(report, {
    interface: 'FiberInternet', healthCheck: 'probe', samples: 7,
    healthyMinutes: 1, degradedMinutes: 1, downMinutes: 1.5, unknownMinutes: 2.5,
    coveragePct: 350 / 6, uptimePct: 200 / 3.5, outOfSlaPct: 250 / 3.5, outOfSlaMinutes: 2.5,
    avgPacketLossPct: 2, maxPacketLossPct: 4, p50LatencyMs: 20, p95LatencyMs: 20, avgJitterMs: 1,
    downloadBytes: 100, uploadBytes: 200,
  })
  const intervals = await getIncidentTimeline(conn, iso(0), iso(360))
  assert.deepEqual(intervals.map(i => [i.state, i.start, i.end, i.minutes]), [
    ['degraded', iso(0), iso(60), 1],
    ['down', iso(90), iso(120), 0.5],
    ['unknown', iso(120), iso(240), 2],
    ['down', iso(240), iso(300), 1],
    ['unknown', iso(300), iso(330), 0.5],
  ])
  assert.deepEqual(await getIncidentTimeline(conn, iso(-15), iso(15)), [{
    interface: 'FiberInternet', healthCheck: 'probe', state: 'degraded',
    start: iso(-15), end: iso(15), minutes: 0.5,
  }])
})

test('separate links/checks, leading and trailing gaps, and unmeasured windows', async t => {
  const { conn } = await database(t)
  await poll(conn, 30, [healthy, { ...down, name: 'backup' }, { ...unknown, interface: 'a' }])
  const rows = await wanSlaReport(conn, iso(0), iso(120))
  assert.deepEqual(rows.map(r => [r.interface, r.healthCheck, r.uptimePct, r.outOfSlaPct, r.unknownMinutes]), [
    ['SpectrumInternet', 'probe', null, null, 2],
    ['FiberInternet', 'backup', 0, 100, 1],
    ['FiberInternet', 'probe', 100, 0, 1],
  ])
  const missing = await wanSlaReport(conn, iso(120), iso(180))
  assert.equal(missing.length, 3)
  assert.ok(missing.every(r => r.samples === 0 && r.coveragePct === 0 && r.unknownMinutes === 1 &&
    r.uptimePct === null && r.outOfSlaPct === null))
  assert.deepEqual(await getIncidentTimeline(conn, iso(0), iso(30)), [])
})

test('legacy raw rows work before any state exists; invalid metrics never establish coverage', async t => {
  const { conn } = await database(t)
  await conn.run(`INSERT INTO sdwan_metrics VALUES
    ($1::TIMESTAMPTZ, NULL, 'wan1', 155, 10, 0, 'up'),
    ($2::TIMESTAMPTZ, NULL, 'wan1', 10, NULL, 0, 'up'),
    ($3::TIMESTAMPTZ, NULL, 'wan1', 150, 50, 3, 'up'),
    ($4::TIMESTAMPTZ, NULL, 'wan1', 10, 55, 0, 'up')`,
    [iso(-30), iso(15), iso(30), iso(60)])
  const [row] = await wanSlaReport(conn, iso(0), iso(75))
  assert.equal(row.healthCheck, '')
  assert.equal(row.samples, 3)
  assert.equal(row.p50LatencyMs, 80)
  assert.equal(row.coveragePct, 80)
  assert.equal(row.outOfSlaPct, 50)
  const intervals = await getIncidentTimeline(conn, iso(0), iso(75))
  assert.deepEqual(intervals.map(i => [i.state, i.minutes]), [
    ['degraded', 0.25], ['unknown', 0.25], ['degraded', 0.25],
  ])
})

test('unusual loss needs sufficient distinct comparable periods for that check and link', async t => {
  const { conn } = await database(t)
  const addPeriod = async (day: number) => {
    for (const second of [0, 30, 60]) {
      await poll(conn, second - day * 86400, [day === 0 ? degraded : healthy, { ...healthy, name: 'other' }])
    }
  }
  await addPeriod(2)
  await addPeriod(1)
  await addPeriod(0)
  assert.deepEqual(await getUnusualPacketLoss(conn, iso(0), iso(90)), [])
  await addPeriod(3)
  assert.deepEqual(await getUnusualPacketLoss(conn, iso(0), iso(90)), [{
    interface: 'FiberInternet', healthCheck: 'probe', currentLossPct: 4, baselineLossPct: 0, baselinePeriods: 3,
  }])
})
