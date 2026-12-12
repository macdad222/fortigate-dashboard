'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, X } from 'lucide-react'
import Link from 'next/link'
import { briefingChanged, lastBriefingEnd, rememberBriefing } from '@/lib/briefing-cursor'
import type { WanNotice } from '@/lib/incidents'
import {
  announceNew, defaults, fresh, homeClock, isQuiet,
  type LinkRole, type NoticePreferences,
} from '@/lib/notice-policy'

interface Props {
  announce: (message: string) => boolean
  connected: boolean
  demo: boolean
}

interface Feed {
  notices: WanNotice[]
  lastPoll: string | null
  timeZone: string
  links: string[]
}

interface Briefing {
  summary: string
  href: string
  end: string
}

const settingsKey = 'fortigate:wanPreferences'
const dayKey = 'fortigate:morningDay'

function preferences(): NoticePreferences {
  const saved = JSON.parse(localStorage.getItem(settingsKey) ?? 'null')
  return { ...defaults, ...saved, spoken: saved?.spoken === true }
}

async function monitor<T>(query: string): Promise<T> {
  const response = await fetch(`/api/monitor?${query}`, {
    cache: 'no-store', signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new Error('Monitor unavailable')
  const data = await response.json()
  if (!data || data.demo || data.error || data.success === false || data.ok === false) {
    throw new Error('No live data')
  }
  return data
}

export function MonitorNotices({ announce, connected, demo }: Props) {
  return demo ? null : <LiveInbox announce={announce} connected={connected} />
}

function LiveInbox({ announce, connected }: Omit<Props, 'demo'>) {
  const [feed, setFeed] = useState<Feed>()
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [prefs, setPrefs] = useState(defaults)
  const [storageOK, setStorageOK] = useState(true)
  const [locksOK, setLocksOK] = useState(false)
  const [open, setOpen] = useState(false)
  const [briefing, setBriefing] = useState<Briefing>()
  const [loading, setLoading] = useState(false)
  const [briefingError, setBriefingError] = useState(false)
  const [lastBriefing, setLastBriefing] = useState<string | null>(null)
  const speaker = useRef(false)
  const announceRef = useRef(announce)
  const zone = feed?.timeZone

  useEffect(() => { announceRef.current = announce }, [announce])

  useEffect(() => {
    function sync() {
      try {
        setPrefs(preferences())
        setLastBriefing(lastBriefingEnd())
      } catch {
        setStorageOK(false)
      }
    }
    sync()
    setLocksOK(!!navigator.locks)
    window.addEventListener('storage', sync)
    window.addEventListener(briefingChanged, sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener(briefingChanged, sync)
    }
  }, [])

  function update(changes: Partial<NoticePreferences>) {
    try {
      const next = { ...preferences(), ...changes, changedAt: Date.now() }
      localStorage.setItem(settingsKey, JSON.stringify(next))
      setPrefs(next)
    } catch {
      setStorageOK(false)
    }
  }

  // Only a connected voice tab can hold the lock. Waiting tabs take over
  // on close, but still poll and advance their baselines while waiting.
  useEffect(() => {
    if (!connected || !storageOK || !locksOK || !prefs.spoken) return
    const controller = new AbortController()
    const { signal } = controller
    navigator.locks.request('fortigate:wanSpeaker', { signal }, async () => {
      if (signal.aborted) return
      speaker.current = true
      await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
      speaker.current = false
    }).catch(() => { if (!signal.aborted) setLocksOK(false) })
    return () => controller.abort()
  }, [connected, prefs.spoken, locksOK, storageOK])

  useEffect(() => {
    let active = true
    let previous: number | null = null
    let pending = false
    async function poll() {
      if (pending) return
      pending = true
      try {
        const data = await monitor<Feed>('mode=notices')
        if (!active) return
        const at = Date.now()
        const last = Date.parse(data.lastPoll ?? '')
        if (typeof data.timeZone !== 'string' || !data.timeZone ||
            !Array.isArray(data.links) || data.links.some(link => typeof link !== 'string') ||
            !Array.isArray(data.notices) || data.notices.some(n =>
              typeof n.id !== 'string' || !n.id || typeof n.message !== 'string' || !n.message ||
              typeof n.interface !== 'string' || !['opened', 'recovered'].includes(n.kind) ||
              !Number.isFinite(Date.parse(n.timestamp)))) {
          throw new Error('Invalid notice feed')
        }
        homeClock(at, data.timeZone) // validate before using the home zone in render
        if (previous !== null && last < previous) throw new Error('Outdated notice feed')
        setNow(at)
        setFeed(data)
        setFailed(false)
        const baseline = previous
        previous = fresh(last, at) ? last : null
        if (speaker.current && previous !== null) {
          try {
            announceNew(data.notices, baseline, last, at, data.timeZone,
              preferences(), localStorage, announceRef.current)
          } catch {
            setStorageOK(false)
          }
        }
      } catch {
        previous = null
        if (active) setFailed(true)
      } finally {
        pending = false
      }
    }
    void poll()
    const interval = window.setInterval(poll, 15_000)
    const clock = window.setInterval(() => setNow(Date.now()), 5_000)
    return () => {
      active = false
      window.clearInterval(interval)
      window.clearInterval(clock)
    }
  }, [])

  const requestBriefing = useCallback(async (mode: 'daily' | 'overnight' | 'since', signal?: AbortSignal) => {
    if (!zone) return
    const period = mode === 'daily' ? 'overnight' : mode
    setLoading(true)
    setBriefingError(false)
    const load = async () => {
      if (signal?.aborted) return
      const start = new Date()
      const day = homeClock(start.getTime(), zone).day
      const alreadyShown = () => mode === 'daily' && localStorage.getItem(dayKey) === day
      if (alreadyShown()) return
      const since = period === 'since' ? lastBriefingEnd() : null
      if (period === 'since' && (!since || !Number.isFinite(Date.parse(since)))) {
        throw new Error('No previous briefing')
      }
      const params = new URLSearchParams({ mode: 'briefing', period })
      if (since) params.set('since', since)
      const result = await monitor<Briefing>(params.toString())
      // Without Web Locks another tab may have completed while this request ran.
      if (signal?.aborted || alreadyShown()) return
      if (typeof result.summary !== 'string' || !result.summary.trim() ||
          typeof result.href !== 'string' || new URL(result.href, location.href).origin !== location.origin) {
        throw new Error('Invalid briefing')
      }
      setBriefing(result)
      try {
        if (period === 'overnight') localStorage.setItem(dayKey, day)
        rememberBriefing(result.end)
      } catch {
        setStorageOK(false)
      }
    }
    try {
      if (navigator.locks) await navigator.locks.request('fortigate:briefing', load)
      else await load()
    } catch {
      if (!signal?.aborted) setBriefingError(true)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [zone])

  useEffect(() => {
    const controller = new AbortController()
    void requestBriefing('daily', controller.signal)
    return () => controller.abort()
  }, [requestBriefing])

  const last = Date.parse(feed?.lastPoll ?? '')
  const age = Number.isFinite(last) ? `${Math.max(0, Math.floor((now - last) / 1000))}s ago` : ''
  const stopped = !!feed && !fresh(last, now)
  const heartbeat = !feed ? (failed ? 'Unavailable' : 'Checking…')
    : [stopped ? 'Stopped' : '', age, failed ? 'Update failed' : ''].filter(Boolean).join(' · ')
  const notices = useMemo(() => (feed?.notices ?? [])
    .filter(n => prefs.roles[n.interface] !== 'ignored')
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)), [feed, prefs.roles])
  const snoozed = prefs.snoozeUntil > now
  const quiet = zone && isQuiet(homeClock(now, zone).time, prefs)
  const visible = open || !!briefing
  const control = 'rounded border border-navy-600 bg-navy-900 px-2 py-1 disabled:opacity-50'
  const action = 'text-cyber-cyan hover:underline disabled:text-slate-500'

  function close() {
    setOpen(false)
    setBriefing(undefined)
  }

  return (
    <aside aria-label="WAN inbox" className="fixed bottom-6 left-4 z-40 text-xs text-slate-300"
      onKeyDown={event => { if (event.key === 'Escape') close() }}>
      {visible && (
        <div className="mb-3 w-[min(23rem,calc(100vw-2rem))] max-h-[70vh] overflow-y-auto rounded-xl border border-navy-600 bg-navy-800 p-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-white">{open ? 'WAN inbox' : 'Morning briefing'}</h2>
            <button type="button" aria-label="Close inbox" onClick={close}><X size={18} /></button>
          </div>
          {briefing && (
            <div className="mt-2 space-y-2">
              <p className="whitespace-pre-line text-sm text-white">{briefing.summary}</p>
              <Link className={action} href={briefing.href} onClick={close}>View details</Link>
            </div>
          )}
          {open && (
            <>
              <div className="my-3 flex flex-wrap gap-3">
                <button type="button" className={action} disabled={!zone || loading}
                  onClick={() => requestBriefing('overnight')}>Overnight briefing</button>
                <button type="button" className={action} disabled={!zone || loading || !lastBriefing}
                  onClick={() => requestBriefing('since')}>Since last briefing</button>
              </div>
              {briefingError && <p role="status" className="text-cyber-yellow">Briefing unavailable. Try again.</p>}
              <details className="my-3 border-y border-navy-600 py-3">
                <summary className="cursor-pointer text-white">
                  Links &amp; spoken alerts · {!prefs.spoken || !locksOK || !storageOK ? 'Off'
                    : snoozed ? 'Snoozed' : quiet ? 'Quiet' : 'On'}
                </summary>
                <fieldset disabled={!storageOK} className="mt-3 space-y-3">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={prefs.spoken && locksOK && storageOK} disabled={!locksOK}
                      onChange={e => update({ spoken: e.target.checked })} />
                    Speak primary alerts in an idle voice session
                  </label>
                  {!storageOK ? <p>Browser storage unavailable. Alerts are muted.</p>
                    : !locksOK && <p>Speech requires Web Locks on HTTPS or localhost.</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    Quiet
                    {(['quietStart', 'quietEnd'] as const).map(key => (
                      <input key={key} aria-label={key === 'quietStart' ? 'Quiet hours start' : 'Quiet hours end'}
                        className={control} type="time" value={prefs[key]}
                        onChange={e => { if (e.target.value) update({ [key]: e.target.value }) }} />
                    ))}
                  </div>
                  <p>{zone} · Set equal times to turn quiet hours off.</p>
                  <button type="button" className={action} disabled={!prefs.spoken || !locksOK}
                    onClick={() => update({ snoozeUntil: snoozed ? 0 : Date.now() + 3_600_000 })}>
                    {snoozed ? 'Resume alerts' : 'Snooze for 1 hour'}
                  </button>
                  <p>Backup links appear here silently. Ignored links are hidden.</p>
                  {feed?.links.map(link => (
                    <label key={link} className="flex items-center justify-between gap-2">
                      {link}
                      <select className={control} value={prefs.roles[link] ?? 'primary'}
                        onChange={e => update({ roles: { ...prefs.roles, [link]: e.target.value as LinkRole } })}>
                        <option value="primary">Primary</option>
                        <option value="backup">Backup</option>
                        <option value="ignored">Ignored</option>
                      </select>
                    </label>
                  ))}
                </fieldset>
              </details>
              {!notices.length && !failed && feed && <p>No recent WAN notices.</p>}
              <ul className="divide-y divide-navy-600">
                {notices.map(n => (
                  <li key={n.id} className="py-2">
                    <time dateTime={n.timestamp} className="text-slate-400">
                      {new Date(n.timestamp).toLocaleString(undefined, { timeZone: zone })}
                    </time>
                    <p className={n.kind === 'opened' ? 'text-cyber-yellow' : 'text-cyber-green'}>{n.message}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <button type="button" aria-expanded={open} onClick={() => open ? close() : setOpen(true)}
        className="flex max-w-[calc(100vw-8rem)] items-center gap-2 rounded-full border border-navy-600 bg-navy-800 px-3 py-2 shadow-lg hover:border-cyber-cyan">
        <Bell size={15} className="shrink-0 text-cyber-cyan" />
        WAN inbox {notices.length || ''}
        <span className={failed || stopped ? 'text-cyber-yellow' : 'text-slate-400'}>{heartbeat}</span>
      </button>
    </aside>
  )
}
