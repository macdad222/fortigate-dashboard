import crypto from 'crypto'
import type { DuckDBConnection, DuckDBValue } from '@duckdb/node-api'
import type { DashboardData, SecurityLogEntry } from '@/lib/types'
import type { FortiGateSnapshot } from '@/lib/fortigate/snapshot'
import { INTERFACE_ALIASES } from '@/lib/fortigate/aliases'
import { isInterfaceUp } from '@/lib/fortigate/normalize'
import { appendRows, type CellValue } from './append'
import { queryRows, withWriteTransaction } from './db'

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

interface DeviceObservation {
  key: string
  mac: string | null
  source: string
  ip: string | null
  hostname: string | null
  ssid: string | null
  switchName: string | null
  port: string | null
}

function collectDeviceObservations(data: DashboardData): DeviceObservation[] {
  const devices = new Map<string, DeviceObservation>()
  const merge = (observation: DeviceObservation) => {
    const existing = devices.get(observation.key)
    if (!existing) {
      devices.set(observation.key, observation)
      return
    }
    existing.ip ??= observation.ip
    existing.hostname ??= observation.hostname
    existing.ssid ??= observation.ssid
  }

  for (const client of data.wifiClients) {
    if (!client.mac) continue
    const mac = client.mac.toLowerCase()
    merge({
      key: mac,
      mac,
      source: 'wifi',
      ip: blankToNull(client.ip),
      hostname: blankToNull(client.hostname),
      ssid: blankToNull(client.ssid),
      switchName: null,
      port: null,
    })
  }

  for (const lease of data.dhcpLeases || []) {
    if (!lease.mac || lease.status === 'expired') continue
    const mac = lease.mac.toLowerCase()
    merge({
      key: mac,
      mac,
      source: 'dhcp',
      ip: blankToNull(lease.ip),
      hostname: blankToNull(lease.hostname),
      ssid: null,
      switchName: null,
      port: null,
    })
  }

  for (const client of data.switchClients) {
    if (!client.port) continue
    merge({
      key: `switch:${client.switch_name}:${client.port}`,
      mac: null,
      source: 'switch',
      ip: null,
      hostname: blankToNull(client.hostname),
      ssid: null,
      switchName: client.switch_name,
      port: client.port,
    })
  }

  return Array.from(devices.values())
}

async function upsertDevices(connection: DuckDBConnection, data: DashboardData, ts: Date): Promise<number> {
  const observations = collectDeviceObservations(data)
  if (observations.length === 0) return 0

  // Devices present when the inventory is first populated are not "new"
  const [{ count }] = await queryRows<{ count: number }>(connection, 'SELECT count(*) AS count FROM devices')
  const baseline = count === 0
  const seenAt = ts.toISOString()

  await insertValues(
    connection,
    `INSERT INTO devices (device_key, mac, source, ip, hostname, ssid, switch_name, port, first_seen, last_seen, baseline)`,
    ['', '', '', '', '', '', '', '', '::TIMESTAMPTZ', '::TIMESTAMPTZ', ''],
    observations.map(device => [
      device.key,
      device.mac,
      device.source,
      device.ip,
      device.hostname,
      device.ssid,
      device.switchName,
      device.port,
      seenAt,
      seenAt,
      baseline,
    ]),
    `ON CONFLICT (device_key) DO UPDATE SET
       source = excluded.source,
       ip = COALESCE(excluded.ip, devices.ip),
       hostname = COALESCE(excluded.hostname, devices.hostname),
       ssid = COALESCE(excluded.ssid, devices.ssid),
       switch_name = COALESCE(excluded.switch_name, devices.switch_name),
       port = COALESCE(excluded.port, devices.port),
       last_seen = excluded.last_seen`
  )
  return observations.length
}

export async function writeSnapshot(snapshot: FortiGateSnapshot): Promise<WriteSummary> {
  const { collectedAt: ts, data } = snapshot

  // Without system status the FortiGate is unreachable; writing empty lists
  // would record false drops to zero clients
  if (!data.system) {
    return { reachable: false, rows: {} }
  }
  const system = data.system

  return withWriteTransaction(async connection => {
    const rows: Record<string, number> = {}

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
      [[ts, system.cpu_usage, system.memory_usage, system.disk_usage, data.sessionsSummary?.totalSessions ?? null, system.uptime]]
    )

    rows.client_counts = await appendRows(
      connection,
      'client_counts',
      ['timestamptz', 'integer', 'integer'],
      [[ts, data.wifiClients.length, data.switchClients.length]]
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
