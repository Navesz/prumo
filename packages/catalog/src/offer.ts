import { identifyModel, type ModelIdentity } from './model-identity.js'
import {
  costPerImage,
  isFresh,
  type Comparable,
  type NoCostReason,
  type PriceRecord,
  type Target,
} from './pricing.js'

/** Why a model that was read has no price. A size can only be refused by a price. */
export type UnpricedReason = Exclude<NoCostReason, 'size_not_offered'>

/** `doc` is a page written for people, `api` a machine-readable answer. */
export type CollectionMethod = 'doc' | 'api' | 'measured' | 'estimated'

/** One route at one provider, as it was read. No cost in it: that depends on the size. */
export interface CatalogModel {
  readonly provider: string
  /** What the provider calls the route. Unique inside the provider, and only there. */
  readonly endpoint: string
  readonly name: string
  readonly tasks: readonly string[]
  readonly watermark: 'synthid' | 'none' | 'unknown'
  readonly license: string | null
  readonly price: PriceRecord | null
  /** Set exactly when there is no price. */
  readonly unpriced: { readonly reason: UnpricedReason; readonly detail: string } | null
  readonly note: string | null
  /** The page that was read, and when. */
  readonly source: string | null
  readonly collectedAt: Date
  readonly method: CollectionMethod | null
  /** The first reading that found this same price. Null when nobody kept track. */
  readonly priceSince: Date | null
  /** The day the provider says it stops serving the route. */
  readonly retiresAt: Date | null
}

/** A route, with what one image costs there at the size that was asked for. */
export interface Offer extends CatalogModel {
  readonly identity: ModelIdentity
  readonly cost: Comparable
  /** False once the price is older than thirty days. It then ranks below every fresh one. */
  readonly fresh: boolean
}

/** What one image costs, or why it does not, for a model that is known by name. */
export function costOf(
  price: PriceRecord,
  { usualSteps, maxSide }: ModelIdentity,
  target: Target,
): Comparable {
  if (maxSide !== undefined && Math.max(target.width, target.height) > maxSide) {
    return {
      comparable: false,
      code: 'size_not_offered',
      reason: `the maker of this model takes up to ${maxSide} pixels on each side`,
    }
  }
  return costPerImage(price, target, usualSteps)
}

export const modelId = (model: Pick<CatalogModel, 'provider' | 'endpoint'>): string =>
  `${model.provider}:${model.endpoint}`

/**
 * From what was read to what it costs.
 *
 * The one place where it happens. The API answers with it, `catalog.json` is written with
 * it, and the page runs it again in the browser each time the size changes.
 */
export function evaluate(model: CatalogModel, target: Target, now: Date): Offer {
  // The endpoint matters as much as the name: fal gives a model and its LoRA route the
  // same title.
  const identity = identifyModel(model.name, model.endpoint)
  const { price, unpriced } = model

  return {
    ...model,
    identity,
    cost: price
      ? costOf(price, identity, target)
      : {
          comparable: false,
          code: unpriced?.reason ?? 'not_verified',
          reason: unpriced?.detail ?? 'no collection has recorded a price for this model',
        },
    fresh: price !== null && isFresh(model.collectedAt, now),
  }
}

/** There is a cost, and it is recent enough to be compared. */
export function isRanked(
  offer: Offer,
): offer is Offer & { readonly cost: Extract<Comparable, { comparable: true }> } {
  return offer.cost.comparable && offer.fresh
}

/**
 * Fresh prices, cheapest first. Then the stale ones, then everything without a cost.
 *
 * Unknown must not sort as zero, which would put it at the top of a price list. And a
 * price from sixty days ago must not lead the list either, however low it was.
 */
export function cheapestFirst(a: Offer, b: Offer): number {
  const group = (o: Offer): number => (!o.cost.comparable ? 2 : o.fresh ? 0 : 1)
  if (group(a) !== group(b)) return group(a) - group(b)
  if (!a.cost.comparable || !b.cost.comparable || a.cost.nano === b.cost.nano) {
    return a.name.localeCompare(b.name)
  }
  return a.cost.nano < b.cost.nano ? -1 : 1
}
