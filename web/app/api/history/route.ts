import { NextResponse } from 'next/server'
import { getTrendData } from '@/lib/metrics/queries'
import { TIME_RANGES, type TimeRange } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const range = (searchParams.get('range') || '24h') as TimeRange
    const interfaceName = searchParams.get('interface') || undefined

    if (!TIME_RANGES.includes(range)) {
      return NextResponse.json({ error: 'Invalid time range' }, { status: 400 })
    }

    return NextResponse.json(await getTrendData(range, interfaceName))
  } catch (error) {
    console.error('Error fetching history:', error)
    return NextResponse.json(
      { error: 'Failed to fetch historical data' },
      { status: 500 }
    )
  }
}
