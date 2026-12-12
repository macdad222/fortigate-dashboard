import type { DuckDBConnection, DuckDBValue } from '@duckdb/node-api'
import type { DashboardData, HistoricalDeviceRow, NewDeviceRow } from '@/lib/types'

const MAC_PATTERN = Array(6).fill('([0-9a-f]{2})').join('[:-]?')
const macPattern = new RegExp(`^${MAC_PATTERN}$`)

export function inventoryMac(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const mac = macPattern.exec(value.trim().toLowerCase())?.slice(1).join(':')
  return !mac || mac === '00:00:00:00:00:00' || mac === 'ff:ff:ff:ff:ff:ff' ? null : mac
}

// Retain the original inventory (including legacy switch: keys) unmodified.
// Going forward active ports live only in client_snapshots and client_counts.
export const INVENTORY_SCHEMA = `
  CREATE MACRO inventory_mac(raw_mac) AS (
    CASE WHEN regexp_full_match(lower(trim(raw_mac)), '${MAC_PATTERN}')
    THEN nullif(nullif(regexp_replace(lower(trim(raw_mac)), '${MAC_PATTERN}',
         '\\1:\\2:\\3:\\4:\\5:\\6'), '00:00:00:00:00:00'), 'ff:ff:ff:ff:ff:ff') END
  );
  ALTER TABLE devices RENAME TO devices_v1;
  CREATE TABLE devices (
    device_key VARCHAR PRIMARY KEY,
    mac VARCHAR NOT NULL,
    source VARCHAR,
    ip VARCHAR,
    hostname VARCHAR,
    ssid VARCHAR,
    switch_name VARCHAR,
    port VARCHAR,
    first_seen TIMESTAMPTZ NOT NULL,
    last_seen TIMESTAMPTZ NOT NULL,
    baseline BOOLEAN NOT NULL DEFAULT false,
    confirmed_at TIMESTAMPTZ,
    nickname VARCHAR
  );
  INSERT INTO devices (device_key, mac, source, ip, hostname, ssid,
                       first_seen, last_seen, baseline, confirmed_at)
  SELECT identity_mac, identity_mac, arg_max(source, last_seen), arg_max(ip, last_seen),
         arg_max(hostname, last_seen), arg_max(ssid, last_seen),
         min(first_seen), max(last_seen), bool_or(baseline OR first_seen = source_start),
         CASE WHEN min(first_seen) < max(last_seen) THEN max(last_seen) END
  FROM (SELECT *, inventory_mac(mac) AS identity_mac,
               min(first_seen) OVER (PARTITION BY source) AS source_start FROM devices_v1)
  WHERE identity_mac IS NOT NULL AND source IN ('wifi', 'dhcp')
  GROUP BY identity_mac;

  CREATE TABLE inventory_baselines (source VARCHAR PRIMARY KEY, started_at TIMESTAMPTZ NOT NULL);
  INSERT INTO inventory_baselines
    SELECT source, min(first_seen) FROM devices GROUP BY source;
`

interface Observation {
  mac: string
  source: 'wifi' | 'dhcp'
  hasLease: boolean
  ip: string | null
  hostname: string | null
  ssid: string | null
}

function known(value?: string): string | null {
  const text = value?.trim()
  return text && text.toLowerCase() !== 'unknown' ? text : null
}

export async function upsertDevices(connection: DuckDBConnection, data: DashboardData, ts: Date): Promise<number> {
  const seenAt = ts.toISOString()
  const observations = new Map<string, Observation>()
  function observe(source: Observation['source'], client: { mac: string; ip: string; hostname: string; ssid?: string }) {
    const mac = inventoryMac(client.mac)
    if (!mac) return
    const existing = observations.get(mac)
    observations.set(mac, {
      mac,
      source: existing?.source ?? source,
      hasLease: source === 'dhcp' || Boolean(existing?.hasLease),
      ip: existing?.ip ?? known(client.ip),
      hostname: existing?.hostname ?? known(client.hostname),
      ssid: existing?.ssid ?? known(client.ssid),
    })
  }

  // A successful empty response establishes a baseline; a failed poll does not.
  // Older snapshots without source status can only establish it with evidence.
  const wifi = data.sources?.wifi?.ok ?? data.wifiClients.length > 0
  const dhcp = data.sources?.dhcp?.ok ?? Boolean(data.dhcpLeases?.length)
  if (!wifi && !dhcp) return 0
  if (wifi) {
    for (const client of data.wifiClients) observe('wifi', client)
  }
  if (dhcp) {
    for (const lease of data.dhcpLeases ?? []) {
      if (lease.status !== 'expired') observe('dhcp', lease)
    }
  }

  await connection.run(
    `INSERT OR IGNORE INTO inventory_baselines
     SELECT source, $1::TIMESTAMPTZ FROM (VALUES ('wifi', $2), ('dhcp', $3)) s(source, ok) WHERE ok`,
    [seenAt, wifi, dhcp]
  )
  if (!observations.size) return 0

  const params: DuckDBValue[] = [seenAt]
  const tuples = Array.from(observations.values(), row => {
    const values = [row.mac, row.source, row.ip, row.hostname, row.ssid, row.hasLease]
    return `(${values.map(value => `$${params.push(value)}`).join(', ')})`
  })
  // A replay, or a MAC present in both lists in one poll, is not confirmation.
  // A first observation in either source's initial list belongs to baseline,
  // even when Wi-Fi supplies the preferred display fields for a DHCP client.
  await connection.run(
    `INSERT INTO devices (device_key, mac, source, ip, hostname, ssid, first_seen, last_seen, baseline)
     SELECT mac, mac, obs.source, ip, hostname, ssid, $1::TIMESTAMPTZ, $1::TIMESTAMPTZ,
            greatest(primary_source.started_at, lease_source.started_at) >= $1::TIMESTAMPTZ
     FROM (VALUES ${tuples.join(', ')}) obs(mac, source, ip, hostname, ssid, has_lease)
     JOIN inventory_baselines primary_source ON primary_source.source = obs.source
     LEFT JOIN inventory_baselines lease_source ON obs.has_lease AND lease_source.source = 'dhcp'
     ON CONFLICT (device_key) DO UPDATE SET
       source = excluded.source,
       ip = coalesce(excluded.ip, devices.ip),
       hostname = coalesce(excluded.hostname, devices.hostname),
       ssid = coalesce(excluded.ssid, devices.ssid),
       confirmed_at = coalesce(devices.confirmed_at, excluded.last_seen),
       last_seen = excluded.last_seen
     WHERE excluded.last_seen > devices.last_seen`,
    params
  )
  return observations.size
}

export function nicknameUpdate(value: unknown): { deviceKey: string; nickname: string | null } | null {
  if (!value || typeof value !== 'object' || !('deviceKey' in value) || !('nickname' in value)) return null
  const deviceKey = inventoryMac(value.deviceKey)
  const { nickname } = value
  if (!deviceKey || (nickname !== null && typeof nickname !== 'string')) return null
  if (nickname && (nickname.length > 64 || /[\u0000-\u001f\u007f]/.test(nickname))) return null
  return { deviceKey, nickname: nickname?.trim() || null }
}

export async function setDeviceNickname(
  connection: DuckDBConnection, deviceKey: string, nickname: string | null
): Promise<boolean> {
  const result = await connection.runAndReadAll(
    'UPDATE devices SET nickname = $2 WHERE device_key = $1 RETURNING device_key',
    [deviceKey, nickname]
  )
  return result.getRowObjectsJS().length === 1
}

export async function newDevicesReport(
  connection: DuckDBConnection, start: string, end: string
): Promise<NewDeviceRow[]> {
  // db loads schema (including this module) at initialization.
  const { queryRows } = await import('./db')
  return queryRows<NewDeviceRow>(
    connection,
    `SELECT device_key AS "deviceKey", mac, source, ip, coalesce(nickname, hostname) AS hostname,
            nickname, ssid, switch_name AS "switchName", port, first_seen AS "firstSeen", last_seen AS "lastSeen"
     FROM devices
     WHERE NOT baseline AND first_seen >= $1::TIMESTAMPTZ AND first_seen < $2::TIMESTAMPTZ
       AND confirmed_at < $2::TIMESTAMPTZ
     ORDER BY first_seen DESC, device_key
     LIMIT 200`,
    [start, end]
  )
}

export async function topDevicesReport(
  connection: DuckDBConnection, start: string, limit: number, end: string
): Promise<HistoricalDeviceRow[]> {
  const { queryRows } = await import('./db')
  // A current lease is not evidence of who held an IP in an older sample.
  // Combine simultaneous addresses before counting appearances or peaks.
  return queryRows<HistoricalDeviceRow>(
    connection,
    `WITH samples AS (
       SELECT ts, ip, inventory_mac(mac) AS mac, hostname, sent_bytes, rcvd_bytes, sessions
       FROM device_traffic WHERE ts >= $1::TIMESTAMPTZ AND ts < $2::TIMESTAMPTZ
     ), per_poll AS (
       SELECT ts, mac, CASE WHEN mac IS NULL THEN ip END AS fallback_ip,
              arg_max(ip, sent_bytes + rcvd_bytes ORDER BY ip) AS ip,
              max(nullif(hostname, 'Unknown')) AS hostname,
              sum(sent_bytes) AS sent, sum(rcvd_bytes) AS rcvd, sum(sessions) AS sessions
       FROM samples
       GROUP BY ts, mac, fallback_ip
     ), ranked AS (
       SELECT mac, arg_max(ip, ts) AS ip, arg_max(hostname, ts) AS hostname,
              count(*) AS appearances, sum(sent) AS sent, sum(rcvd) AS rcvd,
              max(sent + rcvd) AS peak, avg(sessions) AS avg_sessions, max(ts) AS last_seen
       FROM per_poll GROUP BY mac, fallback_ip
     )
     SELECT r.ip, r.mac, coalesce(d.nickname, d.hostname, r.hostname) AS hostname, d.nickname,
            100.0 * r.appearances / polls.n AS "presencePct",
            r.sent / polls.n AS "avgSentBytes", r.rcvd / polls.n AS "avgRcvdBytes",
            r.peak AS "peakBytes", r.avg_sessions AS "avgSessions", r.last_seen AS "lastSeen"
     FROM ranked r CROSS JOIN (SELECT count(DISTINCT ts) AS n FROM samples) polls
     LEFT JOIN devices d ON d.device_key = r.mac
     ORDER BY r.sent + r.rcvd DESC, r.mac, r.ip
     LIMIT $3`,
    [start, end, limit]
  )
}
