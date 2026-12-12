import assert from 'node:assert/strict'
import test from 'node:test'
import type { WanNotice } from '../lib/incidents'
import { announceNew, defaults, fresh, homeClock, isQuiet } from '../lib/notice-policy'

const zone = 'America/Chicago'
const now = Date.parse('2026-04-12T15:00:00Z')
const prior = now - 30_000
const enabled = { ...defaults, spoken: true }
const notice: WanNotice = {
  id: '1', timestamp: new Date(now).toISOString(), interface: 'Fiber',
  healthCheck: 'Internet', kind: 'opened', message: 'Fiber outside SLA.',
}

function browser() {
  const items = new Map<string, string>()
  const messages: string[] = []
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value) },
  }
  const announce = (message: string) => { messages.push(message); return true }
  return { storage, announce, messages }
}

test('speaker lock handoff: two tabs sharing storage cannot play the same notices twice', () => {
  const tabA = browser()
  const tabB = browser()
  const recovery: WanNotice = {
    ...notice, id: '2', kind: 'recovered', message: 'Cable recovered.', interface: 'Cable',
  }
  const events = [notice, notice, recovery]
  const shared = tabA.storage
  assert.equal(announceNew(events, prior, now, now, zone, enabled, shared, tabA.announce), true)
  assert.equal(announceNew(events, prior, now, now + 10_000, zone, enabled, shared, tabB.announce), false)
  const next = { ...notice, id: '3', timestamp: new Date(now + 30_000).toISOString() }
  assert.equal(announceNew([...events, next], now, now + 30_000, now + 30_000, zone, enabled, shared, tabB.announce), true)
  assert.deepEqual(tabA.messages, ['Fiber outside SLA. Cable recovered.'])
  assert.deepEqual(tabB.messages, ['Fiber outside SLA.'])
})

test('no announcement when the speaker cannot persist its claim', () => {
  const { storage, announce, messages } = browser()
  storage.setItem = () => { throw new Error('Storage unavailable') }
  assert.throws(() => announceNew([notice], prior, now, now, zone, enabled, storage, announce), /Storage unavailable/)
  assert.deepEqual(messages, [])
})

test('a busy session does not queue speech for a later tab', () => {
  const { storage, announce, messages } = browser()
  assert.equal(announceNew([notice], prior, now, now, zone, enabled, storage, () => false), false)
  assert.equal(announceNew([notice], prior, now, now, zone, enabled, storage, announce), false)
  assert.deepEqual(messages, [])
})

test('cold start, failed-poll reset, stopped heartbeat, old notices and future data stay silent', () => {
  const { storage, announce, messages } = browser()
  assert.equal(fresh(now - 100_000, now), true)
  assert.equal(fresh(now - 100_001, now), false)
  for (const [previous, last, at] of [
    [null, now, now], [now - 100_001, now, now], [prior, now, now + 101_000],
    [now, now, now], [prior, now + 1, now], [prior, prior, now],
  ] as const) {
    assert.equal(announceNew([notice], previous, last, at, zone, enabled, storage, announce), false)
  }
  const old = { ...notice, timestamp: new Date(prior).toISOString() }
  assert.equal(announceNew([old], prior, now, now, zone, enabled, storage, announce), false)
  assert.deepEqual(messages, [])
})

test('opt-in, role, preference changes and snooze apply to events as well as delivery', () => {
  const { storage, announce, messages } = browser()
  for (const prefs of [
    defaults, { ...enabled, roles: { Fiber: 'backup' as const } },
    { ...enabled, roles: { Fiber: 'ignored' as const } },
    { ...enabled, changedAt: now + 1 }, { ...enabled, snoozeUntil: now + 1 },
    { ...enabled, snoozeUntil: now + 60_000 },
  ]) {
    assert.equal(announceNew([notice], prior, now, now + 5_000, zone, prefs, storage, announce), false)
  }
  assert.deepEqual(messages, [])
})

test('home day and quiet hours use local time, including DST and midnight', () => {
  assert.deepEqual(homeClock(Date.parse('2026-03-08T05:59:00Z'), zone), { day: '2026-03-07', time: '23:59' })
  assert.deepEqual(homeClock(Date.parse('2026-03-08T06:00:00Z'), zone), { day: '2026-03-08', time: '00:00' })
  assert.equal(homeClock(Date.parse('2026-03-08T08:00:00Z'), zone).time, '03:00')
  assert.equal(isQuiet('22:00', enabled), true)
  assert.equal(isQuiet('06:59', enabled), true)
  assert.equal(isQuiet('07:00', enabled), false)
  assert.equal(isQuiet('12:00', { ...enabled, quietStart: '07:00' }), false)
  assert.equal(isQuiet('12:00', { ...enabled, quietStart: '10:00', quietEnd: '13:00' }), true)
})

test('crossing the end of quiet hours does not replay muted events', () => {
  const { storage, announce, messages } = browser()
  const quiet = { ...enabled, quietEnd: '10:01' }
  assert.equal(announceNew([notice], prior, now, now, zone, quiet, storage, announce), false)
  assert.equal(announceNew([notice], prior, now, now + 60_000, zone, quiet, storage, announce), false)
  assert.deepEqual(messages, [])
})
