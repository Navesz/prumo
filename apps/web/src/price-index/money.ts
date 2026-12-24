import { nanoToUsd } from '@prumo/catalog'
import type { CSSProperties } from 'react'

/**
 * Money on the screen. Every amount arrives as an integer in nano-USD and is turned into
 * text here, by `Intl`, from an exact decimal: no float in between.
 */
export type Locale = 'en' | 'pt-BR'

type Decimal = `${number}`
const exact = (nano: bigint): Decimal => nanoToUsd(nano) as Decimal

const formatters = new Map<string, Intl.NumberFormat>()

function usd(locale: Locale, fewest: number, most: number): Intl.NumberFormat {
  const key = `${locale} ${fewest} ${most}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: fewest,
      maximumFractionDigits: most,
    })
    formatters.set(key, formatter)
  }
  return formatter
}

/**
 * How many decimals a whole column gets.
 *
 * One number for the column and not one per row: that is what puts every decimal point on
 * the same vertical line. The smallest amount decides, because it is the one that would
 * be rounded to nothing.
 */
export function columnDecimals(amounts: readonly bigint[]): number {
  const smallest = amounts.reduce<bigint | null>(
    (min, nano) => (nano > 0n && (min === null || nano < min) ? nano : min),
    null,
  )
  if (smallest === null) return 2
  const value = Number(smallest) / 1e9
  if (value >= 1000) return 0
  return Math.min(6, Math.max(2, Math.ceil(-Math.log10(value)) + 1))
}

export interface MoneyParts {
  readonly lead: string
  readonly main: string
  readonly tail: string
}

/**
 * In three parts, so the digits that say how much it is can be the bright ones: the
 * dollars of `$134.40`, and the `398` of `$0.0398`, where the dollars say nothing.
 */
export function moneyParts(nano: bigint, decimals: number, locale: Locale): MoneyParts {
  const parts = usd(locale, decimals, decimals).formatToParts(exact(nano))
  const text = (...types: readonly string[]) =>
    parts
      .filter((p) => types.includes(p.type))
      .map((p) => p.value)
      .join('')

  // Portuguese writes "US$ 5", with a space that is neither a digit nor the currency.
  const sign = text('currency', 'literal')
  const whole = text('integer', 'group')
  const fraction = text('decimal', 'fraction')
  if (whole !== '0' || nano === 0n) return { lead: sign, main: whole, tail: fraction }

  const [, zeros = '', digits = ''] = /^(\D0*)(.*)$/.exec(fraction) ?? []
  return { lead: `${sign}0${zeros}`, main: digits, tail: '' }
}

/**
 * The width of a column of amounts, as a length for CSS: the longest one in it. A digit
 * of Plex Sans is 0.6 of the font size. `$2.00` and `US$ 2.000,00` do not fit the same
 * column, and one that is too narrow pushes the decimal points out of line.
 */
export function columnWidth(
  amounts: readonly bigint[],
  decimals: number,
  locale: Locale,
): CSSProperties {
  const longest = Math.max(0, ...amounts.map((nano) => money(nano, decimals, locale).length))
  return { '--amount': `${Math.max(6, longest * 0.6).toFixed(1)}rem` } as CSSProperties
}

export const money = (nano: bigint, decimals: number, locale: Locale): string =>
  usd(locale, decimals, decimals).format(exact(nano))

/** As many decimals as the amount has, and two at least. For a price that is quoted. */
export const exactMoney = (nano: bigint, locale: Locale): string =>
  usd(locale, 2, 9).format(exact(nano))

/** A mark on the ruler, or the reading under the pointer. Never a price somebody states. */
export function roundMoney(value: number, locale: Locale): string {
  const decimals = value >= 10 ? 0 : value >= 1 ? 1 : Math.ceil(-Math.log10(value)) + 1
  return usd(locale, 0, decimals).format(value)
}

/** 2.78 is "2.8×", 1.04 keeps the digit that says it is not the same, and 12.3 is "12×". */
export function times(factor: number, locale: Locale): string {
  const digits = factor < 1.1 ? 2 : factor < 10 ? 1 : 0
  return `${new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(factor)}×`
}

export const count = (value: number, locale: Locale): string =>
  new Intl.NumberFormat(locale).format(value)

/**
 * The day in UTC, because that is the day in `catalog.json`. In local time the same
 * reading would have one date in Lisbon and another in São Paulo.
 */
export const day = (when: Date, locale: Locale): string =>
  new Intl.DateTimeFormat(locale, { ...DAY[locale], year: 'numeric', timeZone: 'UTC' }).format(when)

/** Without the year, for a day that is always about to come. */
export const shortDay = (when: Date, locale: Locale): string =>
  new Intl.DateTimeFormat(locale, { ...DAY[locale], timeZone: 'UTC' }).format(when)

/** 01/02 is two different days in two countries that speak English, so there it is "Feb 1". */
const DAY = {
  en: { day: 'numeric', month: 'short' },
  'pt-BR': { day: '2-digit', month: '2-digit' },
} as const satisfies Record<Locale, Intl.DateTimeFormatOptions>
