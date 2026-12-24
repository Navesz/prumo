import { costPerImage, type PriceRecord } from '@prumo/catalog'
import { describe, expect, it } from 'vitest'
import { en } from '../src/i18n/en.js'
import { ptBR } from '../src/i18n/pt-BR.js'
import { DEFAULTS } from '../src/price-index/conditions.js'
import { writeFormula } from '../src/price-index/formula.js'
import { exactMoney } from '../src/price-index/money.js'
import { offer } from './offers.js'

const at = (price: PriceRecord, width: number, height = width, name = 'FLUX.1 [dev]') => {
  const conditions = { ...DEFAULTS, width, height }
  const row = offer('fal:x', price, { name }, { width, height })
  return writeFormula(row, conditions, en, 'en')
}
const rule = (formula: NonNullable<PriceRecord['formula']>): PriceRecord => ({
  basis: 'formula',
  unitNano: 0n,
  formula,
})

const steps = rule({
  kind: 'linear_in_megapixels_and_steps',
  baseNano: 9_000_000n,
  referenceSteps: 25,
})
const first = {
  kind: 'first_megapixel_then_rest',
  firstNano: 30_000_000n,
  perExtraMegapixelNano: 15_000_000n,
} as const
const list = rule({
  kind: 'by_size',
  tiers: [
    { upToPixels: 1536 ** 2, nano: 23_000_000n },
    { upToPixels: 2048 ** 2, nano: 40_250_000n },
    { upToPixels: null, nano: 90_850_000n },
  ],
})

describe('a price written out', () => {
  it.each([
    [
      'a flat price',
      { basis: 'per_image', unitNano: 40_000_000n } as const,
      1024,
      '$0.04 per image',
    ],
    [
      'a price per megapixel',
      { basis: 'per_megapixel', unitNano: 3_000_000n } as const,
      1536,
      '$0.003 × 2.25 MP',
    ],
    ['megapixels and steps', steps, 2048, '$0.009 × 4 MP × (25 ÷ 25 steps)'],
    ['the first megapixel', rule(first), 1024, '$0.03 for the first MP'],
    ['the first and the rest', rule(first), 1536, '$0.03 for the first MP + $0.015 × 1.25 MP'],
    [
      'the rest rounded up',
      rule({ ...first, roundedUp: true }),
      1536,
      '$0.03 for the first MP + $0.015 × 2 MP, rounded up',
    ],
    [
      'megapixels rounded up',
      rule({ kind: 'started_megapixels', perMegapixelNano: 25_000_000n }),
      1536,
      '$0.025 × 3 MP, rounded up',
    ],
    ['a list by size', list, 1920, '$0.04025 per image up to 2048 × 2048'],
  ])('%s', (_name, price, side, expression) => {
    expect(at(price, side)?.expression).toBe(expression)
  })

  it('counts the picture that goes in', () => {
    const edit = { basis: 'per_image', unitNano: 30_000_000n, inputImageNano: 3_000_000n } as const
    expect(at(edit, 1024)).toMatchObject({
      expression: '$0.03 per image + $0.003 for the picture you send',
      perImage: 33_000_000n,
    })
  })

  it('shows the whole list, with the line in use marked', () => {
    expect(at(list, 1024)?.tiers).toEqual([
      { text: '$0.023 up to 1536 × 1536', used: true },
      { text: '$0.04025 up to 2048 × 2048', used: false },
      { text: '$0.09085 above 2048 × 2048', used: false },
    ])
  })

  it('ends in the number the arithmetic gives, at any size', () => {
    // Two pieces of code follow the same rule. If one is changed alone, this fails.
    for (const price of [steps, rule(first), rule({ ...first, roundedUp: true }), list]) {
      for (const [width, height] of [
        [512, 512],
        [1024, 1024],
        [1920, 1080],
        [2048, 2048],
      ] as const) {
        const cost = costPerImage(price, { width, height })
        const written = at(price, width, height)
        if (!cost.comparable) throw new Error('every one of these has a cost')
        // A price list is one lookup, so there is nothing after an equals sign.
        if (price !== list) expect(written?.perImage).toBe(cost.nano)

        // Works out what is on the screen: "$0.03 for the first MP + $0.015 × 1.25 MP".
        const shown = (written?.expression ?? '')
          .replace(/, rounded up| for the first MP| per image (?:up to|above) .*$/g, '')
          .replace(/ steps| MP/g, '')
          .replace(/\$/g, '')
        const worked = shown.split(' + ').reduce(
          (sum, part) =>
            sum +
            part.split(' × ').reduce((product, factor) => {
              const [over, under = '1'] = factor.replace(/[()]/g, '').split(' ÷ ')
              return (product * Number(over)) / Number(under)
            }, 1),
          0,
        )
        expect(worked).toBeCloseTo(Number(cost.nano) / 1e9, 3)
      }
    }
  })

  it('is written in Portuguese with the same numbers', () => {
    const row = offer('fal:x', steps, { name: 'FLUX.1 [dev]' })
    expect(writeFormula(row, DEFAULTS, ptBR, 'pt-BR')?.expression).toBe(
      `${exactMoney(9_000_000n, 'pt-BR')} × 1 MP × (25 ÷ 25 passos)`,
    )
  })
})
