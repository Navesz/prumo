import { readFileSync } from 'node:fs'
import type { Offer } from '@prumo/catalog'
import { describe, expect, it } from 'vitest'
import { DEFAULTS } from '../src/price-index/conditions.js'
import {
  countMissing,
  filterGroups,
  groupOffers,
  isGap,
  isSafeSlug,
  jobOf,
  slugOf,
  sortGroups,
  type Group,
} from '../src/price-index/groups.js'
import { correctionUrl } from '../src/price-index/offer-line.js'
import { daysAgo, flat, offer } from './offers.js'

/**
 * The rules that decide what the page may say.
 *
 * "Same model, 2.8× the price" is the strongest sentence in the product. These tests say
 * when it may appear.
 */

const only = (...offers: Offer[]): Group => {
  const groups = groupOffers(offers)
  expect(groups).toHaveLength(1)
  return groups[0]!
}

describe('an old price does not compete', () => {
  it('is not the lowest, and is no part of a gap', () => {
    // The row used to say "older than 30 days, not ranked" and stay in first place.
    const group = only(
      offer('fal:flux-2-pro', flat(1), { collectedAt: daysAgo(31) }),
      offer('deepinfra:black-forest-labs/FLUX-2-pro', flat(9)),
    )
    expect(group.best?.provider).toBe('deepinfra')
    expect(group.compared).toEqual([])
    expect(group.factor).toBe(1)
    expect(group.offers.map((o) => o.provider)).toEqual(['deepinfra', 'fal'])
  })

  it('alone, leaves the row without a price and says why', () => {
    const group = only(offer('fal:flux-2-pro', flat(1), { collectedAt: daysAgo(31) }))
    expect(group.best).toBeNull()
    expect(group.missing).toBe('out_of_date')
  })
})

describe('when the page may say "N× the price"', () => {
  it('takes the best price of each provider', () => {
    // fal sells the same model on several routes at different prices. That is one shop
    // with two shelves, and not two places to buy.
    const group = only(
      offer('fal:flux-2-pro', flat(5)),
      offer('fal:flux-2-pro/preview', flat(90)),
      offer('deepinfra:black-forest-labs/FLUX-2-pro', flat(14)),
    )
    expect(group.compared.map((o) => o.endpoint)).toEqual([
      'flux-2-pro',
      'black-forest-labs/FLUX-2-pro',
    ])
    expect(group.factor).toBeCloseTo(2.8)
  })

  it('never compares an edit with a generation', () => {
    // The edit pays for the picture that goes in. The gap would not be between providers.
    const edit = offer('fal:flux-2-pro/edit', flat(45), { tasks: ['image-to-image'] })
    const generate = offer('deepinfra:black-forest-labs/FLUX-2-pro', flat(30))
    expect([jobOf(edit), jobOf(generate)]).toEqual(['edit', 'generate'])
  })

  it('never compares the fast mode of one with the full model of the other', () => {
    const group = only(
      offer('fal:flux-2-pro', flat(30, { mode: 'TURBO' })),
      offer('deepinfra:black-forest-labs/FLUX-2-pro', flat(60)),
    )
    expect(group.compared).toEqual([])
    expect(group.best?.provider).toBe('fal')
  })

  it('compares the full model when the two providers also sell a fast one', () => {
    const group = only(
      offer('fal:flux-2-pro', flat(10, { mode: 'TURBO' })),
      offer('deepinfra:flux-2-pro', flat(15, { mode: 'TURBO' })),
      offer('fal:flux-2-pro/preview', flat(30)),
      offer('deepinfra:black-forest-labs/FLUX-2-pro', flat(60)),
    )
    expect(group.compared.map((o) => o.cost.assumes.mode)).toEqual([null, null])
    expect(group.best).toBe(group.compared[0])
  })

  it('never puts two models that were not recognised in one row', () => {
    const wan = { name: 'Wan' }
    expect(
      groupOffers([offer('fal:wan/a', flat(1), wan), offer('fal:wan/b', flat(1), wan)]),
    ).toHaveLength(2)
  })

  it('survives a model that is free at one of them', () => {
    const group = only(
      offer('fal:flux-2-pro', flat(0)),
      offer('deepinfra:black-forest-labs/FLUX-2-pro', flat(9)),
    )
    expect(group.factor).toBe(1)
    expect(isGap(group)).toBe(false)
  })
})

describe('the rows and their order', () => {
  const named = (name: string, ...offers: Array<[string, number]>) =>
    offers.map(([route, price]) => offer(route, flat(price), { name }))
  const groups = groupOffers([
    ...named('FLUX.1 [dev]', ['fal:flux-1/dev', 25], ['deepinfra:FLUX-1-dev', 9]),
    ...named('FLUX.2 [max]', ['fal:flux-2-max', 70], ['deepinfra:FLUX-2-max', 70]),
    ...named('Sana', ['fal:fal-ai/sana', 1]),
    offer('fal:acme/per-token', null, { name: 'Per token' }),
  ])
  const titles = (change: Partial<typeof DEFAULTS>) =>
    sortGroups(filterGroups(groups, { ...DEFAULTS, ...change }), { ...DEFAULTS, ...change }).map(
      (g) => g.title,
    )

  it('starts from the widest gap, and puts the ones with one price after', () => {
    expect(titles({})).toEqual(['FLUX.1 [dev]', 'FLUX.2 [max]', 'Sana'])
  })

  it('sorts by price in both directions', () => {
    expect(titles({ sort: 'price' })).toEqual(['Sana', 'FLUX.1 [dev]', 'FLUX.2 [max]'])
    expect(titles({ sort: 'price', reversed: true })[0]).toBe('FLUX.2 [max]')
  })

  it('keeps a row without a price at the end, whatever the direction', () => {
    expect(titles({ unpriced: true, sort: 'price' }).at(-1)).toBe('Per token')
    expect(titles({ unpriced: true, sort: 'price', reversed: true }).at(-1)).toBe('Per token')
    expect(titles({ unpriced: true, reversed: true }).at(-1)).toBe('Per token')
    expect(countMissing(groups)).toEqual([['billed_per_token', 1]])
  })

  it('finds a model without its punctuation, by provider or by route', () => {
    expect(titles({ query: 'flux 1 dev' })).toEqual(['FLUX.1 [dev]'])
    expect(titles({ query: 'fal-ai/sana' })).toEqual(['Sana'])
    expect(titles({ provider: 'deepinfra' })).toEqual(['FLUX.1 [dev]', 'FLUX.2 [max]'])
  })
})

describe('the address of a model', () => {
  it('is its name when it was recognised, and its route when it was not', () => {
    expect(slugOf(offer('fal:fal-ai/flux-2-pro'))).toBe('flux.2-pro')
    expect(slugOf(offer('deepinfra:Bria/expand', flat(1), { name: 'Bria/expand' }))).toBe(
      'deepinfra/Bria/expand',
    )
  })

  it('never climbs out of the folder it is written to', () => {
    // An endpoint is text from a provider, and the build makes a folder from it.
    expect(isSafeSlug('fal/fal-ai/flux-2/klein/4b')).toBe(true)
    expect(isSafeSlug('flux.1.1-pro')).toBe(true)
    for (const slug of ['fal/../../etc', 'fal/..', 'fal/./x', 'fal//x', 'fal/a b', 'fal\\x', '']) {
      expect(isSafeSlug(slug), slug).toBe(false)
    }
  })
})

describe('the form for a wrong price', () => {
  it('opens with the route and what the page shows already written in it', () => {
    const url = new URL(correctionUrl(offer('fal:fal-ai/flux-2-pro', flat(30))))
    expect(url.origin + url.pathname).toBe('https://github.com/Navesz/prumo/issues/new')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'price_correction.yml',
      title: '[Price]: fal-ai/flux-2-pro at fal.ai',
      model: 'fal-ai/flux-2-pro',
      current: '$0.03 per image',
    })
  })

  it('writes in fields the form really has', () => {
    const form = readFileSync(
      new URL('../../../.github/ISSUE_TEMPLATE/price_correction.yml', import.meta.url),
      'utf8',
    )
    const fields = [...form.matchAll(/^ {4}id: (\w+)$/gm)].map((m) => m[1])
    const url = new URL(correctionUrl(offer('fal:x', flat(30))))
    for (const field of url.searchParams.keys()) {
      if (field !== 'template' && field !== 'title') expect(fields).toContain(field)
    }
  })
})
