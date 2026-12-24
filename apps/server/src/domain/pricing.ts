/**
 * Turning thirteen different billing schemes into one comparable number.
 *
 * Without this the index is decoration: DeepInfra bills per megapixel scaled by
 * step count, Together bills one model per megapixel and another per image, BFL
 * charges for the first megapixel and adds the rest, and OpenAI and Google bill
 * per output TOKEN. Putting those in the same column without converting them is
 * how a comparison table becomes a lie with a nice layout.
 *
 * Pure: no clock, no I/O, no rounding of anything on its way into storage. The
 * comparable figure is computed for display and for routing, and the formula
 * that produced it stays visible next to it.
 *
 * A figure often rests on a choice the provider left open: how many steps, which
 * quality mode, whether an edit pays for the picture it starts from. Each of
 * those comes back in `assumes`, so a screen can print it beside the number.
 */

export type PriceBasis =
  'per_image' | 'per_megapixel' | 'per_step' | 'per_second' | 'per_output_token' | 'formula'

export interface PriceRecord {
  readonly basis: PriceBasis
  /** Cost of one unit of `basis`, in nano-USD. */
  readonly unitNano: bigint
  /** Only for providers that bill per output token. Absent means not comparable. */
  readonly tokensPerImage?: number | undefined
  readonly formula?: PriceFormula | undefined
  /**
   * The mode this price is for, when the provider charges by quality or speed. It
   * is the cheapest one, in the provider's own word: `TURBO`, `low`.
   */
  readonly mode?: string | undefined
  /**
   * What one input picture of one megapixel adds, on a route that cannot run
   * without one. An edit that pays per megapixel "of input and output" costs twice
   * what its headline rate says.
   */
  readonly inputImageNano?: bigint | undefined
}

/**
 * A CLOSED shape with numeric parameters. Never an expression to interpret.
 *
 * `linear_in_megapixels_and_steps` is DeepInfra's actual scheme:
 * `base x (w/1024) x (h/1024) x (steps/refSteps)`.
 * `first_megapixel_then_rest` is how BFL prices FLUX.
 * `started_megapixels` rounds the size up before multiplying, as fal does.
 * `by_size` is a price list: one price up to 1K, another up to 2K.
 */
export type PriceFormula =
  | {
      readonly kind: 'linear_in_megapixels_and_steps'
      readonly baseNano: bigint
      readonly referenceSteps: number
    }
  | {
      readonly kind: 'first_megapixel_then_rest'
      readonly firstNano: bigint
      readonly perExtraMegapixelNano: bigint
      /** True when the provider says a started megapixel is billed whole. */
      readonly roundedUp?: boolean
    }
  | {
      readonly kind: 'started_megapixels'
      readonly perMegapixelNano: bigint
    }
  | {
      readonly kind: 'by_size'
      /** Smallest first. */
      readonly tiers: readonly SizeTier[]
    }
  | {
      readonly kind: 'multiplied_above_resolution'
      readonly baseNano: bigint
      readonly abovePixels: number
      readonly multiplier: number
    }

export interface SizeTier {
  /** The largest output this price covers. Null means any larger size. */
  readonly upToPixels: number | null
  /** The smallest one, when the provider states a price for a single size and no rule. */
  readonly fromPixels?: number
  readonly nano: bigint
}

/**
 * What a comparison is made against. 1024x1024 is the default reference.
 *
 * `steps` is optional on purpose. One number for every model compares different
 * pictures: FLUX.1 [schnell] is made to run in 4 steps and FLUX.1 [dev] in 25, so a
 * global 25 charges schnell six times over. Left out, each model runs at its own.
 */
export interface Target {
  readonly width: number
  readonly height: number
  readonly steps?: number | undefined
}

export const REFERENCE_TARGET: Target = { width: 1024, height: 1024 }

/** Everything the figure rests on besides the size. */
export interface Assumption {
  /** The step count that was billed. Null when the provider does not bill steps. */
  readonly steps: number | null
  readonly mode: string | null
  /** One input picture of one megapixel is in the figure. */
  readonly inputImage: boolean
}

/** Why there is no figure. A screen groups by this; the sentence beside it is for reading. */
export type NoCostReason =
  /** The provider was read and gives no price for this model. */
  | 'not_published'
  /** There is a price, in words or units that do not turn into one image. */
  | 'published_not_parsed'
  | 'billed_per_token'
  /** Seconds of GPU time, so the cost depends on how long a run takes. */
  | 'billed_by_time'
  /** There is a price, and something about it contradicts it or is missing. */
  | 'not_verified'
  | 'size_not_offered'

export type Comparable =
  | {
      readonly comparable: true
      readonly nano: bigint
      readonly explanation: string
      readonly assumes: Assumption
    }
  | { readonly comparable: false; readonly code: NoCostReason; readonly reason: string }

/** The rule that applies to the output alone, before mode and input picture. */
type OutputCost =
  | {
      readonly comparable: true
      readonly nano: bigint
      readonly explanation: string
      readonly steps?: number
    }
  | Extract<Comparable, { comparable: false }>

/**
 * One megapixel is 1024 x 1024, not a million.
 *
 * fal says so on FLUX.2 [pro] and bills 1920x1080 as 2 megapixels; DeepInfra divides
 * by 1024 twice.
 */
export const PIXELS_PER_MEGAPIXEL = 1_048_576

/** Megapixels x 2^20, kept as an integer so no float touches a price. */
function pixelUnits(target: Target): number {
  return target.width * target.height
}

function startedMegapixels(pixels: number): bigint {
  return BigInt(Math.ceil(pixels / PIXELS_PER_MEGAPIXEL))
}

/**
 * The cost of ONE image at `target`, in nano-USD, or an honest refusal.
 *
 * Refusing is a real outcome and appears on screen as "not comparable". A number
 * we cannot defend is worse than a blank, because the router would act on it.
 */
export function costPerImage(
  price: PriceRecord,
  target: Target = REFERENCE_TARGET,
  /** The model's usual step count, when it is known better than from the price. */
  usualSteps?: number,
): Comparable {
  const output = outputCost(price, target, usualSteps)
  if (!output.comparable) return output

  const input = price.inputImageNano ?? 0n
  const parts = [output.explanation]
  if (price.mode !== undefined) parts.push(`${price.mode}, the cheapest mode`)
  if (input > 0n) parts.push('plus one input picture of 1 MP')

  return {
    comparable: true,
    nano: output.nano + input,
    explanation: parts.join(', '),
    assumes: { steps: output.steps ?? null, mode: price.mode ?? null, inputImage: input > 0n },
  }
}

const STEPS_UNKNOWN = {
  comparable: false,
  code: 'not_verified',
  reason: 'billed per step, and how many steps this model takes is not recorded',
} as const

function outputCost(price: PriceRecord, target: Target, usualSteps?: number): OutputCost {
  const pixels = pixelUnits(target)

  switch (price.basis) {
    case 'per_image':
      return {
        comparable: true,
        nano: price.unitNano,
        explanation: 'flat price per image',
      }

    case 'per_megapixel': {
      // Integer arithmetic throughout: multiply first, divide last.
      const nano = (price.unitNano * BigInt(pixels)) / BigInt(PIXELS_PER_MEGAPIXEL)
      return {
        comparable: true,
        nano,
        explanation: `${target.width}x${target.height} is ${(pixels / PIXELS_PER_MEGAPIXEL).toFixed(2)} MP, billed per megapixel`,
      }
    }

    case 'per_step': {
      const steps = target.steps ?? usualSteps
      if (steps === undefined) return STEPS_UNKNOWN
      return {
        comparable: true,
        nano: price.unitNano * BigInt(steps),
        explanation: `${steps} steps at the per-step price`,
        steps,
      }
    }

    case 'per_output_token': {
      // OpenAI and Google bill images as output TOKENS. Without knowing how many
      // tokens one image costs, this number cannot be compared to a per-image
      // price — and inventing a token count would produce a confident wrong
      // ranking, which is the failure this whole column exists to avoid.
      if (price.tokensPerImage === undefined || price.tokensPerImage <= 0) {
        return {
          comparable: false,
          code: 'billed_per_token',
          reason: 'billed per output token, and the tokens-per-image figure is not recorded yet',
        }
      }
      return {
        comparable: true,
        nano: price.unitNano * BigInt(price.tokensPerImage),
        explanation: `${price.tokensPerImage} output tokens per image`,
      }
    }

    case 'per_second':
      return {
        comparable: false,
        code: 'billed_by_time',
        reason: 'billed per second of output, which is a video price, not an image price',
      }

    case 'formula': {
      if (!price.formula) {
        return {
          comparable: false,
          code: 'not_verified',
          reason: 'declared as a formula but no formula was recorded',
        }
      }
      return evaluate(price.formula, target, pixels, usualSteps)
    }
  }
}

function evaluate(
  formula: PriceFormula,
  target: Target,
  pixels: number,
  usualSteps?: number,
): OutputCost {
  switch (formula.kind) {
    case 'linear_in_megapixels_and_steps': {
      // "x (iters / 25)" quotes the price of a normal run, so 25 is the model's usual
      // count. "x iters" quotes the price of ONE step and says nothing about how many
      // a picture takes: without that figure there is no cost, only a rate.
      const quoted = formula.referenceSteps > 1 ? formula.referenceSteps : undefined
      const steps = target.steps ?? usualSteps ?? quoted
      if (steps === undefined) return STEPS_UNKNOWN

      const nano =
        (formula.baseNano * BigInt(pixels) * BigInt(steps)) /
        (BigInt(PIXELS_PER_MEGAPIXEL) * BigInt(formula.referenceSteps))
      return {
        comparable: true,
        nano,
        explanation: `base x (${target.width}/1024) x (${target.height}/1024) x (${steps}/${formula.referenceSteps})`,
        steps,
      }
    }

    case 'first_megapixel_then_rest': {
      const extra = Math.max(0, pixels - PIXELS_PER_MEGAPIXEL)
      const nano =
        formula.firstNano +
        (formula.roundedUp === true
          ? formula.perExtraMegapixelNano * startedMegapixels(extra)
          : (formula.perExtraMegapixelNano * BigInt(extra)) / BigInt(PIXELS_PER_MEGAPIXEL))
      return {
        comparable: true,
        nano,
        explanation: 'first megapixel at one rate, the rest at another',
      }
    }

    case 'started_megapixels': {
      const count = startedMegapixels(pixels)
      return {
        comparable: true,
        nano: formula.perMegapixelNano * count,
        explanation: `${count} MP, rounded up, billed per megapixel`,
      }
    }

    case 'by_size': {
      const tier = formula.tiers.find((t) => t.upToPixels === null || pixels <= t.upToPixels)
      if (!tier || pixels < (tier.fromPixels ?? 0)) {
        return {
          comparable: false,
          code: 'size_not_offered',
          reason: `this route does not list a price for ${target.width}x${target.height}`,
        }
      }
      return {
        comparable: true,
        nano: tier.nano,
        explanation: `the price for sizes that cover ${target.width}x${target.height}`,
      }
    }

    case 'multiplied_above_resolution': {
      const above = pixels > formula.abovePixels
      const nano = above
        ? (formula.baseNano * BigInt(Math.round(formula.multiplier * 1000))) / 1000n
        : formula.baseNano
      return {
        comparable: true,
        nano,
        explanation: above
          ? `above ${formula.abovePixels} pixels, charged ${formula.multiplier}x`
          : 'standard rate below the higher-resolution threshold',
      }
    }
  }
}

/** How stale a price may be before it stops being offered as "the cheapest route". */
export const MAX_PRICE_AGE_DAYS = 30

export function isFresh(collectedAt: Date, now: Date): boolean {
  const days = (now.getTime() - collectedAt.getTime()) / 86_400_000
  return days <= MAX_PRICE_AGE_DAYS
}
