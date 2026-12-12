import { NextResponse } from 'next/server'
import { getAnalyticsReport } from '@/lib/metrics/queries'
import { reportWindow } from '@/lib/metrics/windows'
import { ANALYTICS_REPORTS, TIME_RANGES, type AnalyticsReportName, type TimeRange } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const report = searchParams.get('report') as AnalyticsReportName | null
  const range = (searchParams.get('range') || '24h') as TimeRange
  const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit')) || 10))

  if (!report || !ANALYTICS_REPORTS.includes(report)) {
    return NextResponse.json(
      { error: `report must be one of: ${ANALYTICS_REPORTS.join(', ')}` },
      { status: 400 }
    )
  }
  if (!TIME_RANGES.includes(range)) {
    return NextResponse.json({ error: 'Invalid time range' }, { status: 400 })
  }

  try {
    const window = reportWindow(searchParams)
    return NextResponse.json(await getAnalyticsReport(report, window.range, Math.floor(limit), window))
  } catch (error) {
    if (error instanceof RangeError) return NextResponse.json({ error: 'Invalid report window' }, { status: 400 })
    console.error(`Error building ${report} report:`, error)
    return NextResponse.json({ error: 'Failed to build report' }, { status: 500 })
  }
}
