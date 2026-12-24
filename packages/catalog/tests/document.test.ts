import { describe, expect, it } from 'vitest'
import {
  CatalogFormatError,
  evaluate,
  nanoToUsd,
  parseDocument,
  priceFromJson,
  priceToJson,
  samePrice,
  toDocument,
  type Catalog,
  type CatalogModel,
  type PriceRecord,
} from '../src/index.js'

const NOW = new Date('2026-12-24T12:00:00Z')

const model: CatalogModel = {
  provider: 'fal',
  endpoint: 'fal-ai/flux/schnell',
  name: 'FLUX.1 [schnell]',
  tasks: ['text-to-image'],
  watermark: 'unknown',
  license: null,
  price: { basis: 'per_megapixel', unitNano: 3_000_000n },
  unpriced: null,
  note: null,
  source: 'https://fal.ai/models/fal-ai/flux/schnell/llms.txt',
  collectedAt: NOW,
  method: 'doc',
  priceSince: NOW,
  retiresAt: null,
}
const catalog: Catalog = {
  generatedAt: NOW,
  providers: [{ id: 'fal', readAt: NOW, refused: null }],
  models: [model],
}
const written = () => JSON.parse(JSON.stringify(toDocument(catalog))) as Record<string, unknown>

describe('catalog.json', () => {
  it('has the licence, the date and the providers nobody reads yet', () => {
    expect(written()).toMatchObject({
      schemaVersion: 1,
      generatedAt: '2026-12-24T12:00:00.000Z',
      license: 'CC-BY-4.0',
      providers: [{ id: 'fal', name: 'fal.ai', models: 1, priced: 1 }],
      notRead: expect.arrayContaining([{ id: 'replicate', name: 'Replicate' }]),
    })
  })

  it('writes the price as stated, and one image already worked out', () => {
    expect(written()['models']).toMatchObject([
      {
        id: 'fal:fal-ai/flux/schnell',
        model: 'flux.1-schnell',
        price: { basis: 'per_megapixel', unitNano: '3000000' },
        usdPerImage: '0.003',
      },
    ])
  })

  it('says nothing about being fresh: that is for whoever reads it to work out', () => {
    // A file that calls itself fresh goes on doing it after the workflow stops.
    expect(JSON.stringify(written())).not.toMatch(/fresh/)
    const read = parseDocument(written()).models[0]!
    const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000)
    const target = { width: 1024, height: 1024 }
    expect(evaluate(read, target, days(30)).fresh).toBe(true)
    expect(evaluate(read, target, days(31)).fresh).toBe(false)
  })
})

describe('reading a file that is wrong', () => {
  const broken = (change: (row: Record<string, unknown>) => void) => () => {
    const file = written()
    change((file['models'] as Array<Record<string, unknown>>)[0]!)
    return parseDocument(file)
  }

  it.each([
    [
      'an amount as a number',
      (r: Record<string, unknown>) => (r['price'] = { basis: 'per_image', unitNano: 3e6 }),
    ],
    [
      'an amount in dollars',
      (r: Record<string, unknown>) => (r['price'] = { basis: 'per_image', unitNano: '0.003' }),
    ],
    [
      'a formula nobody wrote',
      (r: Record<string, unknown>) =>
        (r['price'] = { basis: 'formula', unitNano: '1', formula: { kind: 'magic' } }),
    ],
    ['neither a price nor a reason', (r: Record<string, unknown>) => (r['price'] = null)],
    ['a date that is not one', (r: Record<string, unknown>) => (r['collectedAt'] = 'yesterday')],
  ])('refuses %s, and says where', (_name, change) => {
    expect(broken(change)).toThrow(CatalogFormatError)
    expect(broken(change)).toThrow(/^models\[0\]/)
  })

  it('refuses a newer version instead of guessing', () => {
    expect(() => parseDocument({ ...written(), schemaVersion: 2 })).toThrow(/schemaVersion 2/)
  })
})

describe('a price in JSON', () => {
  const prices: PriceRecord[] = [
    { basis: 'per_image', unitNano: 42n, mode: 'TURBO', inputImageNano: 3n },
    { basis: 'per_output_token', unitNano: 60_000n, tokensPerImage: 1120 },
    ...(
      [
        { kind: 'linear_in_megapixels_and_steps', baseNano: 9n, referenceSteps: 25 },
        { kind: 'first_megapixel_then_rest', firstNano: 30n, perExtraMegapixelNano: 15n },
        {
          kind: 'first_megapixel_then_rest',
          firstNano: 30n,
          perExtraMegapixelNano: 15n,
          roundedUp: false,
        },
        { kind: 'started_megapixels', perMegapixelNano: 4n },
        {
          kind: 'by_size',
          tiers: [
            { upToPixels: 1_048_576, fromPixels: 1_048_576, nano: 40n },
            { upToPixels: null, nano: 80n },
          ],
        },
        {
          kind: 'multiplied_above_resolution',
          baseNano: 5n,
          abovePixels: 1_048_576,
          multiplier: 1.5,
        },
      ] as const
    ).map((formula) => ({ basis: 'formula' as const, unitNano: 1n, formula })),
  ]

  it.each(prices.map((price) => [price.formula?.kind ?? price.basis, price] as const))(
    'comes back the same: %s',
    (_name, price) => {
      const back = priceFromJson(JSON.parse(JSON.stringify(priceToJson(price))))
      expect(back).toEqual(price)
      // Otherwise the history gets a line every day for a price that did not move.
      expect(samePrice(back, price)).toBe(true)
    },
  )

  it('is another price when one amount inside the list is another', () => {
    const list = (nano: bigint): PriceRecord => ({
      basis: 'formula',
      unitNano: 1n,
      formula: { kind: 'by_size', tiers: [{ upToPixels: null, nano }] },
    })
    expect(samePrice(list(1n), list(2n))).toBe(false)
    expect(samePrice(list(1n), null)).toBe(false)
  })
})

describe('nano-USD written in dollars', () => {
  it.each([
    [9_000_000n, '0.009'],
    [39_800_000n, '0.0398'],
    [1n, '0.000000001'],
    [2_000_000_000n, '2'],
    [0n, '0'],
  ])('%s is %s', (nano, usd) => expect(nanoToUsd(nano)).toBe(usd))
})
