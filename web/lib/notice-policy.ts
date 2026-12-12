import type { WanNotice } from './incidents'

export type LinkRole = 'primary' | 'backup' | 'ignored'
export interface NoticePreferences {
  spoken: boolean
  roles: Record<string, LinkRole>
  quietStart: string
  quietEnd: string
  snoozeUntil: number
  changedAt: number
}

export const defaults: NoticePreferences = {
  spoken: false,
  roles: {},
  quietStart: '22:00',
  quietEnd: '07:00',
  snoozeUntil: 0,
  changedAt: 0,
}

export function homeClock(timestamp: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(timestamp)
  const part = (name: string) => parts.find(p => p.type === name)!.value
  return {
    day: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  }
}

export function isQuiet(time: string, { quietStart, quietEnd }: NoticePreferences) {
  return quietStart > quietEnd
    ? time >= quietStart || time < quietEnd
    : time >= quietStart && time < quietEnd
}

export function fresh(timestamp: number, now: number) {
  return timestamp <= now && now - timestamp <= 100_000
}

const seenKey = 'fortigate:wanSeen'

// Called only by the tab holding the speaker lock. Each successful feed advances
// the caller's baseline, including when muted, busy, or following a failed poll.
export function announceNew(
  notices: WanNotice[],
  previousPoll: number | null,
  lastPoll: number,
  now: number,
  timeZone: string,
  prefs: NoticePreferences,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  announce: (message: string) => boolean,
) {
  if (!prefs.spoken || previousPoll === null || !fresh(previousPoll, now) ||
      !fresh(lastPoll, now) || lastPoll <= previousPoll ||
      now < prefs.snoozeUntil || isQuiet(homeClock(now, timeZone).time, prefs)) return false

  const cutoff = Math.max(previousPoll, prefs.changedAt, prefs.snoozeUntil)
  const seen: [string, number][] = JSON.parse(storage.getItem(seenKey) ?? '[]')
  const recent = new Map(seen.filter(([, timestamp]) => fresh(timestamp, now)))
  const messages: string[] = []
  for (const notice of notices) {
    const timestamp = Date.parse(notice.timestamp)
    if ((prefs.roles[notice.interface] ?? 'primary') !== 'primary' ||
        recent.has(notice.id) || !fresh(timestamp, now) ||
        timestamp <= cutoff || timestamp > lastPoll ||
        isQuiet(homeClock(timestamp, timeZone).time, prefs)) continue
    recent.set(notice.id, timestamp)
    messages.push(notice.message)
  }
  if (!messages.length) return false

  // Claim before playback so failure to persist is silent, and a busy session
  // cannot be interrupted by a different tab replaying the same event later.
  storage.setItem(seenKey, JSON.stringify(Array.from(recent)))
  return announce(messages.join(' '))
}
