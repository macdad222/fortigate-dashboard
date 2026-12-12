// Run only with all writers stopped. Node built-ins only, so this can run
// against an offline volume without starting the app or loading its environment.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

const required = ['fortigate.db', 'metrics.duckdb', 'secrets.json']
// SQLite rebuilds its transient -shm index when reopening the database.
const sidecars = ['fortigate.db-wal', 'fortigate.db-journal', 'metrics.duckdb.wal']
const manifest = 'sha256.json'

async function transfer(action, source, target) {
  if (!['backup', 'restore'].includes(action) || !source || !target) {
    throw new Error('Usage: node offline-data.mjs backup|restore SOURCE_DIR EMPTY_TARGET_DIR')
  }
  const restore = action === 'restore'
  const entries = await readdir(source)
  const files = [...required, ...sidecars.filter(name => entries.includes(name))]
  for (const name of restore ? [...files, manifest] : files) {
    if (!entries.includes(name)) throw new Error(`Missing ${name}`)
    const info = await lstat(join(source, name))
    if (!info.isFile() || (required.includes(name) && !info.size)) {
      throw new Error(`Invalid ${name}`)
    }
  }

  const expected = restore ? JSON.parse(await readFile(join(source, manifest), 'utf8')) : null
  if (restore && (Object.keys(expected).length !== files.length || files.some(name => !expected[name]))) {
    throw new Error('Incomplete backup: files do not match manifest')
  }

  await mkdir(target, { recursive: true, mode: 0o700 })
  if (!(await lstat(target)).isDirectory() || (await readdir(target)).length) {
    throw new Error('Destination must be an empty directory')
  }

  const created = []
  const checksums = {}
  try {
    for (const name of files) {
      const hash = createHash('sha256')
      const input = createReadStream(join(source, name))
      const output = createWriteStream(join(target, name), { flags: 'wx', mode: 0o600 })
      output.once('open', () => created.push(name))
      input.on('data', chunk => hash.update(chunk))
      await pipeline(input, output)
      checksums[name] = hash.digest('hex')
      if (restore && expected[name] !== checksums[name]) throw new Error(`Checksum mismatch: ${name}`)
    }
    if (!restore) {
      await writeFile(join(target, manifest), JSON.stringify(checksums), { flag: 'wx', mode: 0o600 })
    }
  } catch (error) {
    // Never leave a usable-looking partial restore after a failed copy.
    await Promise.all(created.map(name => unlink(join(target, name))))
    throw error
  }
}

try {
  await transfer(...process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
