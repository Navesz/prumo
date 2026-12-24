import { describe, expect, it } from 'vitest'
import { createCatalog, type CatalogDeps } from '../src/app/catalog.js'
import type { CatalogRow } from '../src/app/ports.js'
import { formulaFromJson, sameFormula } from '../src/db/catalog.js'
import { costPerImage, type PriceRecord } from '../src/domain/pricing.js'

/**
 * From a stored price to a row of the index.
 */

const NOW = new Date('2026-12-24T12:00:00Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

type Price = NonNullable<CatalogRow['price']>

function row(modelId: string, price: Partial<Price> | null, more: Partial<CatalogRow> = {}) {
  const provider = modelId.split(':')[0] ?? ''
  const whole: CatalogRow = {
    modelId,
    provider,
    providerName: provider,
    name: modelId.slice(provider.length + 1),
    family: null,
    tasks: ['text-to-image'],
    watermark: 'unknown',
    thumbnailUrl: null,
    price: price && {
      basis: 'per_image',
      unitNano: 10_000_000n,
      tokensPerImage: null,
      formula: null,
      source: 'https://example.com/price',
      collectedAt: NOW,
      method: 'api',
      note: null,
      mode: null,
      inputImageNano: null,
      ...price,
    },
    unpriced: { reason: 'not_verified', detail: 'x', source: null, readAt: NOW },
    ...more,
  }
  return whole
}

const index = (rows: CatalogRow[], target?: { width: number; height: number; steps?: number }) =>
  createCatalog({
    uow: {
      run: (_scope: unknown, work: (repos: unknown) => unknown) =>
        work({ catalog: { list: async () => rows } }),
    } as unknown as CatalogDeps['uow'],
    clock: { now: () => NOW },
  }).index(target)

describe('the order of the index', () => {
  it('puts a price older than thirty days after every fresh one', async () => {
    const entries = await index([
      row('fal:a/stale-and-cheap', { unitNano: 1_000_000n, collectedAt: daysAgo(31) }),
      row('fal:a/none', null),
      row('fal:a/fresh-and-dear', { unitNano: 9_000_000n, collectedAt: daysAgo(30) }),
    ])
    expect(entries.map((e) => [e.name, e.fresh])).toEqual([
      ['a/fresh-and-dear', true],
      ['a/stale-and-cheap', false],
      ['a/none', false],
    ])
  })
})

describe('what a row says about its number', () => {
  const schnell = row('deepinfra:black-forest-labs/FLUX-1-schnell', {
    basis: 'formula',
    unitNano: 500_000n,
    formula: {
      kind: 'linear_in_megapixels_and_steps',
      baseNano: 500_000n,
      referenceSteps: 1,
    },
  })
  const dev = row('deepinfra:black-forest-labs/FLUX-1-dev', {
    basis: 'formula',
    unitNano: 9_000_000n,
    formula: {
      kind: 'linear_in_megapixels_and_steps',
      baseNano: 9_000_000n,
      referenceSteps: 25,
    },
  })

  it('runs each model at its own step count, and says which', async () => {
    const entries = await index([dev, schnell])
    expect(entries.map((e) => [e.modelKey, e.costNano, e.assumes?.steps])).toEqual([
      ['flux.1-schnell', 2_000_000n, 4],
      ['flux.1-dev', 9_000_000n, 25],
    ])
  })

  it('applies one count to all of them when it is asked for', async () => {
    const entries = await index([dev, schnell], { width: 1024, height: 1024, steps: 10 })
    expect(entries.map((e) => [e.modelKey, e.costNano, e.assumes?.steps])).toEqual([
      ['flux.1-dev', 3_600_000n, 10],
      ['flux.1-schnell', 5_000_000n, 10],
    ])
  })

  it('shows no price for a step-billed model whose usual count nobody recorded', async () => {
    const [entry] = await index([{ ...schnell, name: 'acme/unknown', modelId: 'deepinfra:acme/x' }])
    expect(entry).toMatchObject({ costNano: null, noCostReason: 'not_verified', assumes: null })
  })

  it('repeats the reason the collector wrote, with the page it read', async () => {
    const [entry] = await index([
      row('fal:a/b', null, {
        unpriced: {
          reason: 'billed_by_time',
          detail: 'billed per second',
          source: 'https://fal.ai/models/a/b/llms.txt',
          readAt: daysAgo(1),
        },
      }),
    ])
    expect(entry).toMatchObject({
      costNano: null,
      noCostReason: 'billed_by_time',
      explanation: 'billed per second',
      source: 'https://fal.ai/models/a/b/llms.txt',
      collectedAt: daysAgo(1),
    })
  })

  it('identifies a model by its endpoint, without the provider in front', async () => {
    const [entry] = await index([
      row('fal:fal-ai/flux-2/klein/4b', {}, { name: 'FLUX.2 [klein] 4B' }),
    ])
    expect(entry?.modelKey).toBe('flux.2-klein-4b')
  })
})

describe('the cost of one image', () => {
  const at = (price: PriceRecord, side: number) => {
    const cost = costPerImage(price, { width: side, height: side })
    return cost.comparable ? cost.nano : cost.code
  }

  it('rounds a started megapixel up only when the formula says so', () => {
    const first = { firstNano: 30_000_000n, perExtraMegapixelNano: 15_000_000n }
    const kind = 'first_megapixel_then_rest'
    // 1536x1536 is 2.25 megapixels: 1 and then 1.25, or 1 and then 2.
    expect(at({ basis: 'formula', unitNano: 0n, formula: { kind, ...first } }, 1536)).toBe(
      48_750_000n,
    )
    expect(
      at({ basis: 'formula', unitNano: 0n, formula: { kind, ...first, roundedUp: true } }, 1536),
    ).toBe(60_000_000n)
  })

  it('refuses a size above the last one on the list', () => {
    const tiers = [{ upToPixels: 1_048_576, nano: 40_000_000n }]
    const price: PriceRecord = {
      basis: 'formula',
      unitNano: 0n,
      formula: { kind: 'by_size', tiers },
    }
    expect(at(price, 1024)).toBe(40_000_000n)
    expect(at(price, 1025)).toBe('size_not_offered')
  })

  it('says when the picture you send is in the price', () => {
    const cost = costPerImage({ basis: 'per_image', unitNano: 42n, inputImageNano: 3n })
    expect(cost).toMatchObject({ comparable: true, nano: 45n, assumes: { inputImage: true } })
  })
})

describe('a formula in the database', () => {
  const tiers = [
    { upToPixels: 1_048_576, nano: 80_000_000n },
    { upToPixels: null, nano: 120_000_000n },
  ]
  const collected = { kind: 'by_size', tiers }
  // What `pg` returns: money as text, and the keys in the order jsonb keeps them.
  const stored = {
    kind: 'by_size',
    tiers: [
      { nano: '80000000', upToPixels: 1_048_576 },
      { nano: '120000000', upToPixels: null },
    ],
  }

  it('gives money back as bigint inside a list too', () => {
    expect(formulaFromJson(stored)).toEqual(collected)
  })

  it('is the same price in another key order, and another one with another amount', () => {
    expect(sameFormula(stored, collected)).toBe(true)
    expect(sameFormula(null, undefined)).toBe(true)
    expect(sameFormula(stored, { kind: 'by_size', tiers: tiers.slice(0, 1) })).toBe(false)
    expect(
      sameFormula(stored, { kind: 'by_size', tiers: [{ ...tiers[0], nano: 1n }, tiers[1]] }),
    ).toBe(false)
  })
})
