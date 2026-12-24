#!/usr/bin/env node
// `npm run backup`: one file with the whole database, in backups/.
//
// It runs pg_dump inside the compose container, so the versions always match and
// nothing has to be installed on the host.
//
// PRUMO_KEK is not in the file, and this script never reads it. The dump holds the
// provider keys encrypted; stored next to the KEK, it would be a plain-text backup
// with extra steps. See SECURITY.md for how to restore.
import { spawnSync } from 'node:child_process'
import { closeSync, mkdirSync, openSync, renameSync, statSync, unlinkSync } from 'node:fs'

const inPostgres = ['compose', 'exec', '-T', 'postgres']
const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '')
const file = `backups/prumo-${stamp}.dump`
const partial = `${file}.partial`

mkdirSync('backups', { recursive: true })

const output = openSync(partial, 'wx', 0o600)
const dump = spawnSync(
  'docker',
  [...inPostgres, 'pg_dump', '--username=prumo', '--format=custom', 'prumo'],
  { stdio: ['ignore', output, 'inherit'] },
)
closeSync(output)

// Read back before it gets the name of a backup. A dump cut short by a full disk
// is only discovered on the day it is needed.
const input = openSync(partial, 'r')
const readable =
  dump.status === 0 &&
  spawnSync('docker', [...inPostgres, 'pg_restore', '--list'], {
    stdio: [input, 'ignore', 'inherit'],
  }).status === 0
closeSync(input)

if (!readable) {
  unlinkSync(partial)
  process.stderr.write(
    'No backup was written. Is the stack up? Check with `docker compose ps`.\n' +
      'With a Postgres of your own, use pg_dump --format=custom on your DATABASE_URL.\n',
  )
  process.exit(1)
}

renameSync(partial, file)
process.stdout.write(
  `${file} (${Math.ceil(statSync(file).size / 1024)} kB)\n` +
    'PRUMO_KEK is not in it. Keep the two in different places.\n',
)
