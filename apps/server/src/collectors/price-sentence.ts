import { costPerImage, PIXELS_PER_MEGAPIXEL, type SizeTier } from '../domain/pricing.js'
import { usdToNano, type CollectedPrice, type Unpriced } from './index.js'

/**
 * Reading a price written for people.
 *
 * fal describes the price of 213 image models in a sentence:
 *
 *   "Pricing per output image is $0.06 at 0.5K (512px), $0.08 at 1K, $0.12 at 2K and
 *    $0.16 at 4K. Web or image search adds $0.015 per image, and high thinking adds
 *    $0.002 per image."
 *
 * The first version of this parser looked for "$N per image" anywhere in the text. In
 * the sentence above that finds $0.015, the price of a web search, and the index showed
 * Nano Banana 2 five times cheaper than it is. Nothing failed.
 *
 * So the rule here is the opposite: **the whole text has to be explained.** It is cut
 * into sentences and each one must be the price, or something known not to change it.
 * One sentence that is neither, and there is no price, with the reason written down. New
 * wording costs a row; it cannot produce a wrong one.
 *
 * And when the provider works an example ("a 1920x1080 image will cost $0.045"), the
 * price that was read is used to work it again. If the two disagree, one of them was
 * misread, and the row says "not verified".
 *
 * Pure: a string goes in, a price or a reason comes out.
 */

/** Nine decimals is what nano-USD holds. A longer number does not match, and is refused. */
const USD = String.raw`\$(\d+(?:\.\d{1,9})?)(?![\d])`
/** "per image", "per output image", "per generated image", "per successfully expanded image". */
const PER_IMAGE = String.raw`per (?:generated |output |successfully expanded )?image`
const SIZE = String.raw`(\d+ x \d+|\d+(?:\.\d+)?K)`

type Reading = CollectedPrice | null

/** What the text does not say and changes how it reads. */
export interface Route {
  /** It cannot run without a picture, so a price "of input and output" counts one. */
  readonly takesPicture: boolean
  /** One run takes one picture and returns one, so "per request" is per picture. */
  readonly onePerRun?: boolean
}

/** Takes the formatting out and leaves one way to write each thing. */
export function plainText(text: string): string {
  return text
    .replace(/[*`]+/g, (mark, at: number) =>
      // `512*512` is a size, `**$0.05**` is bold.
      mark === '*' && /\d/.test(text[at - 1] ?? '') && /\d/.test(text[at + 1] ?? '') ? ' x ' : '',
    )
    .replace(/×/g, 'x')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/(\d)\s*x\s*(\d)/g, '$1 x $2')
    .replace(/\s+/g, ' ')
    .trim()
}

function sentences(text: string): string[] {
  return (
    text
      // One schedule written as two sentences.
      .replace(/(\$\d+(?:\.\d+)?)\. Each additional megapixel will cost/g, '$1, then')
      // A rate, and what it comes to at one size.
      .replace(
        /image output tokens\. A (\d+ x \d+) output uses/,
        'image output tokens; a $1 output uses',
      )
      // Another one, with the fee for a second and third picture written into both halves.
      .replace(/ ?\+ \$\(0\.\d+ x number of additional input images\)/g, '')
      .replace(
        /pixels\. For output images with area in between (.+?) pixels, the price is (\$[\d.]+) per image/,
        'pixels, and $2 per image with area in between $1 pixels',
      )
      .split(/(?<=\.\)?) (?=[A-Z$])/)
      .map((s) => s.replace(/\.$/, '').trim())
      .filter((s) => s !== '')
  )
}

const nano = (usd: string | undefined): bigint => {
  const value = usd === undefined ? null : usdToNano(usd)
  if (value === null) throw new Error(`not an amount in dollars: ${usd}`)
  return value
}

const perImage = (usd: string | undefined, more: Partial<CollectedPrice> = {}): CollectedPrice => ({
  basis: 'per_image',
  unitNano: nano(usd),
  ...more,
})

/** "1K" is a square 1024 on the side, "0.5K" is 512, and "768 x 768" is itself. */
function pixelsOf(size: string): number {
  const square = /^(\d+(?:\.\d+)?)K$/.exec(size)
  if (square?.[1]) return Math.round((Number(square[1]) * 1024) ** 2)
  const [width, height] = size.split(' x ').map(Number)
  return (width ?? 0) * (height ?? 0)
}

function bySize(tiers: readonly SizeTier[], more: Partial<CollectedPrice> = {}): Reading {
  const first = tiers[0]
  if (!first) return null

  // A price list that is not in order was misread, or does not mean what it seems to.
  for (const [i, tier] of tiers.entries()) {
    const before = tiers[i - 1]
    if (!before) continue
    if (before.upToPixels === null || tier.nano < before.nano) return null
    if (tier.upToPixels !== null && tier.upToPixels <= before.upToPixels) return null
  }

  return { basis: 'formula', unitNano: first.nano, formula: { kind: 'by_size', tiers }, ...more }
}

/**
 * "$0.06 at 0.5K (512px), $0.08 at 1K, $0.12 at 2K and $0.16 at 4K".
 *
 * Also "for" instead of "at", two sizes sharing a price, "above 1K", and "price will be
 * double for 4K" at the end. Every character has to be used.
 */
function readTiers(list: string): SizeTier[] | null {
  const item = new RegExp(
    `^${USD} (?:at|for|above) ${SIZE}(?:(?: (?:and|or) |/)${SIZE})?(?: \\(\\d+px\\))?`,
  )
  const doubled = new RegExp(`^price will be double for ${SIZE}$`)
  const tiers: SizeTier[] = []
  let rest = list

  while (rest !== '') {
    const match = item.exec(rest)
    if (match?.[2]) {
      const open = match[0].includes(' above ')
      tiers.push({
        upToPixels: open ? null : pixelsOf(match[3] ?? match[2]),
        nano: nano(match[1]),
      })
      rest = rest.slice(match[0].length)
    } else {
      const last = tiers.at(-1)
      const twice = doubled.exec(rest)
      if (!twice?.[1] || !last) return null
      tiers.push({ upToPixels: pixelsOf(twice[1]), nano: last.nano * 2n })
      rest = ''
    }
    const next = /^(?:, and |, or |, | and | or )(?=\S)/.exec(rest)
    if (rest !== '' && !next) return null
    rest = rest.slice(next?.[0].length ?? 0)
  }

  return tiers.length > 1 ? tiers : null
}

/** The cheapest of "$0.03 with TURBO, $0.06 with BALANCED, and $0.09 with QUALITY". */
function cheapest(modes: ReadonlyArray<{ mode: string; nano: bigint }>) {
  return modes.reduce<{ mode: string; nano: bigint } | null>(
    (best, one) => (best === null || one.nano < best.nano ? one : best),
    null,
  )
}

interface Template {
  /** What this wording looks like, for whoever reads the list. */
  readonly example: string
  read(sentence: string, route: Route): Reading
}

function template(
  example: string,
  pattern: string,
  read: (match: RegExpExecArray, route: Route) => Reading,
): Template {
  const whole = new RegExp(`^${pattern}$`, 'i')
  return {
    example,
    read: (sentence, route) => {
      const match = whole.exec(sentence)
      return match ? read(match, route) : null
    },
  }
}

const COSTS = '(?:Your request will cost|Requests? costs?)'
const BILLED_AT = `(?:${COSTS}|(?:Billing is calculated|Billing is calculated ${PER_IMAGE}) at)`

/** Each wording seen on 2026-12-24, matched against a whole sentence. */
const PRICES: readonly Template[] = [
  template(
    'Your request will cost $0.04 per image',
    `${BILLED_AT} ${USD} ${PER_IMAGE}(?: when a style_id is provided)?`,
    (m) => perImage(m[1]),
  ),
  template(
    'Billing is calculated per generated image at $0.04, regardless of resolution',
    `Billing is calculated ${PER_IMAGE} at ${USD}, regardless of resolution`,
    (m) => perImage(m[1]),
  ),
  template(
    'Each image costs $0.0398',
    `(?:Each image costs|For 1 image your request will cost) ${USD}(?: when a style_id is provided)?`,
    (m) => perImage(m[1]),
  ),
  template(
    'Your request will cost $0.04 per image (or $0.08 if you are using a vector style)',
    `${COSTS} ${USD} ${PER_IMAGE} \\(or ${USD} if you are using a vector style\\)`,
    (m) => perImage(m[1], { note: `a vector style costs $${m[2]}` }),
  ),
  template(
    'For every image you generate, you will be charged $0.060 (text-to-image) or $0.065 (using image_style_references)',
    `For every image you generate, you will be charged ${USD} \\(text-to-image\\) or ${USD} \\(using image_style_references\\)`,
    (m) => perImage(m[1], { note: `with style references it costs $${m[2]}` }),
  ),
  template(
    'Your request will cost $0.018 per image without a prompt and $0.03 per image with a prompt',
    `${COSTS} ${USD} ${PER_IMAGE} without a prompt and ${USD} ${PER_IMAGE} with a prompt`,
    (m) => perImage(m[1], { note: `with a prompt it costs $${m[2]}` }),
  ),
  template(
    'Your request will cost $0.022 per image ($0.02 for image output + $0.002 for image input)',
    `${COSTS} ${USD} ${PER_IMAGE} \\(${USD} for image output \\+ ${USD} for image input\\)`,
    (m) =>
      nano(m[1]) === nano(m[2]) + nano(m[3])
        ? perImage(m[2], { inputImageNano: nano(m[3]) })
        : null,
  ),
  template(
    'Each edit costs $0.042, plus $0.003 per reference or source image',
    `Each edit costs ${USD}, plus ${USD} per reference or source image`,
    (m) => perImage(m[1], { inputImageNano: nano(m[2]) }),
  ),

  template(
    'Your request will cost $0.03 per generation',
    `${COSTS} ${USD} per (?:request|generation)`,
    (m, { onePerRun }) => (onePerRun === true ? perImage(m[1]) : null),
  ),
  template(
    'Billing is calculated from token usage at $5 per million text input tokens and $34 per million image output tokens; a 1024 x 1024 output uses 1024 image tokens, costing $0.034816 before input tokens',
    `Billing is calculated from token usage at ${USD} per million text input tokens and ${USD} per million image output tokens; a ${SIZE} output uses (\\d+) image tokens, costing ${USD} before (?:text )?input tokens`,
    (m) => {
      const cost = nano(m[5])
      if (cost * 1_000_000n !== nano(m[2]) * BigInt(m[4] ?? '0')) return null
      // Nothing says how many tokens another size uses, so this holds for this one only.
      const pixels = pixelsOf(m[3] ?? '')
      return {
        basis: 'formula',
        unitNano: cost,
        formula: {
          kind: 'by_size',
          tiers: [{ upToPixels: pixels, fromPixels: pixels, nano: cost }],
        },
        note: 'the prompt is billed per token on top, and the total is rounded up to $0.0001',
      }
    },
  ),
  template(
    'Your request will cost $0.04 per megapixel, returning all five map types at the same size as your input',
    `${COSTS} ${USD} per megapixel, returning all five map types at the same size as your input`,
    (m) => ({
      basis: 'per_megapixel',
      unitNano: nano(m[1]),
      note: 'one run returns five texture maps',
    }),
  ),

  template(
    'Your request will cost $0.03 per megapixel',
    `(?:${COSTS} )?${USD} per megapixel(?: of each generated image \\(a 1024 x 1024 image is 1 megapixel\\))?`,
    (m) => ({ basis: 'per_megapixel', unitNano: nano(m[1]) }),
  ),
  template(
    '$0.02 per megapixel (rounded up to the nearest megapixel)',
    `(?:${COSTS} )?${USD} per megapixel \\(rounded up to the nearest megapixel\\)`,
    (m) => startedMegapixels(nano(m[1])),
  ),
  template(
    'Your request will cost $0.05 per megapixel on both input and output side, rounded up to the nearest megapixel',
    `${COSTS} ${USD} per megapixel on both input and output side, rounded up to the nearest megapixel`,
    (m, { takesPicture }) =>
      startedMegapixels(nano(m[1]), takesPicture ? { inputImageNano: nano(m[1]) } : {}),
  ),
  template(
    'Requests cost $0.012 per megapixel of input and output',
    `${COSTS} ${USD} per megapixel of input and output`,
    (m) => ({ basis: 'per_megapixel', unitNano: nano(m[1]), inputImageNano: nano(m[1]) }),
  ),
  template(
    'Your request will cost $0.0075 per megapixel in TURBO mode, $0.015 per megapixel in BALANCED mode, or $0.025 per megapixel in QUALITY mode',
    `${COSTS} ((?:${USD} per megapixel in \\w+ mode(?:, or |, |$))+)`,
    (m) => {
      const list = [
        ...(m[1] ?? '').matchAll(new RegExp(`${USD} per megapixel in (\\w+) mode`, 'g')),
      ]
      const best = cheapest(list.map((x) => ({ mode: x[2] ?? '', nano: nano(x[1]) })))
      return best && { basis: 'per_megapixel', unitNano: best.nano, mode: best.mode }
    },
  ),

  template(
    'Pricing starts at $0.03 for the first output megapixel, plus $0.015 per additional input or output megapixel, with megapixels rounded up',
    `(?:Pricing starts at|${COSTS}) ${USD} for the first (?:output megapixel|megapixel of output),? plus ${USD} per (?:additional input or output megapixel|extra megapixel(?: of input and output)?)(?:,? (?:with megapixels rounded up|(rounded up) to the nearest megapixel))?`,
    (m, { takesPicture }) => firstMegapixel(m[1], m[2], takesPicture, / rounded up/.test(m[0])),
  ),
  template(
    'The first processed megapixel will cost $0.07, then $0.03',
    `The first processed megapixel will cost ${USD}, then ${USD}`,
    (m, { takesPicture }) => ({
      ...firstMegapixel(m[1], m[2], takesPicture, false),
      note: 'the page does not say how a partial megapixel is billed',
    }),
  ),

  template(
    'Pricing per output image is $0.06 at 0.5K (512px), $0.08 at 1K, $0.12 at 2K and $0.16 at 4K',
    `(?:Pricing ${PER_IMAGE} is|${COSTS}|Each image costs) (.+)`,
    (m) => {
      const list = (m[1] ?? '')
        .replace(new RegExp(` ${PER_IMAGE}(?= (?:at|for|above) |$)`, 'gi'), '')
        .replace(/ resolution\b/g, '')
        // "$0.02 per 1K image" is "$0.02 at 1K".
        .replace(/ per (\d+(?:\.\d+)?K) image/g, ' at $1')
      const tiers = readTiers(list)
      return tiers && bySize(tiers)
    },
  ),
  template(
    'Each 1K (approximately 1MP) image costs $0.04, and each 2K image costs $0.06',
    `Each 1K \\(approximately 1MP\\) image costs ${USD}, and each 2K image costs ${USD}`,
    (m) =>
      bySize([
        { upToPixels: pixelsOf('1K'), nano: nano(m[1]) },
        { upToPixels: pixelsOf('2K'), nano: nano(m[2]) },
      ]),
  ),
  template(
    'Pricing is $0.0675 per output image for an area up to and including 1536 x 1536 pixels, or $0.135 per output image for an area above 1536 x 1536 and up to 2048 x 2048 pixels',
    `(Tentative p|P)ricing is ${USD} per output image for an area up to and including ${SIZE} pixels, or ${USD} per output image for an area above ${SIZE} and up to ${SIZE} pixels`,
    (m) =>
      m[3] === m[5]
        ? bySize(
            [
              { upToPixels: pixelsOf(m[3] ?? ''), nano: nano(m[2]) },
              { upToPixels: pixelsOf(m[6] ?? ''), nano: nano(m[4]) },
            ],
            m[1] === 'P' ? {} : { note: 'the provider calls this price tentative' },
          )
        : null,
  ),
  template(
    'Each output costs $0.03 at 1K or 1.5K, $0.0525 at 2K, or $0.1185 at 4K, plus $0.012 per input image per output',
    `Each output costs (.+), plus ${USD} per input image per output`,
    (m) => {
      const tiers = readTiers(m[1] ?? '')
      return tiers && bySize(tiers, { inputImageNano: nano(m[2]) })
    },
  ),
  template(
    'Your request will cost $0.063 per image at 2K, $0.094 at 4K and $0.157 at 8K, plus $0.003 per reference image or element',
    `${COSTS} ${USD} per image at (.+), plus ${USD} per reference image or element`,
    (m) => {
      const tiers = readTiers(`$${m[1]} at ${m[2]}`)
      return tiers && bySize(tiers, { inputImageNano: nano(m[3]) })
    },
  ),
  template(
    'Your request will cost $0.05 per output image for 1K and $0.07 per output image for 2K in addition to $0.01 per input image',
    `${COSTS} ${USD} per output image for 1K and ${USD} per output image for 2K in addition to ${USD} per input image`,
    (m) =>
      bySize(
        [
          { upToPixels: pixelsOf('1K'), nano: nano(m[1]) },
          { upToPixels: pixelsOf('2K'), nano: nano(m[2]) },
        ],
        { inputImageNano: nano(m[3]) },
      ),
  ),
  template(
    'Any image up to 1 MP, such as 1024x1024 or 512x512, costs $0.03; sizes above 1 MP, up to the 1280x1024 maximum, count as 2 MP and cost $0.06',
    `Any image up to 1 MP, such as 1024 x 1024 or 512 x 512, costs ${USD}; sizes above 1 MP, up to the ${SIZE} maximum, count as 2 MP and cost ${USD}`,
    (m) =>
      bySize([
        { upToPixels: PIXELS_PER_MEGAPIXEL, nano: nano(m[1]) },
        { upToPixels: pixelsOf(m[2] ?? ''), nano: nano(m[3]) },
      ]),
  ),
  template(
    'A square output at the 1024 or 512 resolution tier is at most 1 MP and costs $0.14; outputs above 1 MP count as 2 MP and cost $0.28',
    `A square output at the 1024 or 512 resolution tier is at most 1 MP and costs ${USD}; outputs above 1 MP count as 2 MP and cost ${USD}`,
    (m) =>
      bySize([
        { upToPixels: PIXELS_PER_MEGAPIXEL, nano: nano(m[1]) },
        { upToPixels: 2 * PIXELS_PER_MEGAPIXEL, nano: nano(m[2]) },
      ]),
  ),
  template(
    'Tentative pricing is $0.0675 per output image for images of total area less than or equal to 1536x1536 pixels, and $0.135 per image with area in between 1536x1536 and 2048x2048 pixels',
    `Tentative pricing is ${USD} per output image for images of total area less than or equal to ${SIZE} pixels, and ${USD} per image with area in between ${SIZE} and ${SIZE} pixels`,
    (m) =>
      m[2] === m[4]
        ? bySize(
            [
              { upToPixels: pixelsOf(m[2] ?? ''), nano: nano(m[1]) },
              { upToPixels: pixelsOf(m[5] ?? ''), nano: nano(m[3]) },
            ],
            {
              note: 'the provider calls this price tentative; pictures after the first cost extra',
            },
          )
        : null,
  ),

  template(
    'Each image costs $0.03 with TURBO, $0.06 with BALANCED, and $0.09 with QUALITY',
    `(?:Each image costs|${COSTS}) (${USD}(?: ${PER_IMAGE})? with [\\w* ]+(?:, (?:and )?${USD} with [\\w* ]+)+)`,
    (m) => {
      const list = [
        ...(m[1] ?? '').matchAll(new RegExp(`${USD}(?: ${PER_IMAGE})? with ([\\w ]+)`, 'g')),
      ]
      const best = cheapest(
        list.map((x) => ({ mode: (x[2] ?? '').replace(/ quality$/i, ''), nano: nano(x[1]) })),
      )
      return best && { basis: 'per_image', unitNano: best.nano, mode: best.mode }
    },
  ),
  template(
    'Your request will cost $0.04 (low) or $0.06 (medium) per image for 1K, and $0.06 (low) or $0.08 (medium) per image for 2K',
    `${COSTS} ${USD} \\(low\\) or ${USD} \\(medium\\) per image for 1K, and ${USD} \\(low\\) or ${USD} \\(medium\\) per image for 2K(?:, plus ${USD} per input image)?`,
    (m) =>
      nano(m[1]) <= nano(m[2]) && nano(m[3]) <= nano(m[4])
        ? bySize(
            [
              { upToPixels: pixelsOf('1K'), nano: nano(m[1]) },
              { upToPixels: pixelsOf('2K'), nano: nano(m[3]) },
            ],
            { mode: 'low', ...(m[5] === undefined ? {} : { inputImageNano: nano(m[5]) }) },
          )
        : null,
  ),
  template(
    'At 2K or below, very low costs $0.008, low $0.03, medium $0.06, and high $0.10',
    `At 2K or below, very low costs ${USD}, low ${USD}, medium ${USD}, and high ${USD}`,
    // The next sentence says "very low is limited to 2K", so nothing covers a larger one.
    (m) => ({
      basis: 'formula',
      unitNano: nano(m[1]),
      formula: { kind: 'by_size', tiers: [{ upToPixels: pixelsOf('2K'), nano: nano(m[1]) }] },
      mode: 'very low',
    }),
  ),
]

function startedMegapixels(
  perMegapixelNano: bigint,
  more: Partial<CollectedPrice> = {},
): CollectedPrice {
  return {
    basis: 'formula',
    unitNano: perMegapixelNano,
    formula: { kind: 'started_megapixels', perMegapixelNano },
    ...more,
  }
}

function firstMegapixel(
  first: string | undefined,
  extra: string | undefined,
  takesPicture: boolean,
  roundedUp: boolean,
): CollectedPrice {
  return {
    basis: 'formula',
    unitNano: nano(first),
    formula: {
      kind: 'first_megapixel_then_rest',
      firstNano: nano(first),
      perExtraMegapixelNano: nano(extra),
      roundedUp,
    },
    // The output takes the first megapixel, so the input picture is an extra one.
    ...(takesPicture ? { inputImageNano: nano(extra) } : {}),
  }
}

/**
 * Sentences that leave the price of one plain image alone.
 *
 * Extras nobody has to buy, restatements, and what is free. Each is written out as far
 * as it matters: "adds $0.02 per image" is only harmless after "High reasoning".
 */
const LEAVES_THE_PRICE_ALONE: readonly RegExp[] = [
  /^For example, /i,
  /^Similarly, /i,
  /^For \$1(?:\.00)?,? you can (?:run this model|generate) /i,
  /^Billing is (?:calculated )?per (?:output |generated |edited )?image(?: based on resolution)?$/i,
  /^Billing is calculated per output image, including an input-image fee for each output generated$/i,
  /^Billing is calculated per megapixel of the generated image, rounded up to the next whole megapixel(?:; the depth map and depth array are included)?$/i,
  /^The same rates apply to generation and editing; for example, /i,
  /^The price depends only on the selected resolution; aspect ratio (?:and the number of reference images \(up to 10\) do|does) not change it$/i,
  /^The (?:image|output) size does not change the price$/i,
  /^You pay for each image returned, so /i,
  /^Generating multiple images multiplies the cost by the number of images$/i,
  /^Failed requests are not charged$/i,
  /^The total request cost is rounded up to the nearest \$0\.0001$/i,
  /^Input images will be resized to 1MP$/i,
  /^Input images counted as processed megapixel$/i,
  /^For this pricing schedule, 1 megapixel is 1024 x 1024 pixels$/i,
  /^Reference images, masks, transparency and high precision are free$/i,
  /^Each 1K image costs 1 unit, and each 4K (?:generation|image) (?:costs|charges) 2 units, with each unit costing \$/i,
  /^The 2K tier covers up to 4194304 pixels$/i,
  /^Generating \d+ images costs \$[\d.]+$/i,
  /^You will be charged for both input and output images$/i,
  /^The first input image is not charged, and every additional input image will cost \$[\d.]+$/i,
  /^For custom dimensions, the (?:output )?rate is \$/i,
  /^Size presets and custom sizes outside the supported range are billed at the tier of the image actually returned$/i,
  /^Above 2K, low costs \$.*; very low is limited to 2K$/i,
  // Extras.
  /^Web or image search adds \$[\d.]+ per image, and high thinking adds \$[\d.]+ per image$/i,
  /^If web search is used, an additional \$[\d.]+ will be charged$/i,
  /^High reasoning adds \$[\d.]+ per image$/i,
  /^If no style_id is provided, a new (?:one|style_id) will be generated .* charged \$[\d.]+ extra$/i,
  /^You will be given a style_id for such a generation$/i,
  /^LoRAs over 2GB in size will accrue an extra 50% charge per GB /i,
  /^The max limit is now 5GB from the older 2GB$/i,
  /^Final pricing is not yet confirmed$/i,
]

/** Why a text has no price per image, from the most specific to the least. */
const UNPRICED: ReadonlyArray<{ readonly when: RegExp; readonly why: Unpriced }> = [
  {
    when: /\btokens?\b.*\b(?:1M|million)\b|\b(?:1M|million)\b.*\btokens?\b/i,
    why: {
      reason: 'billed_per_token',
      detail: 'billed per token, and the page does not say how many tokens one image takes',
    },
  },
  {
    when: /per compute second/i,
    why: {
      reason: 'billed_by_time',
      detail: 'billed per second of computing, so the cost depends on how long a run takes',
    },
  },
  {
    when: /analysis fee/i,
    why: {
      reason: 'published_not_parsed',
      detail: 'there is a fee per request on top of the price per image',
    },
  },
  {
    when: /long image|panorama/i,
    why: {
      reason: 'published_not_parsed',
      detail: 'the price is for a panorama or a long page, not for one image',
    },
  },
  {
    when: /ensemble member/i,
    why: {
      reason: 'published_not_parsed',
      detail: 'billed per member of an ensemble, which is chosen on each run',
    },
  },
  {
    when: /\blayers?\b/i,
    why: { reason: 'published_not_parsed', detail: 'billed per layer returned, not per image' },
  },
  {
    when: /\bSVGs?\b/,
    why: { reason: 'published_not_parsed', detail: 'billed per SVG file, not per image' },
  },
  {
    when: /map types?|output map/i,
    why: {
      reason: 'published_not_parsed',
      detail: 'the price depends on how many texture maps the run returns',
    },
  },
  {
    when: /reference (?:image|megapixel)|input megapixel|additional input images/i,
    why: {
      reason: 'published_not_parsed',
      detail: 'the price depends on the size and number of the pictures you send',
    },
  },
  {
    when: /(?:per|for each) started [\d.]+ megapixels|for output images up to \d+ MP|per output megapixel/i,
    why: {
      reason: 'published_not_parsed',
      detail:
        'billed per block of output megapixels, and the output size comes from the picture you send',
    },
  },
  {
    when: /per (?:request|generation)\b/i,
    why: {
      reason: 'published_not_parsed',
      detail: 'billed per run, and the page does not say how many images one run returns',
    },
  },
]

const NOT_UNDERSTOOD: Unpriced = {
  reason: 'published_not_parsed',
  detail: 'the price is written in words this index does not know how to read yet',
}

export function readPriceSentence(raw: string, route: Route): CollectedPrice | Unpriced {
  const text = plainText(raw)
  const found: CollectedPrice[] = []
  let explained = true

  for (const sentence of sentences(text)) {
    if (LEAVES_THE_PRICE_ALONE.some((known) => known.test(sentence))) continue

    const price = PRICES.reduce<Reading>((hit, one) => hit ?? one.read(sentence, route), null)
    if (price) found.push(price)
    else explained = false
  }

  const [read] = found
  if (!explained || !read || found.length > 1) {
    return UNPRICED.find(({ when }) => when.test(text))?.why ?? NOT_UNDERSTOOD
  }

  const price = withExactLimits(text, read)
  if (price === null) {
    return { reason: 'not_verified', detail: 'the page states two price lists that do not agree' }
  }
  return exampleDisagrees(text, price) ?? price
}

/**
 * Seedream gives its price list twice: "$0.03 at 1K or 1.5K", and then "$0.03 up to and
 * including 2,601,123 pixels". The second is the one billing follows, so its limits
 * replace the ones the label implies. Null when the two lists disagree.
 */
function withExactLimits(text: string, price: CollectedPrice): CollectedPrice | null {
  const list = /For custom dimensions, the (?:output )?rate is ([^.]+(?:\.\d+[^.]*)*)/.exec(
    text,
  )?.[1]
  if (list === undefined || price.formula?.kind !== 'by_size') return price

  const limits = [
    ...list.matchAll(new RegExp(`${USD} up to and including (\\d+) pixels`, 'g')),
  ].map((m): SizeTier => ({ upToPixels: Number(m[2]), nano: nano(m[1]) }))

  const { tiers } = price.formula
  const same = limits.length === tiers.length && limits.every((l, i) => l.nano === tiers[i]?.nano)
  return same ? { ...price, formula: { kind: 'by_size', tiers: limits } } : null
}

/**
 * Works the provider's own examples with the price that was read.
 *
 * Two kinds are common enough to check: a size with its cost, and a number of images at
 * a size with their total. An example that agrees with neither the output alone nor the
 * output plus one input picture means the price was misread.
 */
function exampleDisagrees(text: string, price: CollectedPrice): Unpriced | null {
  const { inputImageNano, ...outputOnly } = price

  const agrees = (size: string, images: bigint, stated: string | undefined): boolean => {
    const target = { width: pixelsOf(size), height: 1 }
    // An example is written for reading, so it may be rounded. "$0.099" says no more than
    // three decimals.
    const decimals = (stated?.split('.')[1] ?? '').length
    const unit = 10n ** BigInt(9 - decimals)
    return [outputOnly, { ...outputOnly, inputImageNano: inputImageNano ?? 0n }].some((one) => {
      const cost = costPerImage(one, target)
      return cost.comparable && (cost.nano * images + unit / 2n) / unit === nano(stated) / unit
    })
  }

  const disagreement = (example: string): Unpriced => ({
    reason: 'not_verified',
    detail: `the provider's own example does not match the price it states: "${example}"`,
  })

  const oneImage = new RegExp(
    `an? (\\d+ x \\d+) (?:image|output|\\(\\d+MP\\) image|generation with [^,$]{0,40}?)(?: will)? costs? ${USD}`,
    'gi',
  )
  for (const m of text.matchAll(oneImage)) {
    if (!agrees(m[1] ?? '', 1n, m[2])) return disagreement(m[0])
  }

  const several = new RegExp(`(\\d+) images(?: at ${SIZE})? (?:would |will )?costs? ${USD}`, 'gi')
  for (const m of text.matchAll(several)) {
    if (!agrees(m[2] ?? '1K', BigInt(m[1] ?? '0'), m[3])) return disagreement(m[0])
  }

  return null
}

/** The wordings this file reads, for the test that checks each one against itself. */
export const KNOWN_WORDINGS: readonly string[] = PRICES.map((t) => t.example)
