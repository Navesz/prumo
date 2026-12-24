#!/usr/bin/env node
// Reads every provider and writes the open catalogue, without a database.
//
//   data/catalog.json    every model with its price, source, date and method
//   data/history.jsonl   one line per price that changed, ever
//   data/report.json     how the reading went, for the workflow that opens an issue
//
// What is already in the folder is the last good reading: a provider that fails, or that
// lost more than 30% of its prices, keeps its rows from there. An empty folder is a first
// run. `.github/workflows/index.yml` runs this once a day, with the folder checked out
// from the `catalog-data` branch.
//
//   node scripts/build-catalog.mjs                 writes to data/, which git ignores
//   node scripts/build-catalog.mjs --data <dir>    writes there instead
//   node scripts/build-catalog.mjs --recorded      answers from the test fixtures, so
//                                                  the page can be built with no network
//
// Exits with 1, and writes nothing, only when there is no row at all to show.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { takeSnapshot } from '../apps/server/dist/collectors/snapshot.js'
import { historyToLines, parseDocument, toDocument } from '../packages/catalog/dist/index.js'

const { values: options } = parseArgs({
  options: { data: { type: 'string', default: 'data' }, recorded: { type: 'boolean' } },
})

const folder = resolve(options.data)
const catalogFile = join(folder, 'catalog.json')
mkdirSync(folder, { recursive: true })

const previous = existsSync(catalogFile)
  ? parseDocument(JSON.parse(readFileSync(catalogFile, 'utf8')))
  : null

// The recorded answers are a TypeScript file, which this version of Node runs as it is.
const source = options.recorded
  ? (await import('../apps/server/tests/recorded-providers.ts')).recorded
  : globalThis.fetch

const { catalog, changes, reports } = await takeSnapshot(previous, { fetchImpl: source })

for (const { provider, models, priced, unpriced, errors, refusedBecause } of reports) {
  for (const error of errors) process.stderr.write(`  ! ${provider}: ${error}\n`)
  process.stdout.write(`${provider.padEnd(12)} ${models} models, ${priced} with a price\n`)
  if (unpriced.length > 0) {
    process.stdout.write(
      `${' '.repeat(13)}without: ${unpriced.map(([why, n]) => `${n} ${why}`).join(', ')}\n`,
    )
  }
  if (refusedBecause !== null) {
    process.stderr.write(`  ! ${provider}: kept the last good reading, because ${refusedBecause}\n`)
  }
}

if (catalog.models.length === 0) {
  process.stderr.write('Nothing was read and nothing was stored before. Nothing written.\n')
  process.exit(1)
}

writeFileSync(catalogFile, `${JSON.stringify(toDocument(catalog), null, 1)}\n`)
appendFileSync(join(folder, 'history.jsonl'), historyToLines(changes))
writeFileSync(join(folder, 'report.json'), `${JSON.stringify(reports, null, 1)}\n`)

process.stdout.write(`\n${catalog.models.length} models, ${changes.length} price changes\n`)
process.stdout.write(`${folder}\n`)
