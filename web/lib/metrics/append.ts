import { timestampTZValue, type DuckDBConnection } from '@duckdb/node-api'

export type ColumnType = 'timestamptz' | 'varchar' | 'double' | 'bigint' | 'integer' | 'boolean'

export type CellValue = Date | string | number | boolean | null | undefined

// Rows must list values in the table's column order
export async function appendRows(
  connection: DuckDBConnection,
  table: string,
  columns: ColumnType[],
  rows: CellValue[][]
): Promise<number> {
  if (rows.length === 0) return 0

  const appender = await connection.createAppender(table)
  try {
    for (const row of rows) {
      columns.forEach((type, index) => {
        const value = row[index]
        if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
          appender.appendNull()
          return
        }
        switch (type) {
          case 'timestamptz':
            appender.appendTimestampTZ(timestampTZValue(BigInt((value as Date).getTime()) * BigInt(1000)))
            break
          case 'varchar':
            appender.appendVarchar(String(value))
            break
          case 'double':
            appender.appendDouble(Number(value))
            break
          case 'bigint':
            appender.appendBigInt(BigInt(Math.round(Number(value))))
            break
          case 'integer':
            appender.appendInteger(Math.round(Number(value)))
            break
          case 'boolean':
            appender.appendBoolean(Boolean(value))
            break
        }
      })
      appender.endRow()
    }
    appender.flushSync()
  } finally {
    appender.closeSync()
  }
  return rows.length
}
