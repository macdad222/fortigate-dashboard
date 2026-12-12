import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth'
import { queryRows, withConnection, withWriteTransaction } from '@/lib/metrics/db'
import { nicknameUpdate, setDeviceNickname } from '@/lib/metrics/inventory'

export const dynamic = 'force-dynamic'

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status })
}

export async function GET(request: Request) {
  try {
    if (!await getSessionFromRequest(request)) return error('Sign in to manage device nicknames.', 401)
    const params = new URL(request.url).searchParams
    const q = params.get('q')?.trim() ?? ''
    if (q.length > 128) return error('Search is too long.', 400)

    const devices = await withConnection(connection =>
      params.get('nicknames') === '1'
        ? queryRows(connection, 'SELECT mac, nickname FROM devices WHERE nickname IS NOT NULL')
        : queryRows(connection,
          `SELECT device_key AS "deviceKey", hostname, nickname, ip
           FROM devices
           WHERE contains(lower(concat_ws(' ', mac, hostname, nickname, ip)), lower($1))
           ORDER BY last_seen DESC, device_key LIMIT 100`,
          [q])
    )
    return NextResponse.json({ devices }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return error('Could not load devices.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    if (!await getSessionFromRequest(request)) return error('Sign in to manage device nicknames.', 401)
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return error('Expected JSON.', 415)
    }
    const update = nicknameUpdate(await request.json().catch(() => null))
    if (!update) return error('Provide a valid device MAC and a nickname of up to 64 characters.', 400)
    const found = await withWriteTransaction(connection =>
      setDeviceNickname(connection, update.deviceKey, update.nickname)
    )
    if (!found) return error('Device not found.', 404)
    return NextResponse.json(update)
  } catch {
    return error('Could not save the nickname.', 500)
  }
}
