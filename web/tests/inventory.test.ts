import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { DuckDBInstance } from '@duckdb/node-api'
import { GET, PATCH } from '../app/api/devices/route'
import type { DashboardData, DHCPLease, WifiClient } from '../lib/types'
import {
  INVENTORY_SCHEMA, newDevicesReport, nicknameUpdate, setDeviceNickname, topDevicesReport, upsertDevices,
} from '../lib/metrics/inventory'
import { applyMigrations } from '../lib/metrics/schema'

const a = '02:00:00:00:00:aa'
const b = '02:00:00:00:00:bb'
const c = '02:00:00:00:00:cc'
const ip = '192.0.2.1'
const at = (minute: number) => new Date(Date.UTC(2026, 1, 1, 0, minute))
const iso = (minute: number) => at(minute).toISOString()

async function database(t: TestContext, migrate = true) {
  const instance = await DuckDBInstance.create(':memory:')
  const conn = await instance.connect()
  t.after(() => { conn.closeSync(); instance.closeSync() })
  if (migrate) await applyMigrations(conn)
  return conn
}

function poll(wifi: boolean, dhcp: boolean, overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    system: null, interfaces: [], sdwan: [], security: null, recentThreats: [],
    wifiClients: [], dhcpLeases: [], switchClients: [], topApplications: [], topDevices: [],
    sources: { wifi: { ok: wifi, lastSuccess: null }, dhcp: { ok: dhcp, lastSuccess: null } },
    ...overrides,
  }
}

function wifi(mac: string): WifiClient {
  return {
    mac, ip, hostname: 'Unknown', ssid: 'Lab', vap_name: '', signal: -60, noise: -90,
    snr: 30, channel: 6, bandwidth_rx: 0, bandwidth_tx: 0, connected_time: 1,
  }
}

function lease(mac: string): DHCPLease {
  return { mac, ip, status: 'leased', interface: 'lan', expiry: 1, hostname: 'printer' }
}

test('legacy migration archives ports and normalizes duplicate MAC keys without losing history', async t => {
  const conn = await database(t, false)
  await conn.run(`
    CREATE TABLE devices (
      device_key VARCHAR PRIMARY KEY, mac VARCHAR, source VARCHAR, ip VARCHAR, hostname VARCHAR,
      ssid VARCHAR, switch_name VARCHAR, port VARCHAR, first_seen TIMESTAMPTZ NOT NULL,
      last_seen TIMESTAMPTZ NOT NULL, baseline BOOLEAN NOT NULL DEFAULT false
    );
    INSERT INTO devices (device_key, mac, source, first_seen, last_seen, baseline) VALUES
      ('switch:s:1', NULL, 'switch', '${iso(0)}', '${iso(2)}', true),
      ('${a}', '${a}', 'wifi', '${iso(1)}', '${iso(3)}', false),
      ('${b}', '${b}', 'wifi', '${iso(2)}', '${iso(2)}', false),
      ('0200000000BB', '0200000000BB', 'wifi', '${iso(3)}', '${iso(3)}', false);
    BEGIN TRANSACTION;
    ${INVENTORY_SCHEMA}
    COMMIT;
  `)
  assert.equal((await conn.runAndReadAll('SELECT * FROM devices_v1')).getRowObjectsJS().length, 4)
  assert.equal((await conn.runAndReadAll('SELECT * FROM devices')).getRowObjectsJS().length, 2)
  const rows = await newDevicesReport(conn, iso(0), iso(5))
  assert.deepEqual(rows.map(row => [row.mac, row.firstSeen, row.lastSeen]), [[b, iso(2), iso(3)]])
})

test('switch ports and failed polls do not establish baselines; each source starts independently', async t => {
  const conn = await database(t)
  const failed = poll(false, false, {
    wifiClients: [wifi(c)], dhcpLeases: [lease(c)],
    switchClients: [{ port: 'p1', switch_name: 's', mac: '', ip: '', hostname: 'Port p1', status: 'up', vlan: 1 }],
  })
  assert.equal(await upsertDevices(conn, failed, at(0)), 0)
  assert.equal(await upsertDevices(conn, poll(true, false, { wifiClients: [wifi(a)] }), at(1)), 1)
  const recovery = poll(true, true, { wifiClients: [wifi(a), wifi(c)], dhcpLeases: [lease(b), lease(c)] })
  await upsertDevices(conn, recovery, at(2))
  await upsertDevices(conn, recovery, at(3))
  assert.deepEqual(await newDevicesReport(conn, iso(0), iso(4)), [])
  assert.deepEqual((await conn.runAndReadAll('SELECT mac, baseline FROM devices ORDER BY mac')).getRowsJS(),
    [[a, true], [b, true], [c, true]])
})

test('successful empty baseline, duplicates, retries, confirmation and half-open windows', async t => {
  const conn = await database(t)
  await upsertDevices(conn, poll(true, true), at(0))
  const first = poll(true, true, {
    wifiClients: [wifi('02-00-00-00-00-AA'), wifi('00:00:00:00:00:00'), wifi('unknown')],
    dhcpLeases: [lease(a), { ...lease(b), status: 'expired' }],
  })
  assert.equal(await upsertDevices(conn, first, at(1)), 1)
  await upsertDevices(conn, first, at(1))
  assert.deepEqual(await newDevicesReport(conn, iso(0), iso(5)), [])
  await upsertDevices(conn, first, at(2))
  assert.deepEqual(await newDevicesReport(conn, iso(0), iso(2)), [])
  assert.deepEqual(await newDevicesReport(conn, iso(2), iso(5)), [])
  const [row] = await newDevicesReport(conn, iso(1), iso(3))
  assert.deepEqual([row.deviceKey, row.hostname, row.ssid, row.source], [a, 'printer', 'Lab', 'wifi'])
})

test('anonymous nickname reads and writes require sign-in', async () => {
  const url = 'http://localhost/api/devices'
  assert.equal((await GET(new Request(url))).status, 401)
  assert.equal((await PATCH(new Request(url, { method: 'PATCH' }))).status, 401)
})

test('nickname updates require a known MAC, persist through polls and can be cleared', async t => {
  const conn = await database(t)
  const update = (nickname: unknown) => nicknameUpdate({ deviceKey: a.toUpperCase(), nickname })
  assert.equal(nicknameUpdate({ deviceKey: 'switch:s:p1', nickname: 'x' }), null)
  for (const invalid of ['x'.repeat(65), 'bad\nname', 12, undefined]) assert.equal(update(invalid), null)
  assert.deepEqual(update("  Sam's PC "), { deviceKey: a, nickname: "Sam's PC" })
  assert.deepEqual(update('   '), { deviceKey: a, nickname: null })
  assert.equal(await setDeviceNickname(conn, a, 'unknown'), false)
  await upsertDevices(conn, poll(true, true), at(0))
  const data = poll(true, true, { dhcpLeases: [lease(a)] })
  await upsertDevices(conn, data, at(1))
  assert.equal(await setDeviceNickname(conn, a, "Sam's PC"), true)
  await upsertDevices(conn, data, at(2))
  assert.equal((await newDevicesReport(conn, iso(0), iso(3)))[0].hostname, "Sam's PC")
  await setDeviceNickname(conn, a, null)
  assert.equal((await newDevicesReport(conn, iso(0), iso(3)))[0].hostname, 'printer')
})

test('rank by sampled MAC, combine addresses per poll and never infer old identities from reused IPs', async t => {
  const conn = await database(t)
  await upsertDevices(conn, poll(true, true, { dhcpLeases: [lease(a)] }), at(0))
  await setDeviceNickname(conn, a, 'Kitchen')
  await conn.run(`
    INSERT INTO device_traffic (ts, ip, mac, sent_bytes, rcvd_bytes, sessions) VALUES
      ('${iso(0)}', '${ip}', '${c}', 999, 999, 1),
      ('${iso(1)}', '${ip}', '${a.toUpperCase()}', 20, 10, 1),
      ('${iso(1)}', '192.0.2.2', '0200000000aa', 30, 10, 2),
      ('${iso(2)}', '192.0.2.3', '${a}', 10, 20, 1),
      ('${iso(2)}', '${ip}', '${b}', 10, 10, 2),
      ('${iso(2)}', '${ip}', NULL, 1, 1, 1),
      ('${iso(3)}', '${ip}', '${c}', 999, 999, 1);
  `)
  const rows = await topDevicesReport(conn, iso(1), 10, iso(3))
  assert.deepEqual(rows.map(row => [row.mac, row.hostname, row.presencePct]), [
    [a, 'Kitchen', 100], [b, null, 50], [null, null, 50],
  ])
  const top = rows[0]
  assert.deepEqual([top.ip, top.avgSentBytes, top.avgRcvdBytes, top.peakBytes, top.avgSessions, top.lastSeen],
    ['192.0.2.3', 30, 20, 70, 2, iso(2)])
  assert.equal(rows[1].avgSentBytes, 5)
  assert.equal((await topDevicesReport(conn, iso(1), 1, iso(3))).length, 1)
})
