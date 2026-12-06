import crypto from 'crypto'
import os from 'os'
import path from 'path'
import type { TimeRange } from '@/lib/types'
import { withConnection } from './db'
import { rangeStart } from './queries'

// Table name -> column used for the time filter
export const EXPORTABLE_TABLES: Record<string, string> = {
  interface_metrics: 'ts',
  sdwan_metrics: 'ts',
  system_metrics: 'ts',
  client_counts: 'ts',
  client_snapshots: 'ts',
  device_traffic: 'ts',
  app_traffic: 'ts',
  security_events: 'ts',
  vpn_status: 'ts',
  hardware_metrics: 'ts',
  devices: 'last_seen',
  interface_metrics_1h: 'bucket',
  sdwan_metrics_1h: 'bucket',
  system_metrics_1h: 'bucket',
  client_counts_1h: 'bucket',
}

// Writes the CSV to a temp file and returns its path; the caller deletes it
export async function exportTableCsv(table: string, range: TimeRange): Promise<string> {
  const timeColumn = EXPORTABLE_TABLES[table]
  if (!timeColumn) throw new Error(`Table ${table} is not exportable`)

  const file = path.join(os.tmpdir(), `fortigate-export-${crypto.randomUUID()}.csv`)
  // COPY does not accept bound parameters; the table comes from the allowlist and
  // the timestamp is generated here, so neither carries user input
  const start = rangeStart(range).toISOString()

  await withConnection(connection =>
    connection.run(
      `COPY (
         SELECT * FROM ${table}
         WHERE ${timeColumn} >= '${start}'::TIMESTAMPTZ
         ORDER BY ${timeColumn}
       ) TO '${file}' (HEADER, DELIMITER ',')`
    )
  )
  return file
}
