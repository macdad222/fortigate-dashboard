import { NextResponse } from 'next/server'
import { getTrendData } from '@/lib/metrics/queries'
import { bandwidthReport } from '@/lib/metrics/bandwidth'
import { withConnection } from '@/lib/metrics/db'
import { precedingWindow, reportWindow } from '@/lib/metrics/windows'
import { interfaceDisplayName } from '@/lib/fortigate/aliases'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const interfaceName = searchParams.get('interface') || undefined
    const mode = searchParams.get('mode')
    const window = reportWindow(searchParams)
    const headers = { 'Cache-Control': 'private, no-store' }
    if (mode === null) {
      return NextResponse.json(await getTrendData(window.range, interfaceName, window), { headers })
    }
    if (mode !== 'history' && mode !== 'compare' && mode !== 'anomalies' && mode !== 'chart') {
      throw new RangeError('Invalid bandwidth mode')
    }
    const period = searchParams.has('start') ? '' : searchParams.get('period') || searchParams.get('range') || ''
    const previous = mode === 'compare' ? precedingWindow(window, period) : undefined
    const wan = interfaceName && interfaceDisplayName(interfaceName)
    const report = await withConnection(conn => bandwidthReport(conn, mode, window, wan, previous))
    return NextResponse.json(report, { headers })
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: 'Invalid bandwidth mode, WAN or time window' }, { status: 400 })
    }
    console.error('Error fetching history:', error)
    return NextResponse.json(
      { error: 'Failed to fetch historical data' },
      { status: 500 }
    )
  }
}
