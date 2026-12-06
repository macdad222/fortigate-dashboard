import fs from 'fs'
import { Readable } from 'stream'
import { NextResponse } from 'next/server'
import { EXPORTABLE_TABLES, exportTableCsv } from '@/lib/metrics/export'
import { TIME_RANGES, type TimeRange } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const table = searchParams.get('table') || ''
  const range = (searchParams.get('range') || '24h') as TimeRange

  if (!(table in EXPORTABLE_TABLES)) {
    return NextResponse.json(
      { error: `table must be one of: ${Object.keys(EXPORTABLE_TABLES).join(', ')}` },
      { status: 400 }
    )
  }
  if (!TIME_RANGES.includes(range)) {
    return NextResponse.json({ error: 'Invalid time range' }, { status: 400 })
  }

  try {
    const file = await exportTableCsv(table, range)
    const stream = fs.createReadStream(file)
    stream.on('close', () => fs.unlink(file, () => undefined))

    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${table}-${range}-${new Date().toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error(`Error exporting ${table}:`, error)
    return NextResponse.json({ error: 'Export failed' }, { status: 500 })
  }
}
