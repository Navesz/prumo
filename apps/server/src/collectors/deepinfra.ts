import { PIXELS_PER_MEGAPIXEL, type SizeTier } from '@prumo/catalog'
import type {
  CollectedModel,
  CollectedPrice,
  Collector,
  CollectorResult,
  Unpriced,
} from './index.js'
import { getJson, getText, usdToNano } from './index.js'

/**
 * DeepInfra publishes its whole catalogue with a `pricing` object, unauthenticated.
 *
 * The object is what their own model page is drawn from, so the page is where its
 * meaning was checked (on 2026-12-24, for each model named here):
 *
 * - `cents_per_image_unit` alone is a price per image: "$0.04 / image".
 * - `default_width` and `default_height` turn it into a price per megapixel, and
 *   `default_iterations` adds the steps. FLUX-1-dev reads "$0.009 x (width / 1024) x
 *   (height / 1024) x (iters / 25)", and FLUX-1-schnell, whose `default_iterations` is 1,
 *   reads "$0.0005 x (width / 1024) x (height / 1024) x iters".
 * - `full` is a price list in words, and it wins over the unit. Seedream-5.0-Pro carries
 *   a unit of 9.9 cents and costs $0.0495 at the reference size.
 * - `usage_from_cost` means the maker's price is passed through and the unit is not it.
 *   FLUX-2-pro carries 1.5 cents and its page opens with "$0.015 / image *". The asterisk
 *   says "Price depends on the size. Details below", and below it the first megapixel is
 *   $0.03 and each one after it $0.015.
 *
 * This collector used to read only the first line of that list. It showed FLUX.1
 * [schnell] four times too cheap and FLUX.2 [pro] at half price, and announced the second
 * one as a gap between providers.
 */
const LIST = 'https://api.deepinfra.com/models/list'

interface DiPricing {
  readonly short?: unknown
  readonly full?: unknown
  readonly type?: unknown
  readonly cents_per_image_unit?: unknown
  readonly cents_per_input_token?: unknown
  readonly default_width?: unknown
  readonly default_height?: unknown
  readonly default_iterations?: unknown
  readonly default_price_cents?: unknown
  readonly usage_from_cost?: unknown
  readonly discount?: unknown
  readonly discount_ends_at?: unknown
}

interface DiModel {
  model_name?: unknown
  type?: unknown
  description?: unknown
  cover_img_url?: unknown
  deprecated?: unknown
  pricing?: DiPricing | null
}

const IMAGE_TYPES = new Set(['text-to-image', 'inpainting', 'image-to-image'])

/**
 * DeepInfra files all of these under "text-to-image", and none of them runs from a text
 * alone. What each one does is on its page.
 */
const NOT_TEXT_TO_IMAGE: ReadonlyMap<string, 'image-to-image' | 'image-tool'> = new Map([
  ['Bria/blur_background', 'image-tool'],
  ['Bria/enhance', 'image-tool'],
  ['Bria/erase', 'image-tool'],
  ['Bria/erase_foreground', 'image-tool'],
  ['Bria/remove_background', 'image-tool'],
  ['Bria/remove_background_guided', 'image-tool'],
  ['ClarityAI/creative', 'image-tool'],
  ['ClarityAI/crystal', 'image-tool'],
  ['ClarityAI/flux', 'image-tool'],
  ['Bria/expand', 'image-to-image'],
  ['Bria/fibo_edit', 'image-to-image'],
  ['Bria/fibo_edit-1.5', 'image-to-image'],
  ['Bria/gen_fill', 'image-to-image'],
  ['Bria/replace_background', 'image-to-image'],
  ['PrunaAI/p-image-Edit', 'image-to-image'],
  ['Wan-AI/Wan2.7-Image-Edit', 'image-to-image'],
])

export const deepInfraCollector: Collector = {
  provider: 'deepinfra',

  async collect(fetchImpl = globalThis.fetch, now = new Date()): Promise<CollectorResult> {
    const failed = (error: string): CollectorResult => ({
      provider: 'deepinfra',
      models: [],
      errors: [error],
    })

    let payload: unknown
    try {
      payload = await getJson(LIST, fetchImpl)
    } catch (error) {
      return failed(error instanceof Error ? error.message : 'failed')
    }
    if (!Array.isArray(payload)) return failed('not an array')

    const models: CollectedModel[] = []
    const errors: string[] = []

    for (const raw of payload as DiModel[]) {
      const name = typeof raw.model_name === 'string' ? raw.model_name : ''
      const type = typeof raw.type === 'string' ? raw.type : ''
      if (!/^[\w.-]+\/[\w.-]+$/.test(name) || !IMAGE_TYPES.has(type)) continue
      if (isWithdrawn(raw, now)) continue

      const source = `https://deepinfra.com/${name}`
      const description = typeof raw.description === 'string' ? raw.description : ''
      const passedThrough = raw.pricing?.usage_from_cost === true

      let price: CollectedPrice | Unpriced
      try {
        price = passedThrough
          ? readMegapixelSchedule(await getText(source, fetchImpl))
          : parsePricing(raw.pricing ?? {}, { description, now })
      } catch (error) {
        errors.push(`${name}: ${error instanceof Error ? error.message : 'failed'}`)
        continue
      }

      models.push({
        provider: 'deepinfra',
        endpointId: name,
        name,
        family: name.split('/')[0],
        tasks: [NOT_TEXT_TO_IMAGE.get(name) ?? type],
        watermark: 'unknown',
        thumbnailUrl: typeof raw.cover_img_url === 'string' ? raw.cover_img_url : undefined,
        description: description === '' ? undefined : description.slice(0, 400),
        price,
        source,
        collectedAt: now,
        method: passedThrough ? 'doc' : 'api',
        // Past ones were skipped above, so what is left is a date still to come.
        retiresAt: typeof raw.deprecated === 'number' ? new Date(raw.deprecated * 1000) : undefined,
      })
    }

    return { provider: 'deepinfra', models, errors }
  },
}

/**
 * The list keeps models after they are gone.
 *
 * `deprecated` is the day a model stops. On 2026-12-24 seventeen image models were past
 * it, and all seventeen pages answered 404 while the other 39 answered 200. SDXL Turbo was
 * one of the seventeen, and it was the cheapest row of the index.
 */
function isWithdrawn(raw: DiModel, now: Date): boolean {
  return typeof raw.deprecated === 'number' && raw.deprecated * 1000 <= now.getTime()
}

const notVerified = (detail: string): Unpriced => ({ reason: 'not_verified', detail })
const NOT_UNDERSTOOD: Unpriced = {
  reason: 'published_not_parsed',
  detail: 'the price is written in words this index does not know how to read yet',
}

const amount = (value: unknown): number => (typeof value === 'number' ? value : 0)

/** 3 cents is US$ 0.03, and 0.05 cents is US$ 0.0005. Integers from here on. */
const centsToNano = (cents: number): bigint => BigInt(Math.round(cents * 1e7))

/** Exported so a test pins each shape. */
export function parsePricing(
  pricing: DiPricing,
  { description, now }: { description: string; now: Date },
): CollectedPrice | Unpriced {
  if (/\bfree on DeepInfra\b/i.test(description)) {
    return notVerified('the page says it is free for a limited time, and also shows a price')
  }

  const discount = amount(pricing.discount)
  const ends = amount(pricing.discount_ends_at)
  if (discount > 0 && (ends === 0 || ends * 1000 > now.getTime())) {
    return notVerified(
      `a ${Math.round(discount * 100)}% promotion is running, and the page does not say if the price already includes it`,
    )
  }

  if (pricing.type === 'time') {
    // GPU seconds, not images. A per-second figure in a per-image column would be a
    // number that means something else entirely.
    return {
      reason: 'billed_by_time',
      detail: 'billed per second of GPU time, so the cost depends on how long a run takes',
    }
  }

  const full = typeof pricing.full === 'string' ? pricing.full : ''

  if (pricing.type === 'input_tokens') {
    return readTokensPerSize(full, amount(pricing.cents_per_input_token))
  }
  if (pricing.type !== 'image_units') return NOT_UNDERSTOOD
  if (full !== '') return readSizeList(full)
  // A headline range with no list behind it has no price in it.
  if (typeof pricing.short === 'string' && pricing.short !== '') return NOT_UNDERSTOOD

  if (typeof pricing.default_price_cents === 'number') {
    return { basis: 'per_image', unitNano: centsToNano(pricing.default_price_cents) }
  }

  const unitNano = centsToNano(amount(pricing.cents_per_image_unit))
  if (unitNano === 0n) return NOT_UNDERSTOOD

  const pixels = amount(pricing.default_width) * amount(pricing.default_height)
  const steps = amount(pricing.default_iterations)

  if (pixels === 0 && steps === 0) return { basis: 'per_image', unitNano }
  // The unit is the price AT that size. Every one seen is 1024 x 1024; another one would
  // need the formula to carry it, and guessing is how the last mistake was made.
  if (pixels !== PIXELS_PER_MEGAPIXEL) {
    return notVerified('the price is quoted at a size this index has not seen before')
  }
  if (steps === 0) return { basis: 'per_megapixel', unitNano }

  return {
    basis: 'formula',
    unitNano,
    formula: {
      kind: 'linear_in_megapixels_and_steps',
      baseNano: unitNano,
      referenceSteps: steps,
    },
  }
}

const USD = String.raw`\$(\d+(?:\.\d+)?)`

function side(label: string): number {
  return Math.round((Number(label) * 1024) ** 2)
}

/**
 * "$0.023/image up to 1.5K, $0.04025/image up to 2K (the default), $0.09085/image above,
 * up to 2880x2880; plus $0.0092 per input image"
 */
function readSizeList(full: string): CollectedPrice | Unpriced {
  const whole = new RegExp(
    `^((?:${USD}/image up to [\\d.]+K(?: \\([^)]*\\))?, )+)${USD}/image above(?:, up to (\\d+)x(\\d+))?(?:; plus ${USD} per input image( after the first)?)?$`,
  ).exec(full)
  if (!whole) return NOT_UNDERSTOOD

  const [, listed = '', , above = '', width, height, input, afterFirst] = whole
  const tiers: SizeTier[] = [
    ...listed.matchAll(new RegExp(`${USD}/image up to ([\\d.]+)K`, 'g')),
  ].map((m) => ({ upToPixels: side(m[2] ?? ''), nano: usdToNano(m[1] ?? '') ?? 0n }))
  tiers.push({
    upToPixels: width === undefined ? null : Number(width) * Number(height),
    nano: usdToNano(above) ?? 0n,
  })

  return {
    basis: 'formula',
    unitNano: tiers[0]?.nano ?? 0n,
    formula: { kind: 'by_size', tiers },
    ...(input === undefined
      ? {}
      : { note: `each input picture${afterFirst ?? ''} adds $${input}` }),
  }
}

/**
 * "...with output image costs scaling by resolution: 747 tokens ($0.045) for 512 (roughly
 * 0.25MP), 1120 tokens ($0.067) for 1K (roughly 1MP), ..."
 *
 * The token counts are exact and the dollars are rounded for reading, so the cost comes
 * from the tokens and the dollars check it.
 */
function readTokensPerSize(full: string, centsPerToken: number): CollectedPrice | Unpriced {
  const nanoPerToken = centsToNano(centsPerToken)
  const single =
    /^(\d+) tokens \(\$([\d.]+)\) per output image at the single supported (\d+)K/.exec(full)
  const list = /with output image costs scaling by resolution: (.+)$/.exec(full)?.[1] ?? ''

  const entries = single
    ? [{ tokens: single[1], usd: single[2], sizes: `${single[3]}K` }]
    : [
        ...list.matchAll(/(\d+) tokens \(\$([\d.]+)\) for ((?:[\d.]+K?)(?: and [\d.]+K)?)(?= |$)/g),
      ].map((m) => ({ tokens: m[1], usd: m[2], sizes: m[3] ?? '' }))

  // Every price in the text has to be one of the entries.
  if (entries.length === 0 || entries.length !== (full.match(/\$/g) ?? []).length) {
    return {
      reason: 'billed_per_token',
      detail: 'billed per token, and the page does not say how many tokens one image takes',
    }
  }

  const tiers: SizeTier[] = []
  for (const { tokens, usd = '', sizes } of entries) {
    const nano = BigInt(tokens ?? '0') * nanoPerToken
    const decimals = (usd.split('.')[1] ?? '').length
    if ((Number(nano) / 1e9).toFixed(decimals) !== usd) {
      return notVerified('the tokens and the dollars on the page do not give the same price')
    }
    const last = sizes.split(' and ').at(-1) ?? ''
    tiers.push({
      upToPixels: last.endsWith('K') ? side(last.slice(0, -1)) : Number(last) ** 2,
      nano,
    })
  }

  return {
    basis: 'formula',
    unitNano: tiers[0]?.nano ?? 0n,
    formula: { kind: 'by_size', tiers },
    note: 'the output image only; what goes in is billed per token on top',
  }
}

/**
 * The FLUX.2 pages, where the price is only written in the text:
 *
 *   "The first megapixel is charged $0.03 and then each subsequent MP will be charged
 *    $0.015"
 */
export function readMegapixelSchedule(html: string): CollectedPrice | Unpriced {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  const match = new RegExp(
    `The first megapixel is charged ${USD} and then each subsequent MP will be charged ${USD}`,
  ).exec(text)
  const first = usdToNano(match?.[1] ?? '')
  const extra = usdToNano(match?.[2] ?? '')

  if (first === null || extra === null) {
    return notVerified('the price depends on the size, and the page no longer says how')
  }
  return {
    basis: 'formula',
    unitNano: first,
    formula: {
      kind: 'first_megapixel_then_rest',
      firstNano: first,
      perExtraMegapixelNano: extra,
    },
    note: 'from the pricing section of the page, not from its headline; how a partial megapixel is billed is not said',
  }
}
