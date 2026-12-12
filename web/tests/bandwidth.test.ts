import assert from 'node:assert/strict'
import test from 'node:test'
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api'
import { combineBandwidth, formatRate, peakLabel } from '../lib/bandwidth'
import { bandwidthReport, bandwidthBuckets } from '../lib/metrics/bandwidth'
import { applyMigrations } from '../lib/metrics/schema'
import { precedingWindow, reportWindow, type ReportWindow } from '../lib/metrics/windows'
import { executeToolCall, voiceAgentTools, type ToolHandlers } from '../lib/voice-agent/tools'

const origin = Date.parse('2025-06-03T17:00:00Z')
const iso = (seconds: number) => new Date(origin + seconds * 1000).toISOString()
const window: ReportWindow = { start: iso(0), end: iso(120), range: '1h' }

async function replay(run: (db: DuckDBConnection) => Promise<void>) {
  const instance = await DuckDBInstance.create(':memory:')
  const db = await instance.connect()
  try {
    await db.run("SET TimeZone = 'UTC'")
    await applyMigrations(db)
    await run(db)
  } finally {
    db.closeSync()
    instance.closeSync()
  }
}

async function pair(db: DuckDBConnection, wan: string, offset: number, down: number, up: number) {
  await db.run(`INSERT INTO interface_metrics (ts, interface, rx_bytes, tx_bytes)
    VALUES ($1::TIMESTAMPTZ, $2, $3, $4)`, [iso(offset), wan, down, up])
}

test('voice peaks match simultaneous chart points, not independent WAN maxima or LAN traffic', () => replay(async db => {
  for (const [wan, first, second] of [['wan1', 8, 1], ['a', 1, 6], ['internal', 100, 100]] as const) {
    await pair(db, wan, -30, 0, 0)
    for (const i of [0, 1, 2, 3]) {
      await pair(db, wan, i * 30, 3750000 * (Math.min(i + 1, 2) * first + Math.max(i - 1, 0) * second), (i + 1) * 15)
    }
    await pair(db, wan, 120, 9e9, 9e9)
  }
  const report = await bandwidthReport(db, 'chart', window)
  const points = combineBandwidth((await bandwidthBuckets(db, window, null)).filter(p => p.interface !== 'internal'))
  assert.deepEqual(points.map(p => p.rx_rate! * 8 / 1e6), [9, 7])
  assert.ok('atPeak' in report)
  assert.deepEqual(report.atPeak.download?.map(row => row.mbps), [8, 1, null])
  assert.equal(report.totals.download?.averageMbps, 8)
  assert.equal(report.totals.download?.peak.mbps, 9)
  assert.equal(report.totals.download?.bytes, 120000000)
  assert.equal(report.totals.upload?.bytes, 120)
  assert.equal(report.busiest?.name, 'FiberInternet')
  assert.equal(report.links.find(l => l.name === 'Starlink')?.download, null)
  assert.deepEqual(report.targets.download_peak?.start, iso(0))
  const fiber = await bandwidthReport(db, 'history', window, 'FiberInternet')
  assert.equal(fiber.totals.download?.peak.mbps, 8)
  assert.equal(fiber.targets.download_peak?.wan, 'FiberInternet')
  assert.equal(fiber.totals.download?.coveragePct, 100)
  assert.equal(fiber.totals.download?.bytes, 67500000)
  await assert.rejects(bandwidthReport(db, 'history', window, 'internal'), RangeError)
}))

test('voice reads the plotted snapshot without refetching, even when new samples arrive', t => replay(async db => {
  for (const [name, rate] of [['wan1', 1234567], ['a', 1000000]] as const) {
    await pair(db, name, -30, 0, 0)
    await pair(db, name, 0, rate * 30, 1500)
  }
  const chart = await bandwidthReport(db, 'chart', window)
  assert.ok('trend' in chart)
  const handlers: ToolHandlers = {
    bandwidthChart: chart, view: { ...window, chart: 'bandwidth', fixed: true },
    getDashboardData: () => null, changeTimeRange() {}, refreshDashboard() {}, show() {},
  }
  await pair(db, 'wan1', 60, 1e9, 2e9)
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Must not requery the chart') })
  for (const name of ['get_current_view', 'get_bandwidth_history', 'explain_bandwidth_chart']) {
    const answer = await executeToolCall(name, {}, handlers)
    assert.ok(answer.summary.includes(peakLabel(chart.totals.download!.peak)))
    assert.ok(answer.summary.includes(formatRate(2234567)))
    assert.match(answer.summary, /17\.88 Mbps/)
    assert.match(answer.summary, /800 bps/)
    assert.equal(answer.evidence?.targets?.download_peak?.start, iso(0))
    assert.deepEqual(answer.atPeak, chart.atPeak)
  }
  handlers.view.chart = 'clients'
  const line = await executeToolCall('explain_bandwidth_chart', { interface_name: 'Fiber' }, handlers)
  assert.match(line.summary, /9\.88 Mbps/)
  assert.equal(line.evidence?.targets?.download_peak?.wan, 'FiberInternet')
  assert.equal(line.atPeak, undefined)
  handlers.bandwidthChart = null
  assert.match((await executeToolCall('explain_bandwidth_chart', {}, handlers)).summary, /not loaded/)
}))

test('the biggest rise is bookmarkable and a returning WAN does not create a rise', () => replay(async db => {
  for (let i = 0; i < 6; i++) {
    await pair(db, 'wan1', (i - 1) * 30, 3750000 * (i + Math.max(0, i - 4)), 0)
    if (i >= 2) await pair(db, 'a', (i - 1) * 30, 37500000 * i, 0)
  }
  const result = await bandwidthReport(db, 'chart', { ...window, end: iso(180) })
  assert.ok('trend' in result)
  assert.equal(result.trend.download.largestRise?.increaseMbps, 1)
  assert.equal(result.targets.spike?.start, iso(120))
}))

test('counter resets, gaps and no history stay unknown; measured idle traffic remains zero', () => replay(async db => {
  await pair(db, 'wan1', -30, 5000, 123)
  await pair(db, 'wan1', 0, 1000, 123)
  await pair(db, 'wan1', 600, 1000000, 50000)
  const report = await bandwidthReport(db, 'history', { ...window, end: iso(620) }, 'FiberInternet')
  assert.equal(report.totals.download, null)
  assert.equal(report.totals.upload?.bytes, 0)
  assert.equal(report.totals.upload?.peak.mbps, 0)
  const empty = await bandwidthReport(db, 'history', window, 'Starlink')
  assert.equal(empty.totals.upload, null)
  assert.match(empty.summary, /no valid bandwidth/)
  const sparse = await bandwidthReport(db, 'anomalies', window, 'FiberInternet')
  assert.match(sparse.summary, /Insufficient/)
}))

test('comparison uses observed bytes with coverage and zero-baseline guards', () => replay(async db => {
  const prior = precedingWindow(window, '1h')
  assert.equal(prior.start, iso(-120))
  for (let i = 0; i <= 8; i++) {
    await pair(db, 'wan1', -150 + 30 * i, 1000 * (i + Math.max(i - 4, 0)), 100 * Math.max(i - 4, 0))
  }
  const result = await bandwidthReport(db, 'compare', window, 'FiberInternet', prior)
  assert.ok('change' in result)
  assert.equal(result.change.download?.percent, 100)
  assert.equal(result.byWan[0].change.download?.percent, 100)
  assert.equal(result.change.upload?.percent, null)
  assert.equal(result.targets.previous?.end, iso(0))
  await db.run('DELETE FROM interface_metrics WHERE ts < $1::TIMESTAMPTZ', [iso(-60)])
  const incomplete = await bandwidthReport(db, 'compare', window, 'FiberInternet', prior)
  assert.ok('change' in incomplete)
  assert.equal(incomplete.change.download, null)
}))

test('home calendar comparisons honor DST, Monday boundaries and shorter months', () => {
  const zone = 'America/Chicago'
  const compare = (period: string, date: string) => {
    const current = reportWindow(new URLSearchParams({ period }), new Date(date), zone)
    return precedingWindow(current, period, zone)
  }
  const today = compare('today', '2026-03-08T17:00Z')
  assert.equal(today.start, '2026-03-07T06:00:00.000Z')
  assert.equal(today.end, '2026-03-07T18:00:00.000Z')
  const week = compare('this_week', '2026-12-11T18:00Z')
  assert.equal(week.start, '2026-11-30T06:00:00.000Z')
  assert.equal(week.end, '2026-12-04T18:00:00.000Z')
  const month = compare('this_month', '2026-03-31T16:00Z')
  assert.equal(month.start, '2026-02-01T06:00:00.000Z')
  assert.equal(month.end, '2026-03-01T06:00:00.000Z')
})

test('spikes need three comparable days on the same link, not adjacent hours or another WAN', () => replay(async db => {
  const minute = async (day: number, wan: string, mbps: number, offset = 0) => {
    for (const i of [0, 1, 2]) await pair(db, wan, -86400 * day + offset + (i - 1) * 30, 3750000 * i * mbps, 0)
  }
  await minute(0, 'wan1', 80)
  await minute(1, 'wan1', 8)
  await minute(2, 'wan1', 8)
  await minute(3, 'a', 8)
  await minute(4, 'wan1', 8, 3600)
  const sparse = await bandwidthReport(db, 'anomalies', window)
  assert.match(sparse.summary, /Insufficient/)
  await minute(3, 'wan1', 8)
  const result = await bandwidthReport(db, 'anomalies', window)
  assert.ok('anomalies' in result)
  assert.equal(result.anomalies.count, 1)
  assert.equal(result.anomalies.spikes[0].baselineMbps, 8)
  assert.deepEqual(result.targets.spike, { start: iso(0), end: iso(60), wan: 'FiberInternet' })
}))

test('hourly data is never duplicated or included beyond the selected end', () => replay(async db => {
  await db.run(`INSERT INTO interface_metrics_1h (bucket, interface, rx_bytes, tx_bytes, avg_rx_rate, avg_tx_rate, samples)
    VALUES ($1::TIMESTAMPTZ, 'wan1', 3600000000, 0, 1000000, 0, 120),
           ($2::TIMESTAMPTZ, 'wan1', 7200000000, 0, 2000000, 0, 120)`, [iso(0), iso(3600)])
  await pair(db, 'wan1', 0, 0, 0)
  await pair(db, 'wan1', 30, 60000000, 0)
  const result = await bandwidthReport(db, 'history', { ...window, end: iso(3600) }, 'FiberInternet')
  assert.equal(result.bucketSeconds, 3600)
  assert.equal(result.targets.download_peak?.end, iso(3600))
  assert.equal(result.totals.download?.bytes, 3600000000)
  assert.equal(result.totals.download?.peak.mbps, 8)
  assert.match(result.coverage, /rollup/)
}))

test('all four voice tools use exact chart or named periods; peak links and device follow-ups preserve bounds', async t => {
  const requests: URL[] = []
  let opened = ''
  const handlers: ToolHandlers = {
    view: { ...window, chart: 'bandwidth', wan: 'FiberInternet' },
    getDashboardData: () => null, changeTimeRange() {}, refreshDashboard() {}, show(url) { opened = url },
  }
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    requests.push(new URL(url, 'https://dashboard.test'))
    return Response.json({ ...window, summary: 'fixture', coverage: 'fixture', data: [],
      targets: { download_peak: { start: iso(60), end: iso(120), wan: 'FiberInternet' } } })
  })
  for (const [tool, mode] of Object.entries({ get_bandwidth_history: 'history', compare_bandwidth: 'compare',
    get_bandwidth_anomalies: 'anomalies', explain_bandwidth_chart: 'chart' })) {
    assert.ok(voiceAgentTools.some(d => d.name === tool))
    const result = await executeToolCall(tool, {}, handlers)
    handlers.lastEvidence = result.evidence
    const query = requests.at(-1)!
    assert.equal(query.pathname, '/api/history')
    assert.equal(query.searchParams.get('start'), window.start)
    assert.equal(query.searchParams.get('end'), window.end)
    assert.equal(query.searchParams.get('interface'), 'FiberInternet')
    assert.equal(query.searchParams.get('mode'), mode)
  }
  await executeToolCall('show_evidence', { focus: 'download_peak' }, handlers)
  const link = new URL(opened, 'https://dashboard.test')
  assert.equal(link.hash, '#bandwidth')
  assert.equal(link.searchParams.get('wan'), 'FiberInternet')
  assert.equal(link.searchParams.get('start'), iso(60))
  for (const tool of ['get_historical_top_devices', 'get_historical_top_apps']) {
    const result = await executeToolCall(tool, { focus: 'download_peak' }, handlers)
    handlers.lastEvidence = result.evidence
    assert.equal(requests.at(-1)?.searchParams.get('start'), iso(60))
    assert.equal(requests.at(-1)?.searchParams.get('end'), iso(120))
    assert.equal(requests.at(-1)?.searchParams.has('wan'), false)
  }
  opened = ''
  await executeToolCall('show_evidence', { focus: 'download_peak' }, handlers)
  assert.equal(opened, link.pathname + link.search + link.hash)
  await executeToolCall('get_bandwidth_history', { interface_name: 'port1' }, handlers)
  assert.equal(requests.at(-1)?.searchParams.get('interface'), 'Starlink')
  const ambiguous = await executeToolCall('get_bandwidth_history', { interface_name: 'internet' }, handlers)
  assert.match(ambiguous.summary, /No unique/)
  await executeToolCall('compare_bandwidth', { range: 'this_week', interface_name: 'all' }, handlers)
  assert.equal(requests.at(-1)?.searchParams.get('period'), 'this_week')
  assert.equal(requests.at(-1)?.searchParams.has('interface'), false)
})
