import {
  PIXELS_PER_MEGAPIXEL,
  type Offer,
  type PriceFormula,
  type PriceRecord,
  type SizeTier,
} from '@prumo/catalog'
import type { Messages } from '../i18n/en.js'
import type { Conditions } from './conditions.js'
import { exactMoney, type Locale } from './money.js'

/**
 * A price written out the way the provider bills it, with the numbers of this size in it.
 *
 *   $0.009 × (1024 × 1024 ÷ 1 MP) × (25 ÷ 25 steps) = $0.009 per image
 *
 * It follows the same branches as `costPerImage`. That one gives the number; this one
 * lets a person work it out again and get the same.
 */
export interface WrittenFormula {
  /** The multiplication, up to the equals sign. */
  readonly expression: string
  /** What one image comes to. Null when the expression already is that. */
  readonly perImage: bigint | null
  /** The provider's list by size, when it has one. */
  readonly tiers: ReadonlyArray<{ readonly text: string; readonly used: boolean }>
}

export function writeFormula(
  offer: Offer,
  conditions: Conditions,
  m: Messages,
  locale: Locale,
): WrittenFormula | null {
  const { price, cost } = offer
  if (!price || !cost.comparable) return null

  const usd = (nano: bigint) => exactMoney(nano, locale)
  const pixels = conditions.width * conditions.height
  const { expression, tiers = [] } = write(price, pixels, cost.assumes.steps, m, locale)
  const input = price.inputImageNano ?? 0n
  const whole = input > 0n ? `${expression} + ${usd(input)} ${m.formula.inputPicture}` : expression

  // "$0.04 per image = $0.04 per image" is not a step anybody has to follow.
  const flat = input === 0n && (price.basis === 'per_image' || price.formula?.kind === 'by_size')
  return { expression: whole, perImage: flat ? null : cost.nano, tiers }
}

type Written = { expression: string; tiers?: WrittenFormula['tiers'] }

function write(
  price: PriceRecord,
  pixels: number,
  steps: number | null,
  m: Messages,
  locale: Locale,
): Written {
  const usd = (nano: bigint) => exactMoney(nano, locale)
  switch (price.basis) {
    case 'per_megapixel':
      return { expression: `${usd(price.unitNano)} × ${megapixels(pixels, m, locale)}` }
    case 'per_step':
      return { expression: `${usd(price.unitNano)} × ${m.formula.steps(steps ?? 1)}` }
    case 'per_output_token':
      return {
        expression: `${usd(price.unitNano)} × ${m.formula.tokens(decimal(price.tokensPerImage ?? 0, locale))}`,
      }
    case 'formula':
      if (price.formula) return writeRule(price.formula, pixels, steps, m, locale)
      break
    case 'per_image':
    case 'per_second':
      break
  }
  return { expression: `${usd(price.unitNano)} ${m.formula.perImage}` }
}

function writeRule(
  formula: PriceFormula,
  pixels: number,
  steps: number | null,
  m: Messages,
  locale: Locale,
): Written {
  const usd = (nano: bigint) => exactMoney(nano, locale)

  switch (formula.kind) {
    case 'linear_in_megapixels_and_steps': {
      const count = steps ?? formula.referenceSteps
      const share =
        formula.referenceSteps === 1
          ? m.formula.steps(count)
          : m.formula.stepsOf(count, formula.referenceSteps)
      return {
        expression: `${usd(formula.baseNano)} × ${megapixels(pixels, m, locale)} × ${share}`,
      }
    }

    case 'first_megapixel_then_rest': {
      const first = `${usd(formula.firstNano)} ${m.formula.firstMegapixel}`
      const extra = Math.max(0, pixels - PIXELS_PER_MEGAPIXEL)
      if (extra === 0) return { expression: first }
      const rest = usd(formula.perExtraMegapixelNano)
      return {
        expression:
          formula.roundedUp === true
            ? `${first} + ${rest} × ${m.formula.megapixels(String(started(extra)))}, ${m.formula.roundedUp}`
            : `${first} + ${rest} × ${megapixels(extra, m, locale)}`,
      }
    }

    case 'started_megapixels':
      return {
        expression: `${usd(formula.perMegapixelNano)} × ${m.formula.megapixels(String(started(pixels)))}, ${m.formula.roundedUp}`,
      }

    case 'by_size': {
      const used = formula.tiers.find((t) => t.upToPixels === null || pixels <= t.upToPixels)
      return {
        expression: `${usd(used?.nano ?? 0n)} ${m.formula.perImage} ${sizeOf(used, formula.tiers, m, locale)}`,
        tiers: formula.tiers.map((tier) => ({
          text: `${usd(tier.nano)} ${sizeOf(tier, formula.tiers, m, locale)}`,
          used: tier === used,
        })),
      }
    }

    case 'multiplied_above_resolution': {
      const base = `${usd(formula.baseNano)} ${m.formula.perImage}`
      const limit = side(formula.abovePixels, locale)
      return {
        expression:
          pixels > formula.abovePixels
            ? `${base} × ${decimal(formula.multiplier, locale)}, ${m.formula.above(limit)}`
            : base,
      }
    }
  }
}

const started = (pixels: number): number => Math.ceil(pixels / PIXELS_PER_MEGAPIXEL)

const decimal = (value: number, locale: Locale): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value)

const megapixels = (pixels: number, m: Messages, locale: Locale): string =>
  m.formula.megapixels(decimal(pixels / PIXELS_PER_MEGAPIXEL, locale))

/** 1048576 is "1024 × 1024" when it is a square, and megapixels when it is not. */
export function side(pixels: number, locale: Locale): string {
  const edge = Math.sqrt(pixels)
  return Number.isInteger(edge)
    ? `${edge} × ${edge}`
    : `${decimal(pixels / PIXELS_PER_MEGAPIXEL, locale)} MP`
}

function sizeOf(
  tier: SizeTier | undefined,
  tiers: readonly SizeTier[],
  m: Messages,
  locale: Locale,
): string {
  if (!tier) return ''
  if (tier.upToPixels !== null) return m.formula.upTo(side(tier.upToPixels, locale))
  const below = tiers[tiers.indexOf(tier) - 1]?.upToPixels
  return below ? m.formula.above(side(below, locale)) : m.formula.anySize
}
