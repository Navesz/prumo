import { priceFromJson, providerName, type ProviderReading } from '@prumo/catalog'
import { api } from './api.js'
import type { PriceData } from './price-index/data.js'

type Entry = Awaited<ReturnType<typeof api.catalog.index>>['entries'][number]

/**
 * The price pages of a self-hosted instance, fed by its own API.
 *
 * The answer has the price as it was stated next to the cost at 1024x1024, and only the
 * first of the two is used. The page works the cost out again with the same code the
 * server ran, so another size does not need another request.
 */
export async function apiData(): Promise<PriceData> {
  const { entries, providersWithoutMachineReadablePrices } = await api.catalog.index({})
  return {
    models: entries.map(toModel),
    providers: readings(entries),
    unread: providersWithoutMachineReadablePrices.map(providerName),
    // The database keeps the history, and no route gives it out yet.
    loadHistory: null,
    files: null,
  }
}

const date = (text: string | null): Date | null => (text === null ? null : new Date(text))

function toModel(entry: Entry): PriceData['models'][number] {
  const price = entry.price && priceFromJson(entry.price)
  const reason = entry.noCostReason
  return {
    provider: entry.provider,
    endpoint: entry.endpoint,
    name: entry.name,
    tasks: entry.tasks,
    watermark: entry.watermark,
    license: entry.license,
    price,
    unpriced:
      price || reason === null || reason === 'size_not_offered'
        ? null
        : { reason, detail: entry.explanation },
    note: entry.note,
    source: entry.source,
    // The last reading of anything has a date. Without one it is as old as it gets.
    collectedAt: date(entry.collectedAt) ?? new Date(0),
    method: (entry.method ?? null) as PriceData['models'][number]['method'],
    priceSince: date(entry.priceSince),
    retiresAt: date(entry.retiresAt),
  }
}

/** The newest reading of each provider, in the order of how much there is from each. */
function readings(entries: readonly Entry[]): ProviderReading[] {
  const byProvider = new Map<string, { count: number; readAt: Date | null }>()
  for (const { provider, collectedAt } of entries) {
    const seen = byProvider.get(provider) ?? { count: 0, readAt: null }
    const at = date(collectedAt)
    byProvider.set(provider, {
      count: seen.count + 1,
      readAt: at && (seen.readAt === null || at > seen.readAt) ? at : seen.readAt,
    })
  }
  return [...byProvider]
    .sort(([, a], [, b]) => b.count - a.count)
    .map(([id, { readAt }]) => ({ id, readAt, refused: null }))
}
