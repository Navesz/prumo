import { describe, expect, it } from 'vitest'
import { evaluate, type CatalogModel } from '../src/index.js'

const NOW = new Date('2026-12-24T12:00:00Z')

const route = (provider: string, endpoint: string, name: string): CatalogModel => ({
  provider,
  endpoint,
  name,
  tasks: ['text-to-image'],
  watermark: 'unknown',
  license: null,
  price: { basis: 'per_megapixel', unitNano: 40_000_000n },
  unpriced: null,
  note: null,
  source: null,
  collectedAt: NOW,
  method: 'api',
  priceSince: null,
  retiresAt: null,
})

describe('a size the model does not make', () => {
  const at = (model: CatalogModel, width: number, height: number) => {
    const { cost } = evaluate(model, { width, height }, NOW)
    return cost.comparable ? cost.nano : cost.code
  }

  it.each([
    ['fal', 'fal-ai/flux-pro/v1.1', 'FLUX1.1 [pro]'],
    ['deepinfra', 'black-forest-labs/FLUX-1.1-pro', 'black-forest-labs/FLUX-1.1-pro'],
  ])('has no price at %s, even where the rule would give one', (...names) => {
    // One provider bills per megapixel and the other per image, so at 2048 the page
    // announced a gap of four times between two pictures that cannot be bought.
    const pro = route(...names)
    expect(at(pro, 1440, 1440)).toBeTypeOf('bigint')
    expect(at(pro, 1441, 1024)).toBe('size_not_offered')
    expect(at(pro, 1024, 2048)).toBe('size_not_offered')
  })

  it('is only said of a model whose limit was read', () => {
    expect(at(route('fal', 'fal-ai/flux/dev', 'FLUX.1 [dev]'), 2048, 2048)).toBe(160_000_000n)
  })
})
