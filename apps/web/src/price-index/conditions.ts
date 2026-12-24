import type { Target } from '@prumo/catalog'

/**
 * What the numbers on the page are the price of, and which rows are shown.
 *
 * All of it lives in the address, so a comparison can be sent to somebody and opens the
 * same. Only what differs from the default is written: the plain address is the common
 * case, and a long one says that something was changed.
 */

/** One image at a time, in one of three kinds of work. They are never in one ranking. */
export const JOBS = ['generate', 'edit', 'tool'] as const
export type Job = (typeof JOBS)[number]

export const SORTS = ['gap', 'price', 'name'] as const
export type SortColumn = (typeof SORTS)[number]

export interface Conditions {
  readonly width: number
  readonly height: number
  /** Null runs each model at its own count, which is what the providers quote. */
  readonly steps: number | null
  readonly images: number
}

export interface View {
  readonly job: Job
  readonly sort: SortColumn
  /** Against the natural direction of the column. */
  readonly reversed: boolean
  readonly query: string
  readonly provider: string
  readonly unpriced: boolean
}

export type PageState = Conditions & View

export const DEFAULTS: PageState = {
  width: 1024,
  height: 1024,
  steps: null,
  images: 1000,
  job: 'generate',
  sort: 'gap',
  reversed: false,
  query: '',
  provider: '',
  unpriced: false,
}

/** The same limits as the API, so an address that works here works there. */
export const LIMITS = {
  side: { min: 64, max: 8192 },
  steps: { min: 1, max: 200 },
  images: { min: 1, max: 100_000_000 },
} as const

export const SIZES: ReadonlyArray<readonly [width: number, height: number]> = [
  [512, 512],
  [1024, 1024],
  [1536, 1536],
  [2048, 2048],
  [1920, 1080],
]
export const VOLUMES = [1, 1000, 10_000, 100_000] as const

export const targetOf = ({ width, height, steps }: Conditions): Target => ({
  width,
  height,
  ...(steps === null ? {} : { steps }),
})

/** A whole number inside the limits, or null. Never a guess at what was meant. */
export function wholeNumber(
  text: string | null | undefined,
  { min, max }: { readonly min: number; readonly max: number },
): number | null {
  if (!text || !/^\d{1,9}$/.test(text)) return null
  const value = Number(text)
  return value >= min && value <= max ? value : null
}

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | null =>
  values.find((v) => v === value) ?? null

export function parseState(search: string): PageState {
  const params = new URLSearchParams(search)
  const [width, height] = (params.get('size') ?? '')
    .split('x')
    .map((side) => wholeNumber(side, LIMITS.side))
  const size = width && height ? { width, height } : {}

  return {
    ...DEFAULTS,
    ...size,
    steps: wholeNumber(params.get('steps'), LIMITS.steps),
    images: wholeNumber(params.get('images'), LIMITS.images) ?? DEFAULTS.images,
    job: oneOf(JOBS, params.get('job')) ?? DEFAULTS.job,
    sort: oneOf(SORTS, params.get('sort')) ?? DEFAULTS.sort,
    reversed: params.get('order') === 'reversed',
    query: (params.get('q') ?? '').slice(0, 80),
    provider: params.get('provider') ?? '',
    unpriced: params.get('unpriced') === '1',
  }
}

const conditionPairs = (state: Conditions): Array<[string, string | null]> => [
  [
    'size',
    state.width === DEFAULTS.width && state.height === DEFAULTS.height
      ? null
      : `${state.width}x${state.height}`,
  ],
  ['steps', state.steps === null ? null : String(state.steps)],
  ['images', state.images === DEFAULTS.images ? null : String(state.images)],
]

function toSearch(pairs: ReadonlyArray<readonly [string, string | null]>): string {
  const params = new URLSearchParams()
  for (const [key, value] of pairs) if (value !== null) params.set(key, value)
  const text = params.toString()
  return text === '' ? '' : `?${text}`
}

export const stateToSearch = (state: PageState): string =>
  toSearch([
    ...conditionPairs(state),
    ['job', state.job === DEFAULTS.job ? null : state.job],
    ['sort', state.sort === DEFAULTS.sort ? null : state.sort],
    ['order', state.reversed ? 'reversed' : null],
    ['q', state.query.trim() === '' ? null : state.query.trim()],
    ['provider', state.provider === '' ? null : state.provider],
    ['unpriced', state.unpriced ? '1' : null],
  ])

/** What follows a link from the table to a model: the conditions, and not the filters. */
export const conditionsToSearch = (state: Conditions): string => toSearch(conditionPairs(state))
