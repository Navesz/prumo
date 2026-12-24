#!/usr/bin/env node
// Collects the price index from every provider that publishes one, and writes it.
//
// Runs as the database OWNER, on its own pool: `prumo_app` has SELECT on the
// catalogue and nothing else. Nothing schedules it yet: run it by hand, or from cron.
// Prices older than 30 days leave the ranking, so once a day is plenty and once a
// month is too late.
//
// Exits with 1 when a provider could not be read, or came back with so few prices that
// the reader is probably broken. The prices it already had are then left as they were.
//
// Every provider that publishes NOTHING machine-readable is reported by name at
// the end. Silence would read as "no prices exist".
import { collectInto } from '../apps/server/dist/collectors/run.js'
import { catalogCounts } from '../apps/server/dist/db/catalog.js'
import { createDb, createPool, unreachableDatabase } from '../apps/server/dist/db/connection.js'

const url = process.env.DATABASE_URL
if (!url) {
  process.stderr.write('DATABASE_URL is required. See .env.example.\n')
  process.exit(78)
}

const pool = createPool({ connectionString: url, applicationName: 'prumo-collector', max: 2 })
const db = createDb(pool)

// Named so the report can say what is missing rather than leaving a gap.
const NO_MACHINE_READABLE_PRICE = [
  'replicate',
  'runware',
  'bfl',
  'openai',
  'google',
  'kie',
  'wavespeed',
  'together',
  'novita',
  'segmind',
]

const WITHOUT_A_PRICE = {
  billed_per_token: 'billed per token',
  billed_by_time: 'billed by GPU time',
  published_not_parsed: 'published in words or units not read yet',
  not_verified: 'not verified',
  not_published: 'not published',
}

const column = (value, width) => String(value).padStart(width)

// Before the first request: a run that cannot store what it reads should not ask three
// companies for it.
await catalogCounts(db).catch((error) => {
  process.stderr.write(`${unreachableDatabase(error, url) ?? error.message}\n`)
  process.exit(1)
})

try {
  for await (const report of collectInto(db)) {
    const { provider, models, unpriced, errors, stored, refusedBecause } = report

    for (const error of errors) process.stderr.write(`  ! ${provider}: ${error}\n`)
    if (errors.length > 0 || stored === null) process.exitCode = 1

    if (stored === null) {
      process.stderr.write(`  ! ${provider}: nothing was stored, because ${refusedBecause}\n`)
      continue
    }

    process.stdout.write(
      `${provider.padEnd(12)} ${column(models, 4)} models · ` +
        `${column(stored.pricesOpened, 3)} new prices · ` +
        `${column(stored.pricesClosed, 3)} closed · ` +
        `${column(stored.unchanged, 3)} unchanged · ` +
        `${column(stored.retired, 3)} models gone\n`,
    )
    if (unpriced.length > 0) {
      const reasons = unpriced.map(([reason, count]) => `${count} ${WITHOUT_A_PRICE[reason]}`)
      process.stdout.write(`${' '.repeat(18)}no price to compare: ${reasons.join(' · ')}\n`)
    }
  }

  const counts = await catalogCounts(db)
  process.stdout.write(`\ncatalogue: ${counts.models} models, ${counts.prices} current prices\n`)
  process.stdout.write(
    `no machine-readable price yet: ${NO_MACHINE_READABLE_PRICE.join(', ')}\n` +
      'Those arrive by hand, through a pull request carrying the source URL and the date.\n',
  )
} finally {
  await pool.end().catch(() => undefined)
}
