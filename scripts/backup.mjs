#!/usr/bin/env node
// `npm run backup`: one file with the whole database, in backups/.
//
// It runs pg_dump inside the compose container, so the versions always match and
// nothing has to be installed on the host.
//
// PRUMO_KEK is not in the file, and this script never reads it. The dump holds the
// provider keys encrypted; stored next to the KEK, it would be a plain-text backup
// with extra steps. SECURITY.md, item 4, has the commands to restore one.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, open, rename, unlink } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'

const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '')
const file = `backups/prumo-${stamp}.dump`
const partial = `${file}.partial`

function inPostgres(command, stdio) {
  return spawn('docker', ['compose', 'exec', '-T', 'postgres', ...command], { stdio })
}

async function succeeded(child) {
  const [code] = await once(child, 'exit')
  return code === 0
}

await mkdir('backups', { recursive: true })
const output = await open(partial, 'wx+', 0o600)
let bytes = 0

try {
  const dump = inPostgres(
    ['pg_dump', '--username=prumo', '--format=custom', 'prumo'],
    ['ignore', output.fd, 'inherit'],
  )
  if (!(await succeeded(dump))) throw new Error('pg_dump failed')

  // Read back to the last byte before it gets the name of a backup. A dump that was
  // cut short is otherwise only noticed on the day it is needed.
  const check = inPostgres(['pg_restore', '--file=/dev/null'], ['pipe', 'ignore', 'inherit'])
  const [readable] = await Promise.all([
    succeeded(check),
    pipeline(output.createReadStream({ start: 0, autoClose: false }), check.stdin),
  ])
  if (!readable) throw new Error('pg_restore could not read the dump back')

  bytes = (await output.stat()).size
} catch (error) {
  await output.close()
  await unlink(partial)
  process.stderr.write(
    `No backup was written: ${error.message}.\n` +
      'Is the stack up? Check with `docker compose ps`. With a Postgres of your own, use\n' +
      '`pg_dump --format=custom` on your DATABASE_URL instead.\n',
  )
  process.exit(1)
}

await output.close()
await rename(partial, file)
process.stdout.write(
  `${file} (${Math.ceil(bytes / 1024)} kB)\n` +
    'PRUMO_KEK is not in it. Keep the two in different places.\n',
)
