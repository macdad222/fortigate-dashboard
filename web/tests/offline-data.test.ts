import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { DuckDBInstance } from '@duckdb/node-api'
import Database from 'better-sqlite3'

const script = resolve('scripts/offline-data.mjs')

function transfer(action: 'backup' | 'restore', source: string, target: string, failure?: RegExp) {
  const result = spawnSync(process.execPath, [script, action, source, target], {
    cwd: tmpdir(), env: { NODE_ENV: 'test' }, encoding: 'utf8',
  })
  assert.equal(result.status, failure ? 1 : 0, result.stderr)
  if (failure) assert.match(result.stderr, failure)
}

test('offline round trip keeps synthetic settings, metrics and install material together', async t => {
  const root = await mkdtemp(join(tmpdir(), 'offline-roundtrip-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'source')
  const snapshot = join(root, 'snapshot')
  const restored = join(root, 'restored')
  await mkdir(source)
  const sqlite = new Database(join(source, 'fortigate.db'))
  sqlite.pragma('journal_mode = WAL')
  sqlite.exec(`CREATE TABLE settings (key TEXT, value TEXT); INSERT INTO settings VALUES ('theme', 'blue')`)
  sqlite.close()

  const duck = await DuckDBInstance.create(join(source, 'metrics.duckdb'))
  const connection = await duck.connect()
  await connection.run('CREATE TABLE samples AS SELECT 42 AS latency')
  connection.closeSync()
  duck.closeSync()

  const install = JSON.stringify({ jwtSecret: 'fixture-a', encryptionSecret: 'fixture-b', encryptionSalt: 'fixture-c' })
  await writeFile(join(source, 'secrets.json'), install)
  await writeFile(join(source, 'unrelated.txt'), 'not part of the unit')
  transfer('backup', source, snapshot)
  transfer('backup', source, snapshot, /empty directory/)
  await rm(source, { recursive: true })
  await mkdir(restored)
  transfer('restore', snapshot, restored)
  transfer('restore', snapshot, restored, /empty directory/)

  assert.deepEqual((await readdir(restored)).sort(), ['fortigate.db', 'metrics.duckdb', 'secrets.json'])
  assert.equal(await readFile(join(restored, 'secrets.json'), 'utf8'), install)
  for (const dir of [snapshot, restored]) {
    for (const file of await readdir(dir)) assert.equal((await stat(join(dir, file))).mode & 0o077, 0)
  }
  const settings = new Database(join(restored, 'fortigate.db'), { readonly: true })
  assert.equal(settings.pragma('integrity_check', { simple: true }), 'ok')
  assert.deepEqual(settings.prepare('SELECT * FROM settings').get(), { key: 'theme', value: 'blue' })
  settings.close()
  const metrics = await DuckDBInstance.create(join(restored, 'metrics.duckdb'), { access_mode: 'READ_ONLY' })
  const reader = await metrics.connect()
  assert.deepEqual((await reader.runAndReadAll('SELECT * FROM samples')).getRowObjectsJS(), [{ latency: 42 }])
  reader.closeSync()
  metrics.closeSync()
})

test('optional WALs are part of the unit; missing or corrupt files fail closed', async t => {
  const root = await mkdtemp(join(tmpdir(), 'offline-incomplete-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'source')
  const snapshot = join(root, 'snapshot')
  const restored = join(root, 'restored')
  await mkdir(source)
  const files = ['fortigate.db', 'metrics.duckdb', 'fortigate.db-wal', 'metrics.duckdb.wal']
  for (const name of files) await writeFile(join(source, name), `fixture: ${name}`)
  transfer('backup', source, snapshot, /Missing secrets.json/)
  await writeFile(join(source, 'secrets.json'), '{}')
  transfer('backup', source, snapshot)
  transfer('restore', snapshot, restored)
  for (const name of files) assert.equal(await readFile(join(restored, name), 'utf8'), `fixture: ${name}`)
  await rm(restored, { recursive: true })
  await writeFile(join(snapshot, 'secrets.json'), '{"changed":true}')
  transfer('restore', snapshot, restored, /Checksum mismatch/)
  assert.deepEqual(await readdir(restored), [])
  await unlink(join(snapshot, 'metrics.duckdb.wal'))
  transfer('restore', snapshot, restored, /Incomplete backup/)
  assert.deepEqual(await readdir(restored), [])
})
