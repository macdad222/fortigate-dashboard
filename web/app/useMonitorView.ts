'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { TIME_RANGES, type TimeRange, type DashboardData } from '@/lib/types'

export const demo = process.env.NEXT_PUBLIC_USE_DEMO_DATA === 'true'

export async function liveData(force = false): Promise<DashboardData> {
  const response = await fetch(`/api/fortigate${force ? '?refresh=1' : ''}`, { cache: 'no-store' })
  if (!response.ok) throw new Error('Live snapshot unavailable')
  return response.json()
}

// URLs are also transcript bookmarks. Read them on every navigation so the
// visible report and follow-up questions resolve to exactly the same bounds.
export function useMonitorView() {
  const path = usePathname()
  const router = useRouter()
  const params = useSearchParams()
  const client = useQueryClient()
  const selected = params.get('range') as TimeRange
  const range: TimeRange = TIME_RANGES.includes(selected) ? selected : '24h'
  const start = params.get('start') || undefined
  const end = params.get('end') || undefined
  const wan = params.get('wan') || undefined
  const chart = params.get('chart') || (path === '/' ? 'bandwidth' : 'wan-sla')
  const historyParams = new URLSearchParams(start && end ? { start, end } : { range })
  if (wan) historyParams.set('interface', wan)
  const historyQuery = historyParams.toString()
  function change(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    router.replace(`${path}?${next}`, { scroll: false })
  }
  async function refresh() {
    if (!demo) {
      try {
        client.setQueryData(['dashboard'], await liveData(true))
      } catch {
        await client.invalidateQueries({ queryKey: ['dashboard'] })
      }
    }
    for (const key of ['history', 'analytics', 'timeline']) void client.invalidateQueries({ queryKey: [key] })
  }
  return {
    view: { range, start, end, wan, chart }, change, refresh,
    historyQuery, dashboard: path === '/',
    setRange: (range: TimeRange) => change({ range, start: undefined, end: undefined }),
    show: (href: string) => router.push(href),
  }
}
