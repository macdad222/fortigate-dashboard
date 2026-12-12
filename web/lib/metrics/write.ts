import crypto from 'crypto'
import type { DuckDBConnection, DuckDBValue } from '@duckdb/node-api'
import type { DashboardData, SecurityLogEntry } from '@/lib/types'
import type { FortiGateSnapshot } from '@/lib/fortigate/snapshot'
import { INTERFACE_ALIASES } from '@/lib/fortigate/aliases'
import { isInterfaceUp } from '@/lib/fortigate/normalize'
import { appendRows, type CellValue } from './append'
import { queryRows, withWriteTransaction } from './db'
import { upsertDevices } from './inventory'
import { recordWanPoll } from './incidents'

export interface WriteSummary {
  reachable: boolean
  rows: Record<string, number>
}

function blankToNull(value: string | undefined | null): string | null {
  if (!value || value === 'Unknown') return null
  return value
}

// Builds "($1::TIMESTAMPTZ, $2), ($3::TIMESTAMPTZ, $4)" for multi-row inserts
async function insertValues(
  connection: DuckDBConnection,
  prefix: string,
  casts: string[],
  rows: DuckDBValue[][],
  suffix = ''
): Promise<void> {
  if (rows.length === 0) return
  const params: DuckDBValue[] = []
  const tuples = rows.map(row => {
    const placeholders = row.map((value, index) => {
      params.push(value)
      return `$${params.length}${casts[index] || ''}`
    })
    return `(${placeholders.join(', ')})`
  })
  await connection.run(`${prefix} VALUES ${tuples.join(', ')} ${suffix}`, params)
}

function securityEventHash(event: SecurityLogEntry): string {
  return crypto
    .createHash('sha1')
    .update(JSON.stringify([
      event.type,
      event.timestamp,
      event.srcIp,
      event.dstIp,
      event.srcPort ?? null,
      event.dstPort ?? null,
      event.action,
      event.message,
      event.url ?? null,
    ]))
    .digest('hex')
}

async function writeSecurityEvents(connection: DuckDBConnection, data: DashboardData, ts: Date): Promise<number> {
  const events = data.securityLogs || []
  const collectedAt = ts.toISOString()
  const rows: DuckDBValue[][] = events.map(event => {
    const eventTime = new Date(event.timestamp)
    return [
      securityEventHash(event),
      isNaN(eventTime.getTime()) ? collectedAt : eventTime.toISOString(),
      collectedAt,
      event.type,
      event.severity,
      event.srcIp || null,
      event.dstIp || null,
      event.srcPort ?? null,
      event.dstPort ?? null,
      event.action || null,
      event.message || null,
      event.url ?? null,
      event.category ?? null,
      event.hostname ?? null,
      event.user ?? null,
    ]
  })
  // Hashes repeat within one poll when FortiGate logs identical events
  const unique = Array.from(new Map(rows.map(row => [row[0] as string, row])).values())

  await insertValues(
    connection,
    'INSERT OR IGNORE INTO security_events',
    ['', '::TIMESTAMPTZ', '::TIMESTAMPTZ'],
    unique
  )
  return unique.length
}

export async function writeSnapshot(snapshot: FortiGateSnapshot): Promise<WriteSummary> {
  const { collectedAt: ts, data } = snapshot

  if (data.demo) return { reachable: false, rows: {} }
  const system = data.system
  const available = (source: string) => data.sources?.[source]?.ok !== false

  return withWriteTransaction(async connection => {
    const rows: Record<string, number> = {}
    const inserted = await queryRows(connection,
      `INSERT INTO collection_attempts VALUES ($1::TIMESTAMPTZ, $2, $3::JSON)
       ON CONFLICT DO NOTHING RETURNING ts`,
      [ts.toISOString(), !!system, JSON.stringify(data.sources ?? {})])
    if (!inserted.length) return { reachable: !!system, rows }
    await recordWanPoll(connection, ts, data.sdwan, !!system && available('sdwan'))
    if (!system) return { reachable: false, rows }

    rows.interface_metrics = await appendRows(
      connection,
      'interface_metrics',
      ['timestamptz', 'varchar', 'bigint', 'bigint', 'bigint', 'bigint', 'bigint', 'bigint', 'boolean', 'double'],
      data.interfaces
        .filter(iface => {
          const up = isInterfaceUp(iface.link)
          // Aliased WAN links are recorded while down too, so outages show in history
          return iface.name in INTERFACE_ALIASES || (up && (iface.rx_bytes > 0 || iface.tx_bytes > 0))
        })
        .map(iface => [
          ts,
          iface.name,
          iface.rx_bytes,
          iface.tx_bytes,
          iface.rx_packets,
          iface.tx_packets,
          iface.rx_errors,
          iface.tx_errors,
          isInterfaceUp(iface.link),
          iface.speed,
        ])
    )

    rows.sdwan_metrics = await appendRows(
      connection,
      'sdwan_metrics',
      ['timestamptz', 'varchar', 'varchar', 'double', 'double', 'double', 'varchar'],
      data.sdwan.map(health => [ts, health.name, health.interface, health.latency, health.jitter, health.packet_loss, health.status])
    )

    rows.system_metrics = await appendRows(
      connection,
      'system_metrics',
      ['timestamptz', 'double', 'double', 'double', 'bigint', 'bigint'],
      [[ts, available('resources') ? system.cpu_usage : null, available('resources') ? system.memory_usage : null,
        available('resources') ? system.disk_usage : null, available('sessions') ? data.sessionsSummary?.totalSessions ?? null : null,
        available('uptime') ? system.uptime : null]]
    )

    rows.client_counts = await appendRows(
      connection,
      'client_counts',
      ['timestamptz', 'integer', 'integer'],
      [[ts, available('wifi') ? data.wifiClients.length : null, available('switches') ? data.switchClients.length : null]]
    )

    rows.client_snapshots = await appendRows(
      connection,
      'client_snapshots',
      ['timestamptz', 'varchar', 'varchar', 'varchar', 'varchar', 'varchar', 'double', 'double', 'integer', 'varchar', 'varchar', 'varchar'],
      [
        ...data.wifiClients.map((client): CellValue[] => [
          ts, 'wifi', client.mac.toLowerCase() || null, client.ip || null, blankToNull(client.hostname),
          client.ssid || null, client.signal, client.snr, client.channel, null, null, null,
        ]),
        ...data.switchClients.map((client): CellValue[] => [
          ts, 'switch', client.mac.toLowerCase() || null, client.ip || null, blankToNull(client.hostname),
          null, null, null, null, client.switch_name, client.port, String(client.vlan),
        ]),
      ]
    )

    rows.device_traffic = await appendRows(
      connection,
      'device_traffic',
      ['timestamptz', 'varchar', 'varchar', 'varchar', 'bigint', 'bigint', 'integer', 'double', 'double'],
      data.topDevices.map(device => [
        ts, device.ip, device.mac ?? null, device.hostname ?? null, device.sentBytes, device.rcvdBytes,
        device.sessions, device.txBandwidth, device.rxBandwidth,
      ])
    )

    rows.app_traffic = await appendRows(
      connection,
      'app_traffic',
      ['timestamptz', 'integer', 'varchar', 'varchar', 'bigint', 'bigint', 'integer'],
      data.topApplications.map(app => [ts, app.id, app.name, app.category ?? null, app.sentBytes, app.rcvdBytes, app.sessions])
    )

    const vpn = data.vpnStatus
    rows.vpn_status = await appendRows(
      connection,
      'vpn_status',
      ['timestamptz', 'varchar', 'varchar', 'varchar', 'varchar', 'bigint', 'bigint'],
      [
        ...(vpn?.ipsecTunnels || []).map((tunnel): CellValue[] => [
          ts, 'ipsec', tunnel.name, tunnel.phase1Status, tunnel.remoteGateway || null, tunnel.inboundBytes, tunnel.outboundBytes,
        ]),
        ...(vpn?.sslvpnUsers || []).map((user): CellValue[] => [
          ts, 'sslvpn', user.username, 'connected', user.srcIp || null, user.bytesIn, user.bytesOut,
        ]),
      ]
    )

    const hardware = data.hardwareStatus
    rows.hardware_metrics = await appendRows(
      connection,
      'hardware_metrics',
      ['timestamptz', 'varchar', 'varchar', 'double', 'varchar', 'varchar'],
      [
        ...(hardware?.sensors || []).map((sensor): CellValue[] => [
          ts, sensor.unit === 'V' ? 'voltage' : 'temperature', sensor.name, sensor.value, sensor.unit, sensor.status,
        ]),
        ...(hardware?.fanSpeeds || []).map((fan): CellValue[] => [ts, 'fan', fan.name, fan.rpm, 'RPM', fan.status]),
        ...(hardware?.powerSupplies || []).map((psu): CellValue[] => [ts, 'psu', psu.name, psu.watts ?? null, 'W', psu.status]),
      ]
    )

    rows.security_events = await writeSecurityEvents(connection, data, ts)
    rows.devices = await upsertDevices(connection, data, ts)

    return { reachable: true, rows }
  })
}
