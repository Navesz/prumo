import type { PriceChange, PriceRecord } from '@prumo/catalog'
import { describe, expect, it } from 'vitest'
import { drawSteps, seriesOf } from '../src/price-index/series.js'
import { daysAgo, flat, NOW, offer } from './offers.js'

/** Prices moved here so the line has something to show. Nothing like this is published. */
const change = (days: number, price: PriceRecord | null): PriceChange => ({
  at: daysAgo(days),
  id: 'fal:x',
  price,
  because: price ? null : 'route_gone',
})
const size = { width: 1024, height: 1024 }
const row = offer('fal:x')

describe('the past of a price', () => {
  it('is worked out at the size that is on the screen', () => {
    const perMegapixel: PriceRecord = { basis: 'per_megapixel', unitNano: 5_000_000n }
    const changes = [change(10, perMegapixel)]
    expect(seriesOf(row, changes, size)[0]?.nano).toBe(5_000_000n)
    expect(seriesOf(row, changes, { width: 2048, height: 2048 })[0]?.nano).toBe(20_000_000n)
  })

  it('has no step where only the wording of the price changed', () => {
    const same = [change(10, flat(5)), change(5, { basis: 'per_megapixel', unitNano: 5_000_000n })]
    expect(seriesOf(row, same, size)).toHaveLength(1)
    // At another size the two are different prices, and the step is there.
    expect(seriesOf(row, same, { width: 2048, height: 2048 })).toHaveLength(2)
  })

  it('reads the changes in order, whatever order they came in', () => {
    const points = seriesOf(row, [change(5, flat(8)), change(10, flat(4))], size)
    expect(points.map((p) => p.nano)).toEqual([4_000_000n, 8_000_000n])
  })
})

describe('the line', () => {
  it('holds a price until the day it changed', () => {
    const points = seriesOf(row, [change(10, flat(4)), change(5, flat(8))], size)
    // Flat to the middle, straight up, flat to the end. Never a slope.
    expect(drawSteps(points, NOW)).toEqual({ path: 'M0.00 90.00H50.00V10.00H100.00', end: 10 })
  })

  it('has a hole while there was no price', () => {
    const points = seriesOf(row, [change(10, flat(4)), change(6, null), change(5, flat(4))], size)
    expect(drawSteps(points, NOW).path).toBe('M0.00 50.00H40.00M50.00 50.00H100.00')
  })

  it('ends where the price did', () => {
    const points = seriesOf(row, [change(10, flat(4)), change(5, null)], size)
    expect(drawSteps(points, NOW)).toEqual({ path: 'M0.00 50.00H50.00', end: null })
  })

  it('is only a dot on the first day', () => {
    // There is a price and no past. A line would say somebody watched it stand still.
    expect(drawSteps(seriesOf(row, [change(0, flat(4))], size), NOW)).toEqual({ path: '', end: 50 })
  })
})
