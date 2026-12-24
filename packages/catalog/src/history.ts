import {
  CatalogFormatError,
  date,
  priceFromJson,
  priceToJson,
  record,
  samePrice,
  text,
} from './json.js'
import { modelId, type CatalogModel, type UnpricedReason } from './offer.js'
import type { PriceRecord } from './pricing.js'

/**
 * Every price this index has ever read, as a list of changes.
 *
 * A line is added when a price is read for the first time, when it changes, when it goes
 * away, and when the route itself does. Nothing is added on a day without news, and no
 * line is ever edited. So the price on a given day is the last line at or before it.
 *
 * It keeps the price as the provider stated it, not the cost of one image: the page can
 * then draw the past at the size somebody asks for today.
 */
export interface PriceChange {
  readonly at: Date
  readonly id: string
  /** Null when there is no price any more. `because` says why. */
  readonly price: PriceRecord | null
  readonly because: UnpricedReason | 'route_gone' | null
}

/** What is different between two readings. `before` is null on the first day. */
export function changesBetween(
  before: readonly CatalogModel[],
  after: readonly CatalogModel[],
): PriceChange[] {
  const old = new Map(before.map((m) => [modelId(m), m]))
  const seen = new Set<string>()
  const changes: PriceChange[] = []

  for (const model of after) {
    const id = modelId(model)
    seen.add(id)
    const previous = old.get(id)?.price ?? null
    if (samePrice(previous, model.price)) continue
    changes.push({
      at: model.collectedAt,
      id,
      price: model.price,
      because: model.price ? null : (model.unpriced?.reason ?? 'not_verified'),
    })
  }

  // A route that never had a price has no line to close.
  const last = after.reduce((max, m) => Math.max(max, m.collectedAt.getTime()), 0)
  for (const [id, model] of old) {
    if (seen.has(id) || model.price === null) continue
    changes.push({ at: new Date(last), id, price: null, because: 'route_gone' })
  }
  return changes
}

// --- one JSON object per line, so adding a day is adding lines --------------------------

export function historyToLines(changes: readonly PriceChange[]): string {
  return changes.map((change) => `${JSON.stringify(toJson(change))}\n`).join('')
}

function toJson({ at, id, price, because }: PriceChange) {
  return { at: at.toISOString(), id, price: price && priceToJson(price), because }
}

export function historyFromLines(lines: string): PriceChange[] {
  return lines
    .split('\n')
    .map((line, i) => ({ line, where: `line ${i + 1}` }))
    .filter(({ line }) => line.trim() !== '')
    .map(({ line, where }) => changeFromJson(JSON.parse(line), where))
}

const ENDINGS: ReadonlySet<string> = new Set<NonNullable<PriceChange['because']>>([
  'not_published',
  'published_not_parsed',
  'billed_per_token',
  'billed_by_time',
  'not_verified',
  'route_gone',
])

function changeFromJson(value: unknown, where: string): PriceChange {
  const change = record(value, where)
  const price = change['price'] === null ? null : priceFromJson(change['price'], `${where}.price`)
  const because = change['because'] ?? null
  if (because !== null && !(typeof because === 'string' && ENDINGS.has(because))) {
    throw new CatalogFormatError(`${where}.because is not a value this code knows`)
  }
  return {
    at: date(change['at'], `${where}.at`),
    id: text(change['id'], `${where}.id`),
    price,
    because: because as PriceChange['because'],
  }
}

// --- the file the page reads -----------------------------------------------------------

/** Grouped by route, because a page asks for one model at a time. */
export type HistoryDocument = Readonly<
  Record<string, ReadonlyArray<Omit<ReturnType<typeof toJson>, 'id'>>>
>

export function toHistoryDocument(changes: readonly PriceChange[]): HistoryDocument {
  const byRoute: Record<string, Array<Omit<ReturnType<typeof toJson>, 'id'>>> = {}
  for (const change of changes) {
    const { id, ...rest } = toJson(change)
    ;(byRoute[id] ??= []).push(rest)
  }
  return byRoute
}

export function parseHistoryDocument(json: unknown): Map<string, PriceChange[]> {
  return new Map(
    Object.entries(record(json, 'history')).map(([id, lines]) => {
      if (!Array.isArray(lines)) throw new CatalogFormatError(`history of ${id} is not a list`)
      return [
        id,
        lines.map((line, i) =>
          changeFromJson({ ...record(line, `${id}[${i}]`), id }, `${id}[${i}]`),
        ),
      ]
    }),
  )
}
