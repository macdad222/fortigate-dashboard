import fs from 'fs'
import path from 'path'
import Database from 'better-sqlite3'
import type { DuckDBConnection } from '@duckdb/node-api'
import { interfaceRawName } from '@/lib/fortigate/aliases'
import { appendRows, type CellValue, type ColumnType } from './append'

const SQLITE_PATH = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'fortigate.db')
const IMPORT_MARKER = 'legacy_sqlite_import'
const BATCH_SIZE = 10000

// SQLite CURRENT_TIMESTAMP values are UTC without a zone suffix
function parseSqliteTimestamp(value: string): Date {
  return new Date(`${value.replace(' ', 'T')}Z`)
}

function tableExists(sqlite: Database.Database, table: string): boolean {
  return Boolean(
    sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
  )
}

async function copyTable(
  connection: DuckDBConnection,
  sqlite: Database.Database,
  sourceSql: string,
  targetTable: string,
  columns: ColumnType[],
  toRow: (row: any) => CellValue[]
): Promise<number> {
  let batch: CellValue[][] = []
  let total = 0
  const rows = sqlite.prepare(sourceSql).iterate()
  for (let next = rows.next(); !next.done; next = rows.next()) {
    batch.push(toRow(next.value))
    if (batch.length >= BATCH_SIZE) {
      total += await appendRows(connection, targetTable, columns, batch)
      batch = []
    }
  }
  total += await appendRows(connection, targetTable, columns, batch)
  return total
}

// Copies the pre-DuckDB metrics history once. The SQLite tables are left in place.
export async function importLegacySqliteHistory(connection: DuckDBConnection): Promise<void> {
  const marker = await connection.runAndReadAll('SELECT value FROM metrics_meta WHERE key = $1', [IMPORT_MARKER])
  if (marker.currentRowCount > 0) return

  const counts = { bandwidth: 0, sdwan: 0, clients: 0 }

  if (fs.existsSync(SQLITE_PATH)) {
    const sqlite = new Database(SQLITE_PATH, { readonly: true, fileMustExist: true })
    try {
      await connection.run('BEGIN TRANSACTION')
      try {
        if (tableExists(sqlite, 'bandwidth_history')) {
          counts.bandwidth = await copyTable(
            connection,
            sqlite,
            'SELECT timestamp, interface, rx_bytes, tx_bytes FROM bandwidth_history ORDER BY timestamp',
            'interface_metrics',
            ['timestamptz', 'varchar', 'bigint', 'bigint', 'bigint', 'bigint', 'bigint', 'bigint', 'boolean', 'double'],
            row => [
              parseSqliteTimestamp(row.timestamp),
              interfaceRawName(row.interface),
              row.rx_bytes,
              row.tx_bytes,
              null,
              null,
              null,
              null,
              true,
              null,
            ]
          )
        }
        if (tableExists(sqlite, 'sdwan_history')) {
          counts.sdwan = await copyTable(
            connection,
            sqlite,
            'SELECT timestamp, interface, latency, jitter, packet_loss, status FROM sdwan_history ORDER BY timestamp',
            'sdwan_metrics',
            ['timestamptz', 'varchar', 'varchar', 'double', 'double', 'double', 'varchar'],
            row => [
              parseSqliteTimestamp(row.timestamp),
              null,
              interfaceRawName(row.interface),
              row.latency,
              row.jitter,
              row.packet_loss,
              row.status,
            ]
          )
        }
        if (tableExists(sqlite, 'client_history')) {
          counts.clients = await copyTable(
            connection,
            sqlite,
            'SELECT timestamp, wifi_clients, switch_clients FROM client_history ORDER BY timestamp',
            'client_counts',
            ['timestamptz', 'integer', 'integer'],
            row => [parseSqliteTimestamp(row.timestamp), row.wifi_clients, row.switch_clients]
          )
        }
        await connection.run(
          'INSERT INTO metrics_meta (key, value) VALUES ($1, $2)',
          [IMPORT_MARKER, JSON.stringify({ importedAt: new Date().toISOString(), ...counts })]
        )
        await connection.run('COMMIT')
      } catch (error) {
        await connection.run('ROLLBACK')
        throw error
      }
    } finally {
      sqlite.close()
    }
  } else {
    await connection.run(
      'INSERT INTO metrics_meta (key, value) VALUES ($1, $2)',
      [IMPORT_MARKER, JSON.stringify({ importedAt: new Date().toISOString(), ...counts })]
    )
  }

  if (counts.bandwidth || counts.sdwan || counts.clients) {
    console.log(
      `Imported legacy SQLite history into DuckDB: ${counts.bandwidth} bandwidth, ${counts.sdwan} SD-WAN, ${counts.clients} client rows`
    )
  }
}
