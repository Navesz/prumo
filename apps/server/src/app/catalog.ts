import { cheapestFirst, evaluate, REFERENCE_TARGET, type Offer, type Target } from '@prumo/catalog'
import type { CatalogRow } from './ports.js'
import type { UnitOfWork } from './unit-of-work.js'

export interface CatalogDeps {
  readonly uow: UnitOfWork
  readonly clock: { now(): Date }
}

export type IndexEntry = CatalogRow & Offer

export function createCatalog(deps: CatalogDeps) {
  const { uow, clock } = deps

  /**
   * The whole index, in one table, cheapest first.
   *
   * Open to anybody: no account, no key. Handing a service an API key is a
   * decision, and nobody should have to make it before seeing a single price.
   *
   * A model without a price to compare still appears, with the reason. A list of only
   * what was easy to read looks like the whole market.
   */
  async function index(target: Target = REFERENCE_TARGET): Promise<IndexEntry[]> {
    const now = clock.now()
    const rows = await uow.run({ kind: 'public' }, (repos) => repos.catalog.list())

    return rows.map((row) => ({ ...row, ...evaluate(row, target, now) })).sort(cheapestFirst)
  }

  return { index }
}

export type Catalog = ReturnType<typeof createCatalog>
