/**
 * The ruler above the table.
 *
 * Prices go from US$ 1 to US$ 300 for a thousand images. On a linear ruler everything
 * under US$ 30 would sit in the first tenth of it, so this one is logarithmic: the same
 * distance is always the same number of times. Two rows with the same length between their
 * marks have the same gap, whatever they cost.
 */
export interface Tick {
  readonly value: number
  /** From 0 to 1. */
  readonly at: number
  /** A power of ten. The narrow ruler has room for these only. */
  readonly major: boolean
}

export interface Scale {
  readonly ticks: readonly Tick[]
  readonly place: (value: number) => number
  /** The other way around, for the reading under the pointer. */
  readonly read: (at: number) => number
}

const STEPS = [1, 2, 5]

/** 1, 2, 5, 10, 20, 50, and so on in both directions. */
function step(index: number): number {
  const decade = Math.floor(index / STEPS.length)
  return STEPS[index - decade * STEPS.length]! * 10 ** decade
}

export function createScale(values: readonly number[]): Scale {
  const positive = values.filter((v) => v > 0)
  const min = positive.length > 0 ? Math.min(...positive) : 1
  const max = positive.length > 0 ? Math.max(...positive) : 100

  // Float noise must not push 5.000000001 to the next mark.
  const slack = 1 + 1e-9
  let first = Math.floor(Math.log10(min)) * STEPS.length
  while (step(first + 1) <= min * slack) first += 1
  let last = first + 1
  while (step(last) * slack < max) last += 1

  const low = Math.log10(step(first))
  const span = Math.log10(step(last)) - low
  const place = (value: number): number =>
    value <= 0 ? 0 : Math.min(1, Math.max(0, (Math.log10(value) - low) / span))

  return {
    place,
    read: (at) => 10 ** (low + at * span),
    ticks: Array.from({ length: last - first + 1 }, (_, i) => {
      const value = step(first + i)
      return { value, at: place(value), major: (first + i) % STEPS.length === 0 }
    }),
  }
}
