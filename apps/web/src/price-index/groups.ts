import {
  cheapestFirst,
  isRanked,
  modelId,
  providerName,
  type NoCostReason,
  type Offer,
} from '@prumo/catalog'
import type { Job, PageState } from './conditions.js'

/**
 * From a list of routes to rows of one model each. No React in here.
 *
 * This is the code that decides whether the page may say "2.8× for the same model", so it
 * is plain functions that a test can call.
 */

export type RankedOffer = Extract<Offer, { cost: { comparable: true } }> & Offer
type Ranked = Offer & { readonly cost: Extract<Offer['cost'], { comparable: true }> }

/** `out_of_date` is about the clock and not about the provider: there is a price, and it is old. */
export type MissingReason = NoCostReason | 'out_of_date'

export interface Group {
  /** `flux.1-dev`, or `fal/fal-ai/bria/expand` for a route no name was recognised in. */
  readonly slug: string
  readonly title: string
  readonly maker: string | null
  /** Every route, ranked ones first and cheapest first. */
  readonly offers: readonly Offer[]
  /**
   * The best price of each provider for the same thing, lowest first. Empty unless two of
   * them have one.
   */
  readonly compared: readonly Ranked[]
  /** The price the row is ranked by. */
  readonly best: Ranked | null
  /** How many times the lowest price the highest one is. 1 when there is no comparison. */
  readonly factor: number
  /** Why there is no price. Null when there is one. */
  readonly missing: MissingReason | null
}

/**
 * fal files film grain, blur and depth maps next to the models that edit a picture. At a
 * dollar for a thousand they would be the ten cheapest ways to "make an image".
 */
export function jobOf(offer: Pick<Offer, 'tasks'>): Job {
  if (offer.tasks.includes('text-to-image')) return 'generate'
  return offer.tasks.includes('image-tool') ? 'tool' : 'edit'
}

export function missingReason(offer: Offer): MissingReason | null {
  if (!offer.cost.comparable) return offer.cost.code
  return offer.fresh ? null : 'out_of_date'
}

/**
 * The address of a model's page, and the folder it is written to. An endpoint is text
 * from a provider, so a segment made only of dots, which would climb out of the folder,
 * makes the route have no page.
 */
export function slugOf(offer: Offer): string {
  return offer.identity.matchedBy === 'known-family'
    ? offer.identity.key
    : `${offer.provider}/${offer.endpoint}`
}

export const isSafeSlug = (slug: string): boolean =>
  slug.split('/').every((part) => /^[\w.-]+$/.test(part) && !/^\.+$/.test(part))

/**
 * One price per provider: two routes at fal are not two places to buy, they are one shop
 * with two shelves. And only the same mode: TURBO at one against the full model at the
 * other is a difference between two pictures.
 */
function compare(offers: readonly Ranked[]): Ranked[] {
  const byMode = new Map<string, Ranked[]>()
  for (const offer of offers) {
    const mode = offer.cost.assumes.mode ?? ''
    const same = byMode.get(mode) ?? []
    if (!same.some((o) => o.provider === offer.provider)) byMode.set(mode, [...same, offer])
  }
  // The full model first. A named mode is a cheaper version of it.
  const contested = [...byMode].filter(([, same]) => same.length > 1)
  return (contested.find(([mode]) => mode === '') ?? contested[0])?.[1] ?? []
}

export function groupOffers(offers: readonly Offer[]): Group[] {
  const bySlug = new Map<string, Offer[]>()
  for (const offer of offers) {
    // Without a recognised name the route stays alone. Grouping two of them would say
    // they are the same model, and nobody checked that.
    const slug = slugOf(offer)
    const group = bySlug.get(slug)
    if (group) group.push(offer)
    else bySlug.set(slug, [offer])
  }

  return [...bySlug].map(([slug, unsorted]) => {
    const sorted = [...unsorted].sort(cheapestFirst)
    const first = sorted[0]!
    const ranked = sorted.filter(isRanked)
    const compared = compare(ranked)
    const best = compared[0] ?? ranked[0] ?? null
    const dearest = compared.at(-1)

    return {
      slug,
      title: first.identity.matchedBy === 'known-family' ? first.identity.label : shortName(first),
      maker: first.identity.maker,
      offers: sorted,
      compared,
      best,
      // The lowest can be zero, for a model a provider gives away.
      factor:
        best && dearest && best.cost.nano > 0n
          ? Number(dearest.cost.nano) / Number(best.cost.nano)
          : 1,
      missing: best ? null : missingReason(first),
    }
  })
}

/** DeepInfra's name for a route is `owner/name`. The owner is already in the line below. */
const shortName = ({ name, endpoint }: Offer): string =>
  name === endpoint ? name.replace(/^[\w.-]+\//, '') : name.replace(/\s*\|\s*fal$/, '')

export const isGap = (group: Group): boolean => group.factor > 1

/** "flux 2" has to find `FLUX-2-pro`, so neither side keeps its punctuation. */
const letters = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '')

export function filterGroups(
  groups: readonly Group[],
  { query, provider, unpriced }: Pick<PageState, 'query' | 'provider' | 'unpriced'>,
): Group[] {
  const wanted = letters(query)

  return groups.filter((group) => {
    if (group.best === null && !unpriced) return false
    if (provider !== '' && !group.offers.some((o) => o.provider === provider)) return false
    if (wanted === '') return true
    const names = group.offers.map((o) => `${o.name} ${modelId(o)} ${providerName(o.provider)}`)
    return letters(`${group.title} ${group.maker ?? ''} ${names.join(' ')}`).includes(wanted)
  })
}

/**
 * Sorted, with the rows that have no price last in both directions. A missing price is
 * neither the lowest nor the highest one.
 */
export function sortGroups(
  groups: readonly Group[],
  { sort, reversed }: Pick<PageState, 'sort' | 'reversed'>,
): Group[] {
  const sign = reversed ? -1 : 1
  const byName = (a: Group, b: Group) => a.title.localeCompare(b.title, 'en')
  const price = (group: Group) => Number(group.best?.cost.nano ?? 0)

  return [...groups].sort((a, b) => {
    if (sort === 'name') return sign * byName(a, b)
    if ((a.best === null) !== (b.best === null)) return a.best === null ? 1 : -1

    if (sort === 'gap') {
      const contested = (group: Group) => (group.compared.length > 0 ? 0 : 1)
      // Rows with one price have no gap to sort by, so they follow, cheapest first.
      if (contested(a) !== contested(b)) return contested(a) - contested(b)
      if (contested(a) === 0 && a.factor !== b.factor) return sign * (b.factor - a.factor)
      return price(a) - price(b) || byName(a, b)
    }
    return sign * (price(a) - price(b)) || byName(a, b)
  })
}

export function countMissing(groups: readonly Group[]): Array<readonly [MissingReason, number]> {
  const counts = new Map<MissingReason, number>()
  for (const { missing } of groups) {
    if (missing !== null) counts.set(missing, (counts.get(missing) ?? 0) + 1)
  }
  return [...counts].sort(([, a], [, b]) => b - a)
}
