import {
  costPerImage,
  identifyModel,
  type Offer,
  type PriceChange,
  type Target,
} from '@prumo/catalog'

/**
 * The past of one route, at the size somebody is looking at now.
 *
 * The history keeps prices as they were stated, so each one is worked out again here. A
 * price that did not change can still have a different cost at another size, and the line
 * moves with the controls like everything else on the page.
 */
export interface Point {
  readonly at: Date
  /** nano-USD for one image, or null from the day the price was gone. */
  readonly nano: bigint | null
}

export function seriesOf(offer: Offer, changes: readonly PriceChange[], target: Target): Point[] {
  const { usualSteps } = identifyModel(offer.name, offer.endpoint)
  const points = [...changes]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ at, price }): Point => {
      const cost = price && costPerImage(price, target, usualSteps)
      return { at, nano: cost?.comparable ? cost.nano : null }
    })
  // A change of wording with the same cost at this size is not a step in the line.
  return points.filter((point, i) => i === 0 || point.nano !== points[i - 1]?.nano)
}

const DAY = 86_400_000

export interface Drawing {
  /** An SVG path in a box of 100 by 100. */
  readonly path: string
  /** Where the line ends, from the top. Null when there is no price today. */
  readonly end: number | null
}

/**
 * A price holds until the day it changes, so the line is made of steps. Joining the two
 * points with a slope would draw prices nobody charged.
 */
export function drawSteps(points: readonly Point[], until: Date): Drawing {
  const known = points.flatMap((p) => (p.nano === null ? [] : [Number(p.nano)]))
  const first = points[0]?.at.getTime() ?? 0
  const width = until.getTime() - first
  const low = Math.min(...known)
  const high = Math.max(...known)

  const x = (at: Date) => ((at.getTime() - first) / width) * 100
  // A flat line in the middle, and never against the edge, where half of it is cut off.
  const y = (nano: bigint) => (high === low ? 50 : 90 - ((Number(nano) - low) / (high - low)) * 80)

  const last = points.at(-1)
  const end = last && last.nano !== null ? y(last.nano) : null
  // On the first day there is a price and no past. A line across the box would say that
  // somebody watched it stand still.
  if (width < DAY) return { path: '', end }

  let path = ''
  let drawing = false
  points.forEach(({ at, nano }, i) => {
    if (nano === null) {
      drawing = false
      return
    }
    const start = x(at).toFixed(2)
    const until = (points[i + 1] ? x(points[i + 1]!.at) : 100).toFixed(2)
    path += `${drawing ? 'V' : `M${start} `}${y(nano).toFixed(2)}H${until}`
    drawing = true
  })

  return { path, end }
}
