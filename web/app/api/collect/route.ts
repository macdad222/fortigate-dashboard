import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { fetchSnapshot } from '@/lib/fortigate/snapshot'
import { writeSnapshot } from '@/lib/metrics/write'
import { runMaintenanceIfDue } from '@/lib/metrics/maintenance'

export const dynamic = 'force-dynamic'

function isAuthorized(request: Request, expectedKey: string): boolean {
  const provided = Buffer.from(request.headers.get('Authorization') || '')
  const expected = Buffer.from(`Bearer ${expectedKey}`)
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected)
}

export async function POST(request: Request) {
  // This route is exempt from session auth, so it must never run without a secret
  const expectedKey = process.env.COLLECTOR_SECRET_KEY
  if (!expectedKey) {
    return NextResponse.json(
      { error: 'COLLECTOR_SECRET_KEY is not configured; collection is disabled' },
      { status: 503 }
    )
  }
  if (!isAuthorized(request, expectedKey)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const snapshot = await fetchSnapshot()
    const summary = await writeSnapshot(snapshot)

    let maintenanceRan = false
    let maintenanceError: string | undefined
    try {
      maintenanceRan = await runMaintenanceIfDue()
    } catch (error) {
      console.error('Metrics maintenance error:', error)
      maintenanceError = String(error)
    }

    return NextResponse.json({
      success: summary.reachable,
      reachable: summary.reachable,
      collected: summary.rows,
      maintenance: maintenanceRan,
      errors: maintenanceError ? [maintenanceError] : undefined,
      timestamp: snapshot.collectedAt.toISOString(),
    }, { status: summary.reachable ? 200 : 502 })
  } catch (error) {
    console.error('Collection error:', error)
    return NextResponse.json(
      { error: 'Collection failed', details: String(error) },
      { status: 500 }
    )
  }
}

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    message: 'Data collector endpoint. POST with the collector secret to collect metrics.',
  })
}
