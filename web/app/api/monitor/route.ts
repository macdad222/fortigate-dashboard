import { NextResponse } from 'next/server'
import { withConnection } from '@/lib/metrics/db'
import { briefing, callQuality, heartbeat, timeline } from '@/lib/metrics/monitor'
import { reportWindow } from '@/lib/metrics/windows'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const mode = params.get('mode')
  const wan = params.get('wan') || undefined
  try {
    const result = await withConnection<unknown>(async conn => {
      if (mode === 'notices') return heartbeat(conn)
      const window = reportWindow(params)
      if (mode === 'timeline') return timeline(conn, window, wan)
      if (mode === 'briefing') return briefing(conn, window, wan)
      if (mode === 'quality') return callQuality(conn, window, wan)
      throw new RangeError('Unknown mode')
    })
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    const invalid = error instanceof RangeError
    return NextResponse.json({ error: invalid ? 'Invalid mode or interval' : 'Monitor data unavailable' },
      { status: invalid ? 400 : 503 })
  }
}
