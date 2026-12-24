#!/usr/bin/env node
// `npm run migrar`: applies pending migrations and exits.
//
// The server already does this at boot, so a normal install never needs it. It is
// for looking at a migration on its own, or for running it before a deploy. Only
// DATABASE_URL is read: no KEK is needed to change a schema.
import { unreachableDatabase } from '../apps/server/dist/db/connection.js'
import { migrateDatabase } from '../apps/server/dist/db/migrate.js'

const url = process.env.DATABASE_URL
if (!url) {
  process.stderr.write(
    'DATABASE_URL is required. Run `node scripts/create-env.mjs` to write a .env with one.\n',
  )
  process.exit(78)
}

try {
  const { applied, current } = await migrateDatabase(url)
  process.stdout.write(
    applied.length > 0
      ? `Applied ${applied.length}: ${applied.join(', ')}\n`
      : `Nothing to apply. The database is at ${current}.\n`,
  )
} catch (error) {
  const unreachable = unreachableDatabase(error, url)
  if (unreachable === null) throw error
  process.stderr.write(`${unreachable}\n`)
  process.exitCode = 1
}
