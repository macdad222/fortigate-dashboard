import { NextResponse } from 'next/server'
import { applyInterfaceAliases, fetchSnapshot } from '@/lib/fortigate/snapshot'
import { withConnection } from '@/lib/metrics/db'
import { currentThroughput, getAnalyticsReport } from '@/lib/metrics/queries'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const snapshot = await fetchSnapshot(new URL(request.url).searchParams.get('refresh') === '1')
    const [throughput, activity] = await Promise.all([
      withConnection(connection => currentThroughput(connection)).catch(() => null),
      getAnalyticsReport('threats', '24h').catch(() => undefined),
    ])
    const data = applyInterfaceAliases(snapshot.data)
    return NextResponse.json({
      ...data,
      throughput: data.system && data.sources?.interfaces?.ok ? throughput : null,
      activity: activity?.data,
      securityLogs: data.securityLogs?.slice(0, 20),
      recentThreats: activity?.data.recent.map(row => ({ ...row, details: row.message })) ?? [],
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Error fetching FortiGate data:', error)
    return NextResponse.json(
      { error: 'Failed to fetch FortiGate data', details: String(error) },
      { status: 500 }
    )
  }
}
