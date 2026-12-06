import { NextResponse } from 'next/server'
import { applyInterfaceAliases, fetchSnapshot } from '@/lib/fortigate/snapshot'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const snapshot = await fetchSnapshot()
    return NextResponse.json(applyInterfaceAliases(snapshot.data))
  } catch (error) {
    console.error('Error fetching FortiGate data:', error)
    return NextResponse.json(
      { error: 'Failed to fetch FortiGate data', details: String(error) },
      { status: 500 }
    )
  }
}
