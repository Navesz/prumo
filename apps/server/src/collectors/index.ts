import type { CollectionMethod, PriceBasis, PriceFormula, UnpricedReason } from '@prumo/catalog'

/**
 * Where a price comes from.
 *
 * A collector fetches, parses and returns plain data. It never touches the
 * database and it never decides anything: a row it produces carries the source
 * URL and the moment it was read, and something else decides whether that is
 * fresh enough to route on.
 *
 * Three of the thirteen providers publish a machine-readable price. The rest are
 * a page a person has to read, and those rows arrive by hand through a pull
 * request with the source in it. That asymmetry is the honest state of this
 * problem, not a gap to paper over.
 */

export interface CollectedPrice {
  readonly basis: PriceBasis
  readonly unitNano: bigint
  readonly tokensPerImage?: number
  readonly formula?: PriceFormula
  /** The mode this price is for, when the provider charges by quality or speed. */
  readonly mode?: string
  /** What one input picture of one megapixel adds, on a route that needs one. */
  readonly inputImageNano?: bigint
  readonly note?: string
}

/**
 * A model that was read and has no price to compare, and why.
 *
 * "This provider does not publish a price" is a claim about somebody else's company. It
 * was on screen for 485 fal models that all had one, in words this code did not read. So
 * a missing price always says which kind of missing it is.
 */
export interface Unpriced {
  readonly reason: UnpricedReason
  /** One sentence for a person, without a trailing period. */
  readonly detail: string
}

export function isUnpriced(value: CollectedPrice | Unpriced): value is Unpriced {
  return 'reason' in value
}

export interface CollectedModel {
  readonly provider: string
  readonly endpointId: string
  readonly name: string
  readonly family?: string | undefined
  readonly tasks: readonly string[]
  readonly watermark: 'synthid' | 'none' | 'unknown'
  readonly license?: string | undefined
  readonly thumbnailUrl?: string | undefined
  readonly description?: string | undefined
  readonly price: CollectedPrice | Unpriced
  readonly source: string
  readonly collectedAt: Date
  readonly method: CollectionMethod
  /** The day the provider says it stops serving the route. */
  readonly retiresAt?: Date | undefined
}

/** Models without a price to compare, by reason, most common first. */
export function countReasons(
  models: readonly CollectedModel[],
): Array<readonly [Unpriced['reason'], number]> {
  const reasons = new Map<Unpriced['reason'], number>()
  for (const { price } of models) {
    if (isUnpriced(price)) reasons.set(price.reason, (reasons.get(price.reason) ?? 0) + 1)
  }
  return [...reasons].sort(([, a], [, b]) => b - a)
}

export interface CollectorResult {
  readonly provider: string
  readonly models: readonly CollectedModel[]
  /**
   * What could not be read, one line each. A model whose price page did not answer is
   * here and NOT in `models`: "I could not look" must never be stored as "it has none".
   */
  readonly errors: readonly string[]
}

export interface Collector {
  readonly provider: string
  collect(fetchImpl?: typeof globalThis.fetch, now?: Date): Promise<CollectorResult>
}

const USD_NANO = 1_000_000_000n

/** "$0.15" -> 150000000n. String in, integer out: no float ever touches a price. */
export function usdToNano(usd: string): bigint | null {
  const match = /^(\d+)(?:[.,](\d{1,9}))?$/.exec(usd.trim())
  if (!match) return null
  return BigInt(match[1] ?? '0') * USD_NANO + BigInt((match[2] ?? '').padEnd(9, '0'))
}

/**
 * GET, with one retry.
 *
 * The fal collector asks for a few hundred small pages. One dropped connection among
 * them is normal, and losing a model to it is not worth it.
 */
async function get(url: string, fetchImpl: typeof globalThis.fetch): Promise<Response> {
  const attempt = async (): Promise<Response> => {
    const response = await fetchImpl(url, {
      // Never blank: Together's CDN answers 403 without one, and a collector that
      // trips over that reports "no prices" instead of "I was refused".
      headers: { 'User-Agent': 'prumo-catalog/0.1 (+https://github.com/Navesz/prumo)' },
      // Covers the body too: a stalled download is as stuck as a stalled connection.
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response
  }

  return attempt().catch(attempt)
}

export async function getJson(url: string, fetchImpl: typeof globalThis.fetch): Promise<unknown> {
  return (await get(url, fetchImpl)).json()
}

export async function getText(url: string, fetchImpl: typeof globalThis.fetch): Promise<string> {
  return (await get(url, fetchImpl)).text()
}

/** Runs `work` over every item, at most `limit` at a time, keeping the order. */
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = Array.from<R>({ length: items.length })
  const queue = items.entries()

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      for (const [index, item] of queue) results[index] = await work(item)
    }),
  )
  return results
}
