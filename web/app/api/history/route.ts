import { NextResponse } from 'next/server'
import {
  getBandwidthHistory,
  getSDWanHistory,
  getClientHistory,
  getAggregatedBandwidth,
} from '@/lib/db'
import type { TimeRange, TrendData } from '@/lib/types'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const range = (searchParams.get('range') as TimeRange) || '24h'
    const interfaceName = searchParams.get('interface') || undefined

    // Validate time range
    const validRanges: TimeRange[] = ['1h', '6h', '24h', '7d', '30d']
    if (!validRanges.includes(range)) {
      return NextResponse.json(
        { error: 'Invalid time range' },
        { status: 400 }
      )
    }

    // Use aggregated data for longer time ranges
    const useAggregated = range === '7d' || range === '30d'

    const [bandwidth, sdwan, clients] = await Promise.all([
      useAggregated
        ? getAggregatedBandwidth(range, interfaceName)
        : getBandwidthHistory(range, interfaceName),
      getSDWanHistory(range, interfaceName),
      getClientHistory(range),
    ])

    const data: TrendData = {
      bandwidth,
      sdwan,
      clients,
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error('Error fetching history:', error)
    return NextResponse.json(
      { error: 'Failed to fetch historical data' },
      { status: 500 }
    )
  }
}

