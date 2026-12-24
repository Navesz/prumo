import {
  changesBetween,
  modelId,
  samePrice,
  type Catalog,
  type CatalogModel,
  type PriceChange,
  type PriceRecord,
  type ProviderReading,
} from '@prumo/catalog'
import { countReasons, isUnpriced, type CollectedModel, type Collector } from './index.js'
import { COLLECTORS } from './run.js'
import { judge } from './verdict.js'

export interface SnapshotReport {
  readonly provider: string
  readonly models: number
  readonly priced: number
  readonly unpriced: ReturnType<typeof countReasons>
  readonly errors: readonly string[]
  /** Null when the reading was accepted. */
  readonly refusedBecause: string | null
}

export interface Snapshot {
  readonly catalog: Catalog
  /** What is new since `previous`, for the history. */
  readonly changes: readonly PriceChange[]
  readonly reports: readonly SnapshotReport[]
}

/**
 * Reads every provider and puts the result on top of the last catalogue.
 *
 * The same rules as `collectInto`, with a file in the place of the database: this is what
 * the public page is made from, and it runs where there is no Postgres. A provider that
 * fails, or that lost too many prices, keeps its last good rows with their own dates. The
 * page then says so, and after thirty days they leave the ranking by themselves.
 */
export async function takeSnapshot(
  previous: Catalog | null,
  {
    collectors = COLLECTORS,
    fetchImpl = globalThis.fetch,
    now = () => new Date(),
  }: {
    collectors?: readonly Collector[]
    fetchImpl?: typeof globalThis.fetch
    now?: () => Date
  } = {},
): Promise<Snapshot> {
  const reports: SnapshotReport[] = []
  const providers: ProviderReading[] = []
  const models: CatalogModel[] = []

  for (const collector of collectors) {
    const { provider } = collector
    const startedAt = now()
    const before = (previous?.models ?? []).filter((m) => m.provider === provider)
    const result = await collector.collect(fetchImpl, startedAt)
    const verdict = judge(result, before.filter((m) => m.price !== null).length)

    reports.push({
      provider,
      models: result.models.length,
      priced: result.models.filter((m) => !isUnpriced(m.price)).length,
      unpriced: countReasons(result.models),
      errors: result.errors,
      refusedBecause: verdict.store ? null : verdict.why,
    })

    if (!verdict.store) {
      const last = previous?.providers.find((p) => p.id === provider)
      const refused = { at: startedAt, why: verdict.why }
      providers.push({ id: provider, readAt: last?.readAt ?? null, refused })
      models.push(...before)
      continue
    }

    const known = new Map(before.map((m) => [m.endpoint, m]))
    const read = result.models.map((m) => toCatalogModel(m, known.get(m.endpointId)))
    providers.push({ id: provider, readAt: startedAt, refused: null })
    models.push(...read)

    // A page that did not answer may be the one a model is on, so nothing is dropped on
    // the word of a partial reading.
    if (!verdict.complete) {
      const seen = new Set(read.map((m) => m.endpoint))
      models.push(...before.filter((m) => !seen.has(m.endpoint)))
    }
  }

  // The same order every time, so the difference between two days is what changed.
  models.sort((a, b) => (modelId(a) < modelId(b) ? -1 : 1))

  return {
    catalog: { generatedAt: now(), providers, models },
    changes: changesBetween(previous?.models ?? [], models),
    reports,
  }
}

function toCatalogModel(read: CollectedModel, before: CatalogModel | undefined): CatalogModel {
  const missing = isUnpriced(read.price) ? read.price : null
  const price = isUnpriced(read.price) ? null : toPriceRecord(read.price)
  const unchanged = price !== null && before !== undefined && samePrice(before.price, price)

  return {
    provider: read.provider,
    endpoint: read.endpointId,
    name: read.name,
    tasks: read.tasks,
    watermark: read.watermark,
    license: read.license ?? null,
    price,
    unpriced: missing && { reason: missing.reason, detail: missing.detail },
    note: isUnpriced(read.price) ? null : (read.price.note ?? null),
    source: read.source,
    collectedAt: read.collectedAt,
    method: read.method,
    priceSince: unchanged ? before.priceSince : price && read.collectedAt,
    retiresAt: read.retiresAt ?? null,
  }
}

/** Without the note, which is a remark beside the price and not part of it. */
function toPriceRecord({ note: _note, ...price }: PriceRecord & { note?: string }): PriceRecord {
  return price
}
