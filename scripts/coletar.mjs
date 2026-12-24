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
import { falCollector } from '../apps/server/dist/collectors/fal.js'
import { isUnpriced } from '../apps/server/dist/collectors/index.js'
import { openRouterCollector } from '../apps/server/dist/collectors/openrouter.js'
import { deepInfraCollector } from '../apps/server/dist/collectors/deepinfra.js'
import { judge } from '../apps/server/dist/collectors/verdict.js'
import { createDb, createPool, unreachableDatabase } from '../apps/server/dist/db/connection.js'
import {
  catalogCounts,
  markMissing,
  pricedModels,
  writeCatalog,
} from '../apps/server/dist/db/catalog.js'

const url = process.env.DATABASE_URL
if (!url) {
  process.stderr.write('DATABASE_URL is required. See .env.example.\n')
  process.exit(78)
}

const pool = createPool({ connectionString: url, applicationName: 'prumo-collector', max: 2 })
const db = createDb(pool)

const COLLECTORS = [falCollector, openRouterCollector, deepInfraCollector]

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

/** "31 billed per token · 48 billed by GPU time", most common first. */
function missing(models) {
  const counts = new Map()
  for (const { price } of models) {
    if (isUnpriced(price)) counts.set(price.reason, (counts.get(price.reason) ?? 0) + 1)
  }
  return [...counts]
    .sort(([, a], [, b]) => b - a)
    .map(([reason, count]) => `${count} ${WITHOUT_A_PRICE[reason]}`)
    .join(' · ')
}

// Before the first request: a run that cannot store what it reads should not ask three
// companies for it.
await catalogCounts(db).catch((error) => {
  process.stderr.write(`${unreachableDatabase(error, url) ?? error.message}\n`)
  process.exit(1)
})

try {
  for (const collector of COLLECTORS) {
    const { provider } = collector
    const startedAt = new Date()
    const result = await collector.collect(globalThis.fetch, startedAt)
    const verdict = judge(result, await pricedModels(db, provider))

    for (const error of result.errors) process.stderr.write(`  ! ${provider}: ${error}\n`)

    if (!verdict.store) {
      process.stderr.write(`  ! ${provider}: nothing was stored, because ${verdict.why}\n`)
      process.exitCode = 1
      continue
    }

    const written = await writeCatalog(db, result.models)
    const retired = verdict.complete ? await markMissing(db, provider, startedAt) : 0
    if (!verdict.complete) process.exitCode = 1

    const without = missing(result.models)
    process.stdout.write(
      `${provider.padEnd(12)} ${String(result.models.length).padStart(4)} models · ` +
        `${String(written.pricesOpened).padStart(3)} new prices · ` +
        `${String(written.pricesClosed).padStart(3)} closed · ` +
        `${String(written.unchanged).padStart(3)} unchanged · ` +
        `${String(retired).padStart(3)} models gone\n` +
        (without === '' ? '' : `${' '.repeat(18)}no price to compare: ${without}\n`),
    )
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
