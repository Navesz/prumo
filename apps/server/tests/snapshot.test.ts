import {
  historyFromLines,
  historyToLines,
  modelId,
  parseDocument,
  toDocument,
  type Catalog,
} from '@prumo/catalog'
import { describe, expect, it } from 'vitest'
import { takeSnapshot } from '../src/collectors/snapshot.js'
import { recorded } from './recorded-providers.js'

/**
 * The file behind the public page, from the providers' recorded answers.
 */

const DAY_1 = new Date('2026-12-24T05:17:00Z')
const DAY_2 = new Date('2026-12-25T05:17:00Z')

type Fetch = typeof globalThis.fetch
const read = (previous: Catalog | null, fetchImpl: Fetch, at: Date) =>
  takeSnapshot(previous, { fetchImpl, now: () => at })

/** What the next day starts from: the catalogue after a trip through the file. */
const throughTheFile = (catalog: Catalog): Catalog =>
  parseDocument(JSON.parse(JSON.stringify(toDocument(catalog))))

/** The recorded answers, with some of them replaced. */
const except =
  (match: (url: string) => boolean, answer: (url: string) => Response): Fetch =>
  async (input) =>
    match(String(input)) ? answer(String(input)) : recorded(input)

const down = () => new Response('busy', { status: 503 })
const isDeepInfra = (url: string) => /(?:^|\.)deepinfra\.com$/.test(new URL(url).hostname)

const find = (catalog: Catalog, id: string) => catalog.models.find((m) => modelId(m) === id)
const of = (catalog: Catalog, provider: string) =>
  catalog.models.filter((m) => m.provider === provider)

describe('the first reading', () => {
  it('comes back from the file as it went in', async () => {
    const { catalog } = await read(null, recorded, DAY_1)
    expect(catalog.models.length).toBeGreaterThan(200)
    expect(throughTheFile(catalog)).toEqual(catalog)
  })

  it('opens the history with one line per price', async () => {
    const { catalog, changes } = await read(null, recorded, DAY_1)
    expect(changes).toHaveLength(catalog.models.filter((m) => m.price !== null).length)
    expect(historyFromLines(historyToLines(changes))).toEqual(changes)
  })

  it('says what one image costs, on each row and in dollars', async () => {
    const { models } = toDocument((await read(null, recorded, DAY_1)).catalog)
    const schnell = models.find((m) => m.id === 'deepinfra:black-forest-labs/FLUX-1-schnell')
    expect(schnell).toMatchObject({
      model: 'flux.1-schnell',
      price: { formula: { baseNano: '500000', referenceSteps: 1 } },
      usdPerImage: '0.002',
      assumes: { steps: 4 },
      method: 'api',
      collectedAt: DAY_1.toISOString(),
      retiresAt: '2027-01-31T15:00:00.000Z',
    })
  })
})

describe('a day without news', () => {
  it('adds nothing to the history, renews the dates and keeps the day the price began', async () => {
    const first = throughTheFile((await read(null, recorded, DAY_1)).catalog)
    const { catalog, changes } = await read(first, recorded, DAY_2)

    expect(changes).toEqual([])
    expect(find(catalog, 'fal:fal-ai/nano-banana-2')).toMatchObject({
      collectedAt: DAY_2,
      priceSince: DAY_1,
    })
  })
})

describe('a provider that fails', () => {
  it('keeps its last rows with their own dates, and the others move on', async () => {
    const first = throughTheFile((await read(null, recorded, DAY_1)).catalog)
    const { catalog, changes, reports } = await read(first, except(isDeepInfra, down), DAY_2)

    expect(of(catalog, 'deepinfra')).toEqual(of(first, 'deepinfra'))
    expect(of(catalog, 'fal').every((m) => m.collectedAt === DAY_2)).toBe(true)
    expect(changes).toEqual([])
    expect(reports.find((r) => r.provider === 'deepinfra')?.refusedBecause).toBe('HTTP 503')
    expect(catalog.providers.find((p) => p.id === 'deepinfra')).toEqual({
      id: 'deepinfra',
      readAt: DAY_1,
      refused: { at: DAY_2, why: 'HTTP 503' },
    })
  })

  it('is named even when there is nothing from it to show', async () => {
    const { catalog } = await read(null, except(isDeepInfra, down), DAY_1)
    expect(of(catalog, 'deepinfra')).toEqual([])
    expect(catalog.providers.find((p) => p.id === 'deepinfra')).toMatchObject({ readAt: null })
  })

  it('is accepted again on the next good day', async () => {
    const first = throughTheFile((await read(null, recorded, DAY_1)).catalog)
    const second = throughTheFile((await read(first, except(isDeepInfra, down), DAY_1)).catalog)
    const { catalog } = await read(second, recorded, DAY_2)
    expect(catalog.providers.every((p) => p.refused === null)).toBe(true)
  })

  it('that rewrote its pages is refused, and loses no price', async () => {
    const first = throughTheFile((await read(null, recorded, DAY_1)).catalog)
    const reworded: Fetch = async (input) => {
      const answer = await recorded(input)
      if (!String(input).startsWith('https://fal.ai/api/')) return answer
      const body = (await answer.json()) as { items: object[] }
      const items = body.items.map((item) => ({ ...item, pricingInfoOverride: 'Ask us.' }))
      return new Response(JSON.stringify({ ...body, items }))
    }
    const { catalog, changes, reports } = await read(first, reworded, DAY_2)

    expect(of(catalog, 'fal')).toEqual(of(first, 'fal'))
    expect(changes).toEqual([])
    expect(reports[0]?.refusedBecause).toMatch(/^only 0 models have a price/)
  })
})

describe('a price that changes', () => {
  /** DeepInfra's list, with one field of one model replaced. */
  const list = (edit: (models: Array<Record<string, unknown>>) => Array<Record<string, unknown>>) =>
    (async (input) => {
      const answer = await recorded(input)
      if (!String(input).endsWith('/models/list')) return answer
      return new Response(
        JSON.stringify(edit((await answer.json()) as Array<Record<string, unknown>>)),
      )
    }) satisfies Fetch
  const dev = 'black-forest-labs/FLUX-1-dev'

  it('adds one line, and a new beginning', async () => {
    const first = throughTheFile((await read(null, recorded, DAY_1)).catalog)
    const dearer = list((models) =>
      models.map((m) =>
        m['model_name'] === dev
          ? { ...m, pricing: { ...(m['pricing'] as object), cents_per_image_unit: 1.2 } }
          : m,
      ),
    )
    const { catalog, changes } = await read(first, dearer, DAY_2)

    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({ id: `deepinfra:${dev}`, at: DAY_2, because: null })
    expect(changes[0]?.price?.unitNano).toBe(12_000_000n)
    expect(find(catalog, `deepinfra:${dev}`)?.priceSince).toEqual(DAY_2)
  })

  it('closes the line of a route that is gone, and drops the row', async () => {
    const first = throughTheFile((await read(null, recorded, DAY_1)).catalog)
    const without = list((models) => models.filter((m) => m['model_name'] !== dev))
    const { catalog, changes } = await read(first, without, DAY_2)

    expect(find(catalog, `deepinfra:${dev}`)).toBeUndefined()
    expect(changes).toEqual([
      { id: `deepinfra:${dev}`, at: DAY_2, price: null, because: 'route_gone' },
    ])
  })

  it('drops nothing when one page did not answer', async () => {
    const first = throughTheFile((await read(null, recorded, DAY_1)).catalog)
    const partial = except((url) => url.endsWith('/fal-ai/sana/llms.txt'), down)
    const { catalog, changes } = await read(first, partial, DAY_2)

    expect(find(catalog, 'fal:fal-ai/sana')).toEqual(find(first, 'fal:fal-ai/sana'))
    expect(catalog.models).toHaveLength(first.models.length)
    expect(changes).toEqual([])
  })
})
