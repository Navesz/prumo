import type {
  CollectedModel,
  CollectedPrice,
  Collector,
  CollectorResult,
  Unpriced,
} from './index.js'
import { getJson, getText, mapWithLimit, usdToNano } from './index.js'
import { readPriceSentence, type Route } from './price-sentence.js'

/**
 * fal.ai, in two reads.
 *
 * `GET fal.ai/api/models?categories=text-to-image` is the catalogue: every model, and for
 * 213 of the 557 image models a price written as a sentence. Nobody documents it, and it
 * can change shape without notice.
 *
 * The other 344 models have no price there, and this collector used to report that fal
 * does not publish one. It does: `fal.ai/models/<endpoint>/llms.txt` is documented, needs
 * no key, and carries a small table with the unit and the list price. fal's own pricing
 * page says "the exact, current price of any model" is in that file. So a model without a
 * sentence costs one more request, a few at a time.
 */

const CATEGORIES = ['text-to-image', 'image-to-image'] as const
const BASE = 'https://fal.ai/api/models'

/** How many price pages are open at once. All of them take about a minute at this rate. */
const PAGES_AT_ONCE = 5

interface FalModel {
  id?: unknown
  title?: unknown
  shortDescription?: unknown
  thumbnailUrl?: unknown
  licenseType?: unknown
  modelFamily?: unknown
  pricingInfoOverride?: unknown
  billingMessage?: unknown
  hidePricing?: unknown
  deprecated?: unknown
  removed?: unknown
  discovery?: { tags?: unknown } | null
}

interface Listed {
  readonly id: string
  readonly category: (typeof CATEGORIES)[number]
  readonly item: FalModel
}

export const falCollector: Collector = {
  provider: 'fal',

  async collect(fetchImpl = globalThis.fetch, now = new Date()): Promise<CollectorResult> {
    const errors: string[] = []
    const listed = await listModels(fetchImpl, errors)

    const models = await mapWithLimit(listed, PAGES_AT_ONCE, async (model) => {
      const priced = await priceOf(model, fetchImpl).catch((error: unknown) => {
        errors.push(`${model.id}: ${error instanceof Error ? error.message : 'failed'}`)
        return null
      })
      return priced && toCollected(model, priced, now)
    })

    return { provider: 'fal', models: models.filter((m) => m !== null), errors }
  },
}

async function listModels(fetchImpl: typeof globalThis.fetch, errors: string[]) {
  const listed: Listed[] = []
  const seen = new Set<string>()

  for (const category of CATEGORIES) {
    // Pages are 1-BASED. Asking for page 0 returns an empty `items` array with
    // a perfectly healthy `pages: 5` next to it — so a loop starting at zero
    // silently loses one page per category and reports success.
    let page = 1
    let pages = 1

    while (page <= pages && page <= 30) {
      let payload: unknown
      try {
        payload = await getJson(`${BASE}?categories=${category}&page=${page}`, fetchImpl)
      } catch (error) {
        errors.push(
          `${category} page ${page}: ${error instanceof Error ? error.message : 'failed'}`,
        )
        break
      }

      const body = payload as { items?: unknown; pages?: unknown }
      pages = typeof body.pages === 'number' ? body.pages : 1

      for (const item of Array.isArray(body.items) ? (body.items as FalModel[]) : []) {
        // The id becomes part of a URL below, so it has to look like an endpoint.
        const id = typeof item.id === 'string' && /^[\w.-]+(?:\/[\w.-]+)+$/.test(item.id)
        if (!id || seen.has(item.id as string)) continue
        seen.add(item.id as string)

        if (item.deprecated === true || item.removed === true) continue
        listed.push({ id: item.id as string, category, item })
      }

      page += 1
    }
  }

  return listed
}

/**
 * Routes billed "per request" or "per generation" where that is one picture.
 *
 * Each page was read on 2026-12-24: one picture goes in, and no parameter asks for more
 * than one back. (The SAM routes can return several masks of it for the same price.)
 * Any other route billed that way has no price here, because fal also calls a run that
 * returns four pictures one generation.
 */
const ONE_PICTURE_PER_RUN = new Set([
  'fal-ai/ideogram/object-removal',
  'fal-ai/sam-3/image',
  'fal-ai/sam-3-1/image',
  'fal-ai/sam-3-1/image-rle',
  'hitem3d/hi3d/image-to-relief',
])

interface Priced {
  readonly price: CollectedPrice | Unpriced
  readonly source: string
  readonly method: 'api' | 'doc'
}

async function priceOf(
  { id, category, item }: Listed,
  fetchImpl: typeof globalThis.fetch,
): Promise<Priced> {
  const page = `https://fal.ai/models/${id}`
  const route = {
    takesPicture: category === 'image-to-image',
    onePerRun: ONE_PICTURE_PER_RUN.has(id),
  }

  if (item.hidePricing === true) {
    return {
      price: { reason: 'not_published', detail: 'fal hides the price of this model' },
      source: page,
      method: 'api',
    }
  }

  const sentence = typeof item.pricingInfoOverride === 'string' ? item.pricingInfoOverride : ''
  if (sentence.trim() !== '') {
    return { price: readPriceSentence(sentence, route), source: page, method: 'api' }
  }

  const source = `${page}/llms.txt`
  const billing = typeof item.billingMessage === 'string' ? item.billingMessage : ''
  return {
    price: readPricePage(await getText(source, fetchImpl), billing, route),
    source,
    method: 'doc',
  }
}

const ROUNDED_UP = /^Images are billed by rounding up to the nearest megapixel\.?$/

/**
 * The pricing section of a model's `llms.txt`:
 *
 *   ## Pricing (USD, list prices)
 *
 *   | Billing unit | List price |
 *   | --- | --- |
 *   | megapixel | $0.003 |
 *
 * Only `image` and `megapixel` say what one picture costs. fal also bills in
 * "generations", "units" and "1", and a number beside a unit nobody explains is not a
 * price of anything.
 */
export function readPricePage(
  page: string,
  billingMessage: string,
  route: Route,
): CollectedPrice | Unpriced {
  const section = /^## Pricing[^\n]*\n([\s\S]*?)(?=^## )/m.exec(`${page}\n## `)?.[1]?.trim() ?? ''
  if (section === '') {
    return { reason: 'not_published', detail: 'the model page has no price on it' }
  }

  if (/^This model uses GPU-based pricing/i.test(section)) {
    return {
      reason: 'billed_by_time',
      detail: 'billed per second of GPU time, so the cost depends on how long a run takes',
    }
  }

  const rows = [...section.matchAll(/^\| ([^|]+?) \| \$([\d.]+) \|$/gm)]
  if (rows.length === 0) {
    return readPriceSentence(
      section.replace(/For more details, see \[[^\]]*\]\([^)]*\)\.?/, ''),
      route,
    )
  }

  const unit = rows[0]?.[1] ?? ''
  const nano = usdToNano(rows[0]?.[2] ?? '')
  const unread = (detail: string): Unpriced => ({ reason: 'published_not_parsed', detail })

  if (rows.length > 1) return unread('the price is a sum of several parts')
  if (nano === null) return unread('the amount is not one this index can store')
  if (billingMessage !== '' && !ROUNDED_UP.test(billingMessage)) {
    return unread('the price comes with a condition this index does not know how to read')
  }

  if (/^images?$/i.test(unit)) return { basis: 'per_image', unitNano: nano }

  if (/^megapixels?$/i.test(unit)) {
    return ROUNDED_UP.test(billingMessage)
      ? {
          basis: 'formula',
          unitNano: nano,
          formula: { kind: 'started_megapixels', perMegapixelNano: nano },
        }
      : { basis: 'per_megapixel', unitNano: nano }
  }

  if (/^(?:compute )?seconds?$/i.test(unit)) {
    return {
      reason: 'billed_by_time',
      detail: 'billed per second of computing, so the cost depends on how long a run takes',
    }
  }
  if (/tokens?$/i.test(unit)) {
    return {
      reason: 'billed_per_token',
      detail: 'billed per token, and the page does not say how many tokens one image takes',
    }
  }
  if (/^generations?$/i.test(unit)) {
    return unread('billed per generation, and one generation can return several images')
  }
  if (/^processed megapixels?$/i.test(unit)) {
    return unread(
      'billed per processed megapixel, and the page does not say if your picture counts',
    )
  }
  return unread(`billed in a unit the page does not explain ("${unit}")`)
}

/** What fal tags an endpoint with when a new picture comes out of it. */
const MAKES_A_PICTURE = new Set([
  'task:generate-image',
  'task:edit-image',
  'task:inpaint-image',
  'task:outpaint-image',
  'task:style-transfer',
  'task:virtual-try-on',
  'task:change-image-view',
  'task:replace-image-background',
  'task:add-image-object',
  'task:consistent-character',
  'task:reference-image-generation',
])

/**
 * fal files film grain, blur and depth maps under "image-to-image", next to the models
 * that edit a picture. They cost US$ 0.001, so without this they are the ten cheapest
 * ways to "make an image".
 */
function taskOf({ category, item }: Listed): string {
  if (category === 'text-to-image') return category
  const tags = Array.isArray(item.discovery?.tags) ? (item.discovery.tags as unknown[]) : []
  const tasks = tags.filter((t): t is string => typeof t === 'string' && t.startsWith('task:'))
  return tasks.length === 0 || tasks.some((t) => MAKES_A_PICTURE.has(t)) ? category : 'image-tool'
}

function toCollected(model: Listed, priced: Priced, now: Date): CollectedModel {
  const { id, item } = model
  const text = (value: unknown): string | undefined =>
    typeof value === 'string' ? value : undefined

  return {
    provider: 'fal',
    endpointId: id,
    name: text(item.title) ?? id,
    family: text(item.modelFamily),
    tasks: [taskOf(model)],
    // fal proxies Google's models, which watermark. The catalogue does
    // not say which, so the honest value is "unknown" rather than "none".
    watermark: 'unknown',
    license: text(item.licenseType),
    thumbnailUrl: text(item.thumbnailUrl),
    description: text(item.shortDescription),
    price: priced.price,
    source: priced.source,
    collectedAt: now,
    method: priced.method,
  }
}
