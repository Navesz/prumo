import { describe, expect, it } from 'vitest'
import {
  columnDecimals,
  day,
  exactMoney,
  money,
  moneyParts,
  shortDay,
  times,
} from '../src/price-index/money.js'
import { createScale } from '../src/price-index/scale.js'

const NBSP = '\u00a0'
const usd = (dollars: number) => BigInt(Math.round(dollars * 1e9))

/**
 * Where nano-USD becomes the number somebody decides with. A mistake here breaks nothing:
 * it is only wrong, with confidence.
 */
describe('a column of prices', () => {
  it('has one number of decimals, so the points line up', () => {
    const amounts = [2, 9, 134.4].map(usd)
    const decimals = columnDecimals(amounts)
    expect(amounts.map((nano) => money(nano, decimals, 'en'))).toEqual([
      '$2.00',
      '$9.00',
      '$134.40',
    ])
  })

  it('takes as many as the smallest price needs', () => {
    // One image: with two decimals, half of the index would cost $0.00.
    const amounts = [0.001, 0.0398, 0.15].map(usd)
    const decimals = columnDecimals(amounts)
    expect(amounts.map((nano) => money(nano, decimals, 'en'))).toEqual([
      '$0.0010',
      '$0.0398',
      '$0.1500',
    ])
  })

  it('drops them when a thousand dollars is the least there is', () => {
    expect(columnDecimals([usd(1000), usd(70_000)])).toBe(0)
    expect(columnDecimals([usd(999), usd(70_000)])).toBe(2)
  })

  it('ignores a free model, and an empty column', () => {
    expect(columnDecimals([0n, usd(5)])).toBe(2)
    expect(columnDecimals([])).toBe(2)
  })
})

describe('money in each language', () => {
  it('uses the decimal mark of the reader', () => {
    // "US$ 0.200" reads as two hundred where the point separates thousands.
    expect(money(usd(1234.5), 2, 'en')).toBe('$1,234.50')
    expect(money(usd(1234.5), 2, 'pt-BR')).toBe(`US$${NBSP}1.234,50`)
  })

  it('comes apart in the three pieces the screen styles, and nothing is lost', () => {
    for (const locale of ['en', 'pt-BR'] as const) {
      for (const dollars of [1234.5, 0.0398, 0]) {
        const { lead, main, tail } = moneyParts(usd(dollars), 4, locale)
        expect(lead + main + tail).toBe(money(usd(dollars), 4, locale))
      }
    }
  })

  it('puts the weight on the digits that say how much it is', () => {
    expect(moneyParts(usd(134.4), 2, 'en')).toEqual({ lead: '$', main: '134', tail: '.40' })
    expect(moneyParts(usd(0.0398), 4, 'en')).toEqual({ lead: '$0.0', main: '398', tail: '' })
    expect(moneyParts(0n, 2, 'en')).toEqual({ lead: '$', main: '0', tail: '.00' })
  })

  it('writes a quoted price with every digit it has', () => {
    expect(exactMoney(39_800_000n, 'en')).toBe('$0.0398')
    expect(exactMoney(1n, 'en')).toBe('$0.000000001')
    expect(exactMoney(2_000_000_000n, 'en')).toBe('$2.00')
  })
})

describe('how many times the price', () => {
  it.each([
    [2.777, '2.8×'],
    [1.04, '1.04×'],
    [12.3, '12×'],
  ])('%s is %s', (factor, text) => expect(times(factor, 'en')).toBe(text))

  it('has a comma in Portuguese', () => expect(times(2.777, 'pt-BR')).toBe('2,8×'))
})

describe('a day', () => {
  it('is the day in the file, wherever it is read', () => {
    // 23:30 in New York and already the 25th in UTC, which is what catalog.json says.
    const late = new Date('2026-12-25T04:30:00Z')
    expect(day(late, 'en')).toBe('Dec 25, 2026')
    expect(day(late, 'pt-BR')).toBe('25/12/2026')
    expect(shortDay(new Date('2027-01-31T15:00:00Z'), 'en')).toBe('Jan 31')
  })
})

describe('the ruler', () => {
  const values = (prices: number[]) => createScale(prices).ticks.map((t) => t.value)

  it('goes from the mark under the lowest price to the one over the highest', () => {
    expect(values([1, 300])).toEqual([1, 2, 5, 10, 20, 50, 100, 200, 500])
    expect(values([3, 70])).toEqual([2, 5, 10, 20, 50, 100])
    expect(values([0.0012, 0.004]).map((v) => Number(v.toPrecision(1)))).toEqual([
      0.001, 0.002, 0.005,
    ])
  })

  it('puts the same ratio at the same distance', () => {
    const { place } = createScale([1, 300])
    expect(place(28) - place(10)).toBeCloseTo(place(2.8) - place(1))
    expect(place(1)).toBe(0)
    expect(place(500)).toBe(1)
  })

  it('reads back what it placed', () => {
    const { place, read } = createScale([1, 300])
    for (const price of [1, 9, 134.4, 500]) expect(read(place(price))).toBeCloseTo(price)
  })

  it('has a length when there is one price, or none', () => {
    expect(values([5]).length).toBeGreaterThan(1)
    expect(values([]).length).toBeGreaterThan(1)
    expect(createScale([5, 0]).place(0)).toBe(0)
  })
})
