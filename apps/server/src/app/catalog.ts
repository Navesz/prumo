import { identifyModel } from '../domain/model-identity.js'
import {
  costPerImage,
  isFresh,
  REFERENCE_TARGET,
  type Assumption,
  type NoCostReason,
  type Target,
} from '../domain/pricing.js'
import type { CatalogRow } from './ports.js'
import type { UnitOfWork } from './unit-of-work.js'

export interface CatalogDeps {
  readonly uow: UnitOfWork
  readonly clock: { now(): Date }
}

export interface IndexEntry {
  readonly modelId: string
  readonly modelKey: string
  readonly modelLabel: string
  readonly maker: string | null
  readonly matchedBy: 'known-family' | 'unresolved'
  readonly provider: string
  readonly providerName: string
  readonly name: string
  readonly family: string | null
  readonly tasks: readonly string[]
  readonly watermark: 'synthid' | 'none' | 'unknown'
  /** Cost of one image at the target, in nano-USD. Null when not comparable. */
  readonly costNano: bigint | null
  /** Why it is not comparable, or how the number was arrived at. */
  readonly explanation: string
  /** Which kind of missing it is. Null when there is a cost. */
  readonly noCostReason: NoCostReason | null
  /** What the figure rests on besides the size. Null when there is no cost. */
  readonly assumes: Assumption | null
  readonly basis: string | null
  readonly source: string | null
  readonly collectedAt: Date | null
  readonly method: string | null
  /** False once the price is older than thirty days. It ranks below every fresh one. */
  readonly fresh: boolean
  readonly note: string | null
}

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

    const entries = rows.map((row) => toEntry(row, target, now))

    return entries.sort(cheapestFirst)
  }

  return { index }
}

/**
 * Fresh prices, cheapest first. Then the stale ones, then everything without a cost.
 *
 * Unknown must not sort as zero, which would put it at the top of a price list. And a
 * price from sixty days ago must not lead the list either, however low it was.
 */
function cheapestFirst(a: IndexEntry, b: IndexEntry): number {
  const group = (e: IndexEntry): number => (e.costNano === null ? 2 : e.fresh ? 0 : 1)
  if (group(a) !== group(b)) return group(a) - group(b)
  if (a.costNano === null || b.costNano === null || a.costNano === b.costNano) {
    return a.name.localeCompare(b.name)
  }
  return a.costNano < b.costNano ? -1 : 1
}

function toEntry(row: CatalogRow, target: Target, now: Date): IndexEntry {
  // The endpoint id matters as much as the display name: fal gives a model and its LoRA
  // route the same title. `modelId` is `provider:endpoint`.
  const identity = identifyModel(row.name, row.modelId.slice(row.provider.length + 1))

  const model = {
    modelId: row.modelId,
    modelKey: identity.key,
    modelLabel: identity.label,
    maker: identity.maker,
    matchedBy: identity.matchedBy,
    provider: row.provider,
    providerName: row.providerName,
    name: row.name,
    family: row.family,
    tasks: row.tasks,
    watermark: row.watermark,
  }

  if (!row.price) {
    return {
      ...model,
      costNano: null,
      explanation: row.unpriced.detail,
      noCostReason: row.unpriced.reason,
      assumes: null,
      basis: null,
      source: row.unpriced.source,
      collectedAt: row.unpriced.readAt,
      method: null,
      fresh: false,
      note: null,
    }
  }

  const cost = costPerImage(
    {
      basis: row.price.basis as never,
      unitNano: row.price.unitNano,
      tokensPerImage: row.price.tokensPerImage ?? undefined,
      formula: row.price.formula as never,
      mode: row.price.mode ?? undefined,
      inputImageNano: row.price.inputImageNano ?? undefined,
    },
    target,
    identity.usualSteps,
  )

  return {
    ...model,
    costNano: cost.comparable ? cost.nano : null,
    explanation: cost.comparable ? cost.explanation : cost.reason,
    noCostReason: cost.comparable ? null : cost.code,
    assumes: cost.comparable ? cost.assumes : null,
    basis: row.price.basis,
    source: row.price.source,
    collectedAt: row.price.collectedAt,
    method: row.price.method,
    fresh: isFresh(row.price.collectedAt, now),
    note: row.price.note,
  }
}

export type Catalog = ReturnType<typeof createCatalog>
