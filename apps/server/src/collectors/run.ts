import { markMissing, pricedModels, writeCatalog, type CatalogWriteResult } from '../db/catalog.js'
import type { Db } from '../db/connection.js'
import { deepInfraCollector } from './deepinfra.js'
import { falCollector } from './fal.js'
import { isUnpriced, type Collector, type Unpriced } from './index.js'
import { openRouterCollector } from './openrouter.js'
import { judge } from './verdict.js'

export const COLLECTORS: readonly Collector[] = [
  falCollector,
  openRouterCollector,
  deepInfraCollector,
]

export interface ProviderReport {
  readonly provider: string
  readonly models: number
  /** Models without a price to compare, by reason, most common first. */
  readonly unpriced: ReadonlyArray<readonly [Unpriced['reason'], number]>
  readonly errors: readonly string[]
  /** What changed in the database. Null when the collection was refused. */
  readonly stored: (CatalogWriteResult & { readonly retired: number }) | null
  readonly refusedBecause: string | null
}

/**
 * Reads each provider and stores what it found, one provider at a time.
 *
 * One that fails does not stop the others: their prices are just as old. And one that is
 * refused leaves its last prices in place, with their own dates.
 */
export async function* collectInto(
  db: Db,
  {
    collectors = COLLECTORS,
    fetchImpl = globalThis.fetch,
    now = () => new Date(),
  }: {
    collectors?: readonly Collector[]
    fetchImpl?: typeof globalThis.fetch
    now?: () => Date
  } = {},
): AsyncGenerator<ProviderReport> {
  for (const collector of collectors) {
    const { provider } = collector
    const startedAt = now()
    const { models, errors } = await collector.collect(fetchImpl, startedAt)
    const verdict = judge({ provider, models, errors }, await pricedModels(db, provider))

    const reasons = new Map<Unpriced['reason'], number>()
    for (const { price } of models) {
      if (isUnpriced(price)) reasons.set(price.reason, (reasons.get(price.reason) ?? 0) + 1)
    }
    const report = {
      provider,
      models: models.length,
      unpriced: [...reasons].sort(([, a], [, b]) => b - a),
      errors,
    }

    if (!verdict.store) {
      yield { ...report, stored: null, refusedBecause: verdict.why }
      continue
    }

    const written = await writeCatalog(db, models)
    // A page that did not answer may be the one a model is on, so nothing is retired on
    // the word of a partial reading.
    const retired = verdict.complete ? await markMissing(db, provider, startedAt) : 0
    yield { ...report, stored: { ...written, retired }, refusedBecause: null }
  }
}
