import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reportWindow } from '../lib/metrics/windows'
import { executeToolCall, type ToolHandlers } from '../lib/voice-agent/tools'
import { normalizeSecurityLogs } from '../lib/fortigate/normalize'
import type { DashboardData, TimeRange } from '../lib/types'
import { lastBriefingEnd, rememberBriefing } from '../lib/briefing-cursor'

test('a late morning read preserves the interval since the overnight report ended', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const memory = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => memory.get(key), setItem: (key: string, value: string) => memory.set(key, value),
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const morning = '2026-03-09T12:00:00.000Z'
  rememberBriefing(morning)
  rememberBriefing('2026-03-08T12:00:00.000Z')
  assert.equal(lastBriefingEnd(), morning)
  assert.equal(reportWindow(new URLSearchParams({ period: 'since', since: lastBriefingEnd()! }),
    new Date('2026-03-09T17:00Z')).start, morning)
})

test('calendar windows follow the home clock, including both DST changes', () => {
  for (const [date, hours] of [['2026-03-09', 23], ['2026-11-02', 25]] as const) {
    const window = reportWindow(new URLSearchParams('period=yesterday'), new Date(`${date}T12:00Z`), 'America/Chicago')
    assert.equal(Date.parse(window.end) - Date.parse(window.start), hours * 3600000)
  }
  assert.throws(() => reportWindow(new URLSearchParams('period=nonsense')))
  assert.throws(() => reportWindow(new URLSearchParams('start=2026-01-01T00:00Z&end=2025-01-01T00:00Z')))
})

test('snapshot cache joins concurrent reads and manual refresh preserves last success', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'fg-snapshot-'))
  const previous = process.env.DATABASE_PATH
  process.env.DATABASE_PATH = join(dir, 'test.db')
  t.after(() => {
    if (previous) process.env.DATABASE_PATH = previous
    else delete process.env.DATABASE_PATH
    rmSync(dir, { recursive: true, force: true })
  })
  let attempts = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/wifi/client')) {
      if (++attempts === 2) return new Response(null, { status: 503 })
      return Response.json({ results: [] })
    }
    return Response.json({ results: url.endsWith('/system/status') ? { hostname: 'test' } : [] })
  })
  const { fetchSnapshot } = await import('../lib/fortigate/snapshot')
  const [one, two] = await Promise.all([fetchSnapshot(true), fetchSnapshot(true)])
  assert.equal(one, two)
  assert.equal(await fetchSnapshot(), one)
  assert.equal(await fetchSnapshot('collector'), one)
  assert.equal(one.data.sources?.wifi.ok, true)
  const next = await fetchSnapshot(true)
  assert.equal(next.data.sources?.wifi.ok, false)
  assert.equal(next.data.sources?.wifi.lastSuccess, one.data.collectedAt)
  assert.equal(attempts, 2)
})

test('poll → DuckDB → reports → voice and interval bookmark, without a live firewall', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'fg-monitor-'))
  process.env.DATABASE_PATH = join(dir, 'empty.db')
  process.env.METRICS_DB_PATH = join(dir, 'metrics.duckdb')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { writeSnapshot } = await import('../lib/metrics/write')
  const { getAnalyticsReport, getTrendData, currentThroughput } = await import('../lib/metrics/queries')
  const { heartbeat, briefing, callQuality, timeline } = await import('../lib/metrics/monitor')
  const { withConnection, queryRows } = await import('../lib/metrics/db')
  const now = new Date()
  const time = (seconds: number) => new Date(+now + seconds * 1000)
  const start = time(-150).toISOString()
  const end = now.toISOString()
  const window = { start, end, range: '1h' as const }
  const logs = normalizeSecurityLogs({ results: Array.from({ length: 9 }, (_, i) => ({
    eventtime: +time(-105 + i), msg: 'test',
  })) }, null, { results: Array.from({ length: 18 }, (_, i) => ({
    eventtime: +time(-130 + i), action: i < 3 ? 'blocked' : undefined, msg: 'test',
  })) })
  assert.equal(logs.length, 27)
  const snapshot = (index: number): DashboardData => ({
    collectedAt: time(-150 + index * 30).toISOString(),
    system: { hostname: 'test', serial: 'test', version: 'fixture', build: 1, uptime: 180, cpu_usage: 1, memory_usage: 2, disk_usage: 3 },
    sources: { wifi: { ok: false, lastSuccess: null }, webfilter: { ok: true, lastSuccess: start }, sdwan: { ok: true, lastSuccess: start } },
    sdwan: [{ interface: 'wan1', name: 'check', latency: 15, packet_loss: index < 3 ? 8 : 0, status: 'up', jitter: 4, sla_targets_met: [] }],
    interfaces: [{ name: 'wan1', link: true, status: 'up', ip: '', speed: 1000, duplex: 'full',
      rx_bytes: index * 30000000, tx_bytes: index * 3000, tx_errors: 0, rx_errors: 0, tx_packets: 2, rx_packets: 2 }],
    wifiClients: [], switchClients: [], topDevices: [], topApplications: [], securityLogs: logs, security: null, recentThreats: [],
  })
  for (const i of [0, 1, 2, 2, 3, 4]) {
    const data = snapshot(i)
    await writeSnapshot({ data, collectedAt: new Date(data.collectedAt!) })
  }
  const data = snapshot(4)
  data.throughput = await withConnection(c => currentThroughput(c, now))
  assert.equal(data.throughput?.downloadBps, 8_000_000)
  const report = await getAnalyticsReport('threats', '1h', 10, window)
  assert.equal(report.data.counts.blocked, 3)
  assert.equal(report.data.recent.length, 27)
  assert.ok((await getTrendData('1h')).clients.every(item => item.wifi_clients === null))
  data.activity = report.data
  for (const name of ['top-devices', 'top-apps', 'system', 'new-devices', 'wan-sla'] as const) {
    assert.equal((await getAnalyticsReport(name, '1h', 10, window)).end, end)
  }
  const brief = await withConnection(async c => {
    const [counts] = await queryRows<{ n: number; wifi: number }>(c, 'SELECT count(*) AS n, count(wifi_clients) AS wifi FROM client_counts')
    assert.deepEqual(counts, { n: 5, wifi: 0 })
    assert.deepEqual((await heartbeat(c, now)).notices.map(n => n.kind), ['opened', 'recovered'])
    const result = await briefing(c, window)
    assert.match(result.summary, /recovered/)
    assert.deepEqual(result.incidents, (await timeline(c, window)).intervals)
    assert.equal(result.incidents[0].minutes, 1.5)
    const comparison = await callQuality(c, window)
    assert.ok(comparison.samples.some(row => row.portUtilizationPct === 0.8 && row.downloadMbps === 8))
    assert.match(comparison.summary, /Correlation only/)
    assert.equal((await briefing(c, window, 'Starlink')).incidents.length, 0)
    return result
  })
  let shown = ''
  const handlers: ToolHandlers = {
    getDashboardData: () => data, changeTimeRange() {}, refreshDashboard() {}, show: url => { shown = url },
    view: { chart: 'bandwidth', range: '1h' },
  }
  for (const range of ['1h', '90d'] as TimeRange[]) {
    handlers.view.range = range
    const result = await executeToolCall('get_current_speeds', {}, handlers)
    assert.equal(result.currentDownloadBps, 8_000_000)
    assert.match(result.summary, /30 seconds/)
  }
  assert.match((await executeToolCall('get_wifi_clients', {}, handlers)).summary, /unavailable/)
  assert.match((await executeToolCall('get_security_stats', {}, handlers)).summary, /3 explicitly blocked/)
  const { GET: history } = await import('../app/api/history/route')
  const route = (url: string) => history(new Request(new URL(url, 'http://localhost')))
  const viaApi = t.mock.method(globalThis, 'fetch', route)
  const chart = await (await route(`/api/history?${new URLSearchParams({ start, end, interface: 'FiberInternet' })}`)).json()
  handlers.view = { ...chart.window, chart: 'bandwidth', wan: 'FiberInternet' }
  const trend = await executeToolCall('explain_bandwidth_chart', {}, handlers)
  assert.equal(trend.evidence?.start, start)
  assert.equal(trend.evidence?.end, end)
  assert.match(trend.summary, /120.00 MB/)
  assert.match(trend.summary, /peak 8 Mbps/)
  assert.equal(chart.bandwidth.reduce((n: number, row: { rx_bytes: number | null }) => n + (row.rx_bytes ?? 0), 0), 120000000)
  handlers.bandwidthChart = chart.bandwidthChart
  const plotted = await executeToolCall('explain_bandwidth_chart', {}, handlers)
  assert.equal(plotted.evidence?.source, 'Displayed bandwidth chart')
  assert.deepEqual(plotted.totals, trend.totals)
  assert.equal(viaApi.mock.callCount(), 1)
  handlers.lastEvidence = plotted.evidence
  handlers.bandwidthChart = undefined
  await executeToolCall('show_evidence', { focus: 'download_peak' }, handlers)
  const peak = new URL(shown, 'http://localhost')
  assert.equal(peak.hash, '#bandwidth')
  const zoom = await (await route(`/api/history?${peak.searchParams}`)).json()
  assert.equal(zoom.window.start, trend.evidence?.targets?.download_peak?.start)
  assert.equal(zoom.window.end, trend.evidence?.targets?.download_peak?.end)
  assert.equal(zoom.bandwidth.length, 1)
  assert.equal(zoom.bandwidth[0].rx_rate, 1000000)
  for (const bad of ['mode=invalid', 'mode=history&interface=internal', 'start=invalid', 'period=invalid']) {
    assert.equal((await route(`/api/history?${bad}`)).status, 400)
  }
  viaApi.mock.restore()
  handlers.view = { chart: 'bandwidth', range: '1h' }
  const shorter = { ...brief.incidents[0], minutes: 0.5, start: time(-60).toISOString(), end: time(-30).toISOString() }
  const { longestIncidents } = await import('../lib/metrics/monitor')
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    ...brief, incidents: longestIncidents([shorter, ...brief.incidents]),
  }))
  const spoken = await executeToolCall('get_briefing', { range: 'overnight' }, handlers)
  handlers.lastEvidence = spoken.evidence
  await executeToolCall('show_evidence', { incident: 1 }, handlers)
  const bookmark = new URL(shown, 'http://localhost')
  assert.equal(bookmark.searchParams.get('start'), brief.incidents[0].start)
  assert.equal(bookmark.searchParams.get('end'), brief.incidents[0].end)
  assert.equal(bookmark.searchParams.get('wan'), 'FiberInternet')
  data.collectedAt = time(-600).toISOString()
  assert.match((await executeToolCall('get_current_speeds', {}, handlers)).summary, /stale/)
  await writeSnapshot({ data: snapshot(0), collectedAt: now })
  assert.equal(await withConnection(c => currentThroughput(c, time(1))), null)
  await writeSnapshot({ data: { ...data, system: null }, collectedAt: time(30) })
  assert.equal((await withConnection(c => heartbeat(c, time(30)))).lastPoll, time(30).toISOString())
})
