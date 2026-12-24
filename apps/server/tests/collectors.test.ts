import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { deepInfraCollector, parsePricing } from '../src/collectors/deepinfra.js'
import { falCollector, readPricePage } from '../src/collectors/fal.js'
import {
  isUnpriced,
  mapWithLimit,
  type CollectedModel,
  type CollectedPrice,
  type CollectorResult,
  type Unpriced,
} from '../src/collectors/index.js'
import { openRouterCollector } from '../src/collectors/openrouter.js'
import { KNOWN_WORDINGS, readPriceSentence } from '../src/collectors/price-sentence.js'
import { judge } from '../src/collectors/verdict.js'
import { costPerImage, REFERENCE_TARGET } from '../src/domain/pricing.js'

/**
 * The three collectors against what the providers answered on 2026-12-24.
 *
 * Nothing here touches the network. The payloads were recorded, trimmed to the fields
 * the collectors read, and saved in `fixtures/`. The expected amounts were read from the
 * providers' own pages by a person, not taken from the parser.
 */

const NOW = new Date('2026-12-24T12:00:00Z')

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), 'utf8')) as T
}

interface FalItem {
  id: string
  category?: string
  page?: string
  pricingInfoOverride?: string
}
const sentences = fixture<{ 'text-to-image': FalItem[]; 'image-to-image': FalItem[] }>(
  'fal-sentences',
)
const pricePages = fixture<{ models: FalItem[] }>('fal-price-pages').models
const deepInfra = fixture<{ models: Array<{ model_name: string; pricing: object }> }>(
  'deepinfra-models',
).models

const SCHEDULES: Record<string, string> = {
  'black-forest-labs/FLUX-2-pro':
    '<p><strong>Output: The first megapixel is charged $0.03 and then each subsequent MP will be charged $0.015</strong></p>',
  'black-forest-labs/FLUX-2-max':
    '<p><strong>Output: The first megapixel is charged $0.07 and then each subsequent MP will be charged $0.03</strong></p>',
}

/** Answers like the two providers did, and 404 for anything the collectors made up. */
const recorded: typeof globalThis.fetch = async (input) => {
  const url = new URL(String(input))
  const json = (body: unknown) => new Response(JSON.stringify(body))

  if (url.href.startsWith('https://fal.ai/api/models?')) {
    const category = url.searchParams.get('categories') as 'text-to-image' | 'image-to-image'
    const items = [
      ...sentences[category],
      ...pricePages.filter((m) => m.category === category).map((m) => ({ ...m, page: undefined })),
    ]
    // Two pages, so a collector that stops after the first one is caught.
    const half = Math.ceil(items.length / 2)
    const page = Number(url.searchParams.get('page'))
    return json({ items: items.slice((page - 1) * half, page * half), pages: 2 })
  }

  const priced = /^https:\/\/fal\.ai\/models\/(.+)\/llms\.txt$/.exec(url.href)?.[1]
  const page = pricePages.find((m) => m.id === priced)?.page
  if (page !== undefined) return new Response(page)

  if (url.href === 'https://api.deepinfra.com/models/list') return json(deepInfra)
  const schedule = SCHEDULES[url.pathname.slice(1)]
  if (url.host === 'deepinfra.com' && schedule !== undefined) return new Response(schedule)

  return new Response('not found', { status: 404 })
}

/** nano-USD for one 1024x1024 image, or the reason there is none. */
function cost(price: CollectedPrice | Unpriced, size = 1024): bigint | string {
  if (isUnpriced(price)) return price.reason
  const result = costPerImage(price, { width: size, height: size })
  return result.comparable ? result.nano : result.code
}

const byId = (result: CollectorResult): Map<string, CollectedModel> =>
  new Map(result.models.map((m) => [m.endpointId, m]))

const sentence = (id: string): CollectedPrice | Unpriced => {
  const takesPicture = sentences['image-to-image'].some((m) => m.id === id)
  const found = [...sentences['text-to-image'], ...sentences['image-to-image']].find(
    (m) => m.id === id,
  )
  if (!found?.pricingInfoOverride) throw new Error(`no sentence recorded for ${id}`)
  return readPriceSentence(found.pricingInfoOverride, takesPicture)
}

describe('fal: a price written as a sentence', () => {
  it('does not take a surcharge for the price', () => {
    // Every one of these was on the screen with the second number. The old parser took
    // the first "$N per image" it found, wherever it was.
    expect(cost(sentence('fal-ai/nano-banana-2'))).toBe(80_000_000n) // was 0.015, a web search
    expect(cost(sentence('fal-ai/gemini-3.1-flash-image-preview'))).toBe(80_000_000n)
    expect(cost(sentence('krea/v3/text-to-image'))).toBe(30_000_000n) // was 0.02, high reasoning
    expect(cost(sentence('ideogram/v4.6'))).toBe(8_000_000n) // was 0.20, high quality above 2K
    expect(cost(sentence('fal-ai/patina/material'))).toBe('published_not_parsed') // was 0.02
  })

  it.each([
    // [endpoint, nano-USD at 1024x1024, nano-USD at 2048x2048]
    ['fal-ai/nano-banana-2', 80_000_000n, 120_000_000n],
    ['fal-ai/nano-banana-pro', 150_000_000n, 150_000_000n],
    ['fal-ai/nano-banana', 39_800_000n, 39_800_000n],
    ['meta/muse-image-2', 10_000_000n, 10_000_000n],
    ['recraft/v4.1/flash/text-to-image', 7_000_000n, 7_000_000n],
    ['luma/agent/uni-1/v1/text-to-image', 42_000_000n, 42_000_000n],
    ['fal-ai/minimax/image-01', 10_000_000n, 10_000_000n],
    ['fal-ai/recraft/v3/text-to-image', 40_000_000n, 40_000_000n],
    ['krea/v2/large/text-to-image', 60_000_000n, 60_000_000n],
    ['recraft/v4/style/pro/text-to-image', 100_000_000n, 100_000_000n],
    ['fal-ai/flux-2-pro', 30_000_000n, 75_000_000n],
    ['fal-ai/flux-2-max', 70_000_000n, 160_000_000n],
    ['fal-ai/flux-2-flex', 50_000_000n, 200_000_000n],
    ['fal-ai/qwen-image-2512', 20_000_000n, 80_000_000n],
    ['fal-ai/ernie-image', 30_000_000n, 120_000_000n],
    ['fal-ai/boogu-image', 40_000_000n, 160_000_000n],
    ['ideogram/v4', 7_500_000n, 30_000_000n],
    ['fal-ai/ideogram/v3', 30_000_000n, 30_000_000n],
    ['ideogram/v4.5', 30_000_000n, 30_000_000n],
    ['ideogram/v4.6', 8_000_000n, 8_000_000n],
    ['xai/grok-imagine-image/v2.0/text-to-image', 40_000_000n, 60_000_000n],
    ['xai/grok-imagine-image/quality/text-to-image', 50_000_000n, 70_000_000n],
    ['blackforestlabs/flux-3/text-to-image', 48_000_000n, 100_000_000n],
    ['blackforestlabs/flux-3/klein/text-to-image', 9_000_000n, 14_000_000n],
    ['alibaba/qwen-image-3/text-to-image', 40_000_000n, 75_000_000n],
    ['kling/v4/text-to-image', 63_000_000n, 63_000_000n],
    ['krea/v3/text-to-image', 30_000_000n, 60_000_000n],
    ['fal-ai/phota', 90_000_000n, 180_000_000n],
    ['bria/fibo-2/generate', 40_000_000n, 60_000_000n],
    ['bytedance/seedream/v5/pro/text-to-image', 67_500_000n, 135_000_000n],
    ['speridlabs/iris-z/small/text-to-image', 30_000_000n, 'size_not_offered'],
    ['speridlabs/iris-z/small/depth-to-image', 50_000_000n, 'size_not_offered'],
  ])('reads %s', (id, at1K, at2K) => {
    expect(cost(sentence(id))).toBe(at1K)
    expect(cost(sentence(id), 2048)).toBe(at2K)
  })

  it('charges an edit for the picture it starts from', () => {
    // "$0.011 per megapixel of input and output" is $0.022 for one 1 MP edit, which is
    // what fal's own example on that page says.
    expect(cost(sentence('fal-ai/flux-2/klein/9b/edit'))).toBe(22_000_000n)
    expect(cost(sentence('fal-ai/flux-2-flex/edit'))).toBe(100_000_000n)
    expect(cost(sentence('fal-ai/flux-2-pro/edit'))).toBe(45_000_000n)
    expect(cost(sentence('fal-ai/flux-2-max/edit'))).toBe(100_000_000n)
    expect(cost(sentence('luma/agent/uni-1/v1/edit'))).toBe(45_000_000n)
    expect(cost(sentence('xai/grok-imagine-image/edit'))).toBe(22_000_000n)
    expect(cost(sentence('bytedance/seedream/v5.5/edit'))).toBe(42_000_000n)
    expect(cost(sentence('kling/v4/image-to-image'))).toBe(66_000_000n)
  })

  it('uses the pixel limits when the page gives them, instead of the label', () => {
    // 1600x1600 is above "1.5K" and still inside the 2,601,123 pixels fal bills as 1.5K.
    expect(cost(sentence('bytedance/seedream/v5.5/text-to-image'), 1600)).toBe(30_000_000n)
  })

  it('names the mode when the price is for one of several', () => {
    const mode = (id: string) => {
      const price = sentence(id)
      return isUnpriced(price) ? price.reason : price.mode
    }
    expect(mode('fal-ai/ideogram/v3')).toBe('TURBO')
    expect(mode('ideogram/v4')).toBe('TURBO')
    expect(mode('ideogram/v4.6')).toBe('very low')
    expect(mode('xai/grok-imagine-image/v2.0/text-to-image')).toBe('low')
    expect(mode('fal-ai/nano-banana-2')).toBeUndefined()
  })

  it('refuses a text with one sentence it cannot explain', () => {
    const known = 'Your request will cost **$0.04** per image.'
    expect(cost(readPriceSentence(known, false))).toBe(40_000_000n)

    for (const extra of [
      'A platform fee of $0.02 applies to every request.',
      'Prices double on weekends.',
      'Your request will cost $0.01 per image.',
    ]) {
      expect(cost(readPriceSentence(`${known} ${extra}`, false))).toBe('published_not_parsed')
    }
  })

  it('refuses a price that its own example contradicts', () => {
    const reads = (example: string) =>
      cost(
        readPriceSentence(
          `Your request will cost **$0.05** per megapixel. For example, a 1920x1080 image will cost **${example}**.`,
          false,
        ),
      )

    // 1920x1080 is 1.98 megapixels, so $0.098876953125.
    expect(reads('$0.0989')).toBe(50_000_000n)
    expect(reads('$0.099')).toBe(50_000_000n)
    expect(reads('$0.05')).toBe('not_verified')
    expect(reads('$0.098')).toBe('not_verified')
  })

  it('says why, for every sentence it does not turn into a price', () => {
    const counts: Record<string, number> = {}
    for (const { id } of [...sentences['text-to-image'], ...sentences['image-to-image']]) {
      const price = sentence(id)
      const kind = isUnpriced(price) ? price.reason : 'priced'
      counts[kind] = (counts[kind] ?? 0) + 1
      if (isUnpriced(price)) {
        expect(price.detail, id).not.toBe('')
        expect(price.detail, id).not.toMatch(/how to read yet/)
      }
    }
    // Of 213 sentences. The pattern matcher before this one priced 72, five of them wrong
    // enough to be in the first test of this file.
    expect(counts).toEqual({
      priced: 146,
      billed_per_token: 30,
      billed_by_time: 4,
      published_not_parsed: 33,
    })
  })

  it('reads every wording it claims to know', () => {
    for (const wording of KNOWN_WORDINGS) {
      expect(isUnpriced(readPriceSentence(wording, false)), wording).toBe(false)
    }
  })
})

describe('fal: a price in the model page', () => {
  it('reads a price for models the catalogue lists without one', async () => {
    const models = byId(await falCollector.collect(recorded, NOW))
    const price = (id: string) =>
      cost(models.get(id)?.price ?? { reason: 'not_verified', detail: '' })

    expect(price('fal-ai/flux/schnell')).toBe(3_000_000n)
    expect(price('fal-ai/flux/dev')).toBe(25_000_000n)
    expect(price('fal-ai/flux-2/klein/4b')).toBe(5_000_000n)
    expect(price('fal-ai/bytedance/seedream/v4/text-to-image')).toBe(30_000_000n)
    expect(models.get('fal-ai/flux/schnell')).toMatchObject({
      method: 'doc',
      source: 'https://fal.ai/models/fal-ai/flux/schnell/llms.txt',
      collectedAt: NOW,
    })
    // The ones with a sentence are read from the catalogue, without a second request.
    expect(models.get('fal-ai/nano-banana-2')).toMatchObject({
      method: 'api',
      source: 'https://fal.ai/models/fal-ai/nano-banana-2',
    })
  })

  it('rounds up only where fal says so', () => {
    const page = pricePages.find((m) => m.id === 'fal-ai/flux/schnell')?.page ?? ''
    const rounded = 'Images are billed by rounding up to the nearest megapixel.'

    // 1536x1536 is 2.25 megapixels.
    expect(cost(readPricePage(page, rounded, false), 1536)).toBe(9_000_000n)
    expect(cost(readPricePage(page, '', false), 1536)).toBe(6_750_000n)
    expect(cost(readPricePage(page, 'Negative prompts cost twice.', false))).toBe(
      'published_not_parsed',
    )
  })

  it.each([
    ['fal-ai/fast-sdxl', 'billed_by_time', /GPU time/],
    ['fal-ai/flux-2/klein/realtime', 'billed_by_time', /per second/],
    ['fal-ai/bria/text-to-image/base', 'published_not_parsed', /several images/],
    ['fal-ai/flux-2-lora-gallery/virtual-tryon', 'published_not_parsed', /processed megapixel/],
    ['fal-ai/sam-3/image-rle', 'published_not_parsed', /"units"/],
    ['baidu/unlimited-svg', 'billed_per_token', /token/],
  ])('gives %s a reason instead of a number', async (id, reason, detail) => {
    const price = byId(await falCollector.collect(recorded, NOW)).get(id)?.price
    expect(price).toMatchObject({ reason })
    expect(price && isUnpriced(price) ? price.detail : '').toMatch(detail)
  })

  it('never says a provider hides a price because a request failed', async () => {
    const down: typeof globalThis.fetch = async (input, init) =>
      String(input).endsWith('/fal-ai/flux/dev/llms.txt')
        ? new Response('busy', { status: 503 })
        : recorded(input, init)

    const result = await falCollector.collect(down, NOW)
    expect(result.errors).toEqual(['fal-ai/flux/dev: HTTP 503'])
    expect(byId(result).has('fal-ai/flux/dev')).toBe(false)
    expect(byId(result).has('fal-ai/flux/schnell')).toBe(true)
  })

  it('tries once more before giving up on a page', async () => {
    let calls = 0
    const flaky: typeof globalThis.fetch = async (input, init) => {
      if (!String(input).endsWith('/fal-ai/flux/dev/llms.txt')) return recorded(input, init)
      calls += 1
      return calls === 1 ? new Response('busy', { status: 503 }) : recorded(input, init)
    }
    expect((await falCollector.collect(flaky, NOW)).errors).toEqual([])
    expect(calls).toBe(2)
  })

  it('keeps film grain apart from models that make a picture', async () => {
    const models = byId(await falCollector.collect(recorded, NOW))
    expect(models.get('fal-ai/post-processing/blur')?.tasks).toEqual(['image-tool'])
    expect(models.get('fal-ai/evf-sam')?.tasks).toEqual(['image-tool'])
    expect(models.get('fal-ai/flux-2/klein/4b/edit')?.tasks).toEqual(['image-to-image'])
    expect(models.get('fal-ai/flux/schnell')?.tasks).toEqual(['text-to-image'])
  })
})

describe('DeepInfra', () => {
  const read = async () => byId(await deepInfraCollector.collect(recorded, NOW))
  const priceOf = (models: Map<string, CollectedModel>, id: string) =>
    models.get(id)?.price ?? { reason: 'not_verified' as const, detail: 'not collected' }

  it('bills by step where the page says "x iters"', async () => {
    const models = await read()
    const at = (id: string, steps: number) => {
      const price = priceOf(models, id)
      if (isUnpriced(price)) return price.reason
      const result = costPerImage(price, { ...REFERENCE_TARGET, steps })
      return result.comparable ? result.nano : result.code
    }

    // "$0.0005 x (width / 1024) x (height / 1024) x iters"
    expect(at('black-forest-labs/FLUX-1-schnell', 4)).toBe(2_000_000n)
    expect(at('black-forest-labs/FLUX-1-schnell', 1)).toBe(500_000n)
    // "$0.009 x (width / 1024) x (height / 1024) x (iters / 25)"
    expect(at('black-forest-labs/FLUX-1-dev', 25)).toBe(9_000_000n)
    expect(at('black-forest-labs/FLUX-1-dev', 50)).toBe(18_000_000n)
    // "$0.01 x (width / 1024) x (height / 1024) x (iters / 28)"
    expect(at('black-forest-labs/FLUX-2-dev', 28)).toBe(10_000_000n)
    // "$0.01 x (width / 1024) x (height / 1024) x (iters / 12)"
    expect(at('inclusionAI/Ming-Image-0.2-Design', 24)).toBe(20_000_000n)
  })

  it('does not price a step when it does not know how many a picture takes', async () => {
    // One step of schnell costs $0.0005. That is a rate, and calling it the price of a
    // picture is the mistake this whole change started from.
    const models = await read()
    expect(cost(priceOf(models, 'black-forest-labs/FLUX-1-schnell'))).toBe('not_verified')
    expect(cost(priceOf(models, 'black-forest-labs/FLUX-1-dev'))).toBe(9_000_000n)
  })

  it('scales with the size when the page does', async () => {
    // "$0.014 x (width / 1024) x (height / 1024)", with no steps in it.
    const klein = priceOf(await read(), 'black-forest-labs/FLUX-2-klein-4b')
    expect(cost(klein)).toBe(14_000_000n)
    expect(cost(klein, 2048)).toBe(56_000_000n)
  })

  it('takes the price list in words over the unit beside it', async () => {
    const models = await read()
    // The unit says 9.9 cents. The list says $0.0495 up to 1.5K, $0.099 above.
    expect(cost(priceOf(models, 'ByteDance/Seedream-5.0-Pro'))).toBe(49_500_000n)
    expect(cost(priceOf(models, 'ByteDance/Seedream-5.0-Pro'), 2048)).toBe(99_000_000n)
    expect(cost(priceOf(models, 'ByteDance/Seedream-5.5'))).toBe(23_000_000n)
    expect(cost(priceOf(models, 'ByteDance/Seedream-5.5'), 2048)).toBe(40_250_000n)
    expect(cost(priceOf(models, 'ByteDance/Seedream-5.5'), 4096)).toBe('size_not_offered')
    expect(cost(priceOf(models, 'Qwen/Qwen-Image-3.0-Pro'))).toBe(34_400_000n)
  })

  it('reads the page when the unit is only part of the price', async () => {
    const models = await read()
    // The unit says 1.5 cents and 10 cents. The pages say $0.03 and $0.07 for the first
    // megapixel, which is what fal charges for the same two models.
    expect(cost(priceOf(models, 'black-forest-labs/FLUX-2-pro'))).toBe(30_000_000n)
    expect(cost(priceOf(models, 'black-forest-labs/FLUX-2-pro'), 2048)).toBe(75_000_000n)
    expect(cost(priceOf(models, 'black-forest-labs/FLUX-2-max'))).toBe(70_000_000n)
    expect(models.get('black-forest-labs/FLUX-2-pro')?.method).toBe('doc')

    const reworded: typeof globalThis.fetch = async (input, init) =>
      String(input).endsWith('/FLUX-2-pro')
        ? new Response('<p>Pricing depends on size.</p>')
        : recorded(input, init)
    const after = byId(await deepInfraCollector.collect(reworded, NOW))
    expect(cost(priceOf(after, 'black-forest-labs/FLUX-2-pro'))).toBe('not_verified')
  })

  it('works out a token price from the tokens, and checks it against the dollars', async () => {
    const models = await read()
    // 1120 tokens at $60 per million is $0.0672; the page rounds it to $0.067.
    expect(cost(priceOf(models, 'google/nano-banana-2'))).toBe(67_200_000n)
    expect(cost(priceOf(models, 'google/nano-banana-2'), 2048)).toBe(100_800_000n)
    expect(cost(priceOf(models, 'google/nano-banana-pro'))).toBe(134_400_000n)
    expect(cost(priceOf(models, 'google/nano-banana-2-lite'))).toBe(33_600_000n)

    const pricing = deepInfra.find((m) => m.model_name === 'google/nano-banana-2')?.pricing
    const doubled = { ...pricing, cents_per_input_token: 0.012 }
    expect(cost(parsePricing(doubled, { description: '', now: NOW }))).toBe('not_verified')
  })

  it('leaves out models that are already gone', async () => {
    // The list still had 17 of them, and their pages answered 404.
    const models = await read()
    expect(models.size).toBe(39)
    expect(models.has('stabilityai/sdxl-turbo')).toBe(false)
    // Announced for 2027-01-31, so it still runs today and is gone the day after.
    expect(models.has('black-forest-labs/FLUX-1-schnell')).toBe(true)
    const later = byId(await deepInfraCollector.collect(recorded, new Date('2027-02-01')))
    expect(later.has('black-forest-labs/FLUX-1-schnell')).toBe(false)
  })

  it('does not rank a price the page itself puts in doubt', async () => {
    const models = await read()
    expect(priceOf(models, 'PrunaAI/p-image-2')).toMatchObject({
      reason: 'not_verified',
      detail: expect.stringMatching(/30% promotion/),
    })
    expect(priceOf(models, 'Bria/fibo_edit')).toMatchObject({
      reason: 'not_verified',
      detail: expect.stringMatching(/free for a limited time/),
    })
  })
})

describe('OpenRouter', () => {
  it('keeps the price per token, and leaves the routers out', async () => {
    const list = [
      ['google/gemini-3.1-flash-image', { image_output: '0.00006' }],
      ['acme/no-price', {}],
      ['openrouter/auto', {}],
      ['acme/text-only', { image_output: '0.00006' }, ['text']],
    ].map(([id, pricing, output = ['image']]) => ({
      id,
      name: id,
      pricing,
      architecture: { output_modalities: output },
    }))
    const result = await openRouterCollector.collect(
      async () => new Response(JSON.stringify({ data: list })),
      NOW,
    )

    expect(result.models.map((m) => m.endpointId)).toEqual([
      'google/gemini-3.1-flash-image',
      'acme/no-price',
    ])
    expect(result.models[0]?.price).toEqual({ basis: 'per_output_token', unitNano: 60_000n })
    expect(result.models[1]?.price).toMatchObject({ reason: 'not_published' })
  })
})

describe('whether a collection may replace the last one', () => {
  const model = (priced: boolean) =>
    ({
      price: priced
        ? { basis: 'per_image', unitNano: 1n }
        : { reason: 'not_verified', detail: 'x' },
    }) as CollectedModel
  const result = (priced: number, unpriced = 0, errors: string[] = []): CollectorResult => ({
    provider: 'fal',
    models: [
      ...Array.from({ length: priced }, () => model(true)),
      ...Array.from({ length: unpriced }, () => model(false)),
    ],
    errors,
  })

  it('refuses one that lost more than 30% of the prices', () => {
    // The models are all there. Only the prices went, which is what a reworded page does.
    expect(judge(result(69, 31), 100)).toMatchObject({ store: false })
    expect(judge(result(70, 30), 100)).toEqual({ store: true, complete: true })
  })

  it('refuses an empty one, even on the first run', () => {
    expect(judge(result(0, 0, ['HTTP 500']), 0)).toEqual({ store: false, why: 'HTTP 500' })
  })

  it('stores a partial one without calling it complete', () => {
    expect(judge(result(90, 0, ['page 3: HTTP 503']), 100)).toEqual({
      store: true,
      complete: false,
    })
  })
})

describe('mapWithLimit', () => {
  it('keeps the order and never runs more than the limit at once', async () => {
    let running = 0
    let peak = 0
    const doubled = await mapWithLimit([5, 1, 3, 2, 4, 0], 2, async (n) => {
      running += 1
      peak = Math.max(peak, running)
      await new Promise((done) => setTimeout(done, n))
      running -= 1
      return n * 2
    })
    expect(doubled).toEqual([10, 2, 6, 4, 8, 0])
    expect(peak).toBe(2)
  })
})
