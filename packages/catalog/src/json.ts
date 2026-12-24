import type { PriceBasis, PriceFormula, PriceRecord, SizeTier } from './pricing.js'

/**
 * A price on its way in and out of JSON.
 *
 * JSON has no bigint, and `JSON.stringify` refuses one outright. So every amount is
 * written as the same integer in base 10, as a string, and read back into a bigint here.
 * The database (jsonb), the API and `catalog.json` all go through this file.
 *
 * Reading is strict. A shape this code does not know is an error with the place in it,
 * never a price: `undefined` that reaches the arithmetic comes out as a wrong number, or
 * as a crash in front of somebody who only opened a page.
 */
export class CatalogFormatError extends Error {
  override readonly name = 'CatalogFormatError'
}

export interface PriceJson {
  readonly basis: PriceBasis
  readonly unitNano: string
  readonly formula?: FormulaJson
  readonly tokensPerImage?: number
  readonly mode?: string
  readonly inputImageNano?: string
}

/** The same closed shape, with every amount as a string. */
export type FormulaJson = Stringified<PriceFormula>

type Stringified<T> = T extends bigint
  ? string
  : T extends readonly (infer Item)[]
    ? ReadonlyArray<Stringified<Item>>
    : T extends object
      ? { [Key in keyof T]: Stringified<T[Key]> }
      : T

/** Turns every bigint into a decimal string, at any depth. */
function stringify<T>(value: T): Stringified<T> {
  return JSON.parse(
    JSON.stringify(value, (_key, inner: unknown) =>
      typeof inner === 'bigint' ? inner.toString(10) : inner,
    ),
  ) as Stringified<T>
}

export function formulaToJson(formula: PriceFormula | null | undefined): FormulaJson | null {
  return formula ? stringify(formula) : null
}

export function priceToJson(price: PriceRecord): PriceJson {
  return {
    basis: price.basis,
    unitNano: price.unitNano.toString(10),
    ...(price.formula ? { formula: stringify(price.formula) } : {}),
    ...(price.tokensPerImage === undefined ? {} : { tokensPerImage: price.tokensPerImage }),
    ...(price.mode === undefined ? {} : { mode: price.mode }),
    ...(price.inputImageNano === undefined
      ? {}
      : { inputImageNano: price.inputImageNano.toString(10) }),
  }
}

/**
 * Whether two prices are the same price.
 *
 * jsonb does not keep the order keys were written in, so comparing two as text says
 * "different" about the same formula. Every collection would then record a change that
 * never happened, and the history would fill with them.
 */
export function samePrice(a: PriceRecord | null, b: PriceRecord | null): boolean {
  if (a === null || b === null) return a === b
  return ordered(priceToJson(a)) === ordered(priceToJson(b))
}

export function sameFormula(stored: unknown, collected: PriceFormula | null | undefined): boolean {
  return ordered(stored ?? null) === ordered(formulaToJson(collected))
}

function ordered(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    isRecord(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  )
}

const BASES: ReadonlySet<string> = new Set<PriceBasis>([
  'per_image',
  'per_megapixel',
  'per_step',
  'per_second',
  'per_output_token',
  'formula',
])

export function priceFromJson(value: unknown, where = 'price'): PriceRecord {
  const price = record(value, where)
  if (typeof price['basis'] !== 'string' || !BASES.has(price['basis'])) {
    throw new CatalogFormatError(`${where}.basis is not one this code knows`)
  }
  const basis = price['basis'] as PriceBasis
  const formula = formulaFromJson(price['formula'], `${where}.formula`)
  if ((basis === 'formula') !== (formula !== null)) {
    throw new CatalogFormatError(`${where} needs a formula exactly when its basis is "formula"`)
  }

  return {
    basis,
    unitNano: nano(price['unitNano'], `${where}.unitNano`),
    ...(formula === null ? {} : { formula }),
    ...optional(price, 'tokensPerImage', where, number),
    ...optional(price, 'mode', where, text),
    ...optional(price, 'inputImageNano', where, nano),
  }
}

/** Null when there is none. Money comes back as bigint, inside a price list too. */
export function formulaFromJson(value: unknown, where = 'formula'): PriceFormula | null {
  if (value === null || value === undefined) return null
  const formula = record(value, where)
  const money = (key: string) => nano(formula[key], `${where}.${key}`)
  const count = (key: string) => number(formula[key], `${where}.${key}`)

  switch (formula['kind']) {
    case 'linear_in_megapixels_and_steps':
      return {
        kind: formula['kind'],
        baseNano: money('baseNano'),
        referenceSteps: count('referenceSteps'),
      }
    case 'first_megapixel_then_rest':
      return {
        kind: formula['kind'],
        firstNano: money('firstNano'),
        perExtraMegapixelNano: money('perExtraMegapixelNano'),
        ...optional(formula, 'roundedUp', where, flag),
      }
    case 'started_megapixels':
      return { kind: formula['kind'], perMegapixelNano: money('perMegapixelNano') }
    case 'by_size': {
      const tiers = formula['tiers']
      if (!Array.isArray(tiers) || tiers.length === 0) {
        throw new CatalogFormatError(`${where}.tiers is not a price list`)
      }
      return { kind: formula['kind'], tiers: tiers.map((t, i) => tier(t, `${where}.tiers[${i}]`)) }
    }
    case 'multiplied_above_resolution':
      return {
        kind: formula['kind'],
        baseNano: money('baseNano'),
        abovePixels: count('abovePixels'),
        multiplier: count('multiplier'),
      }
    default:
      throw new CatalogFormatError(`${where}.kind is not one this code knows`)
  }
}

function tier(value: unknown, where: string): SizeTier {
  const t = record(value, where)
  return {
    upToPixels: t['upToPixels'] === null ? null : number(t['upToPixels'], `${where}.upToPixels`),
    ...optional(t, 'fromPixels', where, number),
    nano: nano(t['nano'], `${where}.nano`),
  }
}

// --- reading one value, or saying where it was wrong ----------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function record(value: unknown, where: string): Record<string, unknown> {
  if (!isRecord(value)) throw new CatalogFormatError(`${where} is not an object`)
  return value
}

export function text(value: unknown, where: string): string {
  if (typeof value !== 'string') throw new CatalogFormatError(`${where} is not text`)
  return value
}

export function number(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new CatalogFormatError(`${where} is not a number`)
  }
  return value
}

function flag(value: unknown, where: string): boolean {
  if (typeof value !== 'boolean') throw new CatalogFormatError(`${where} is not true or false`)
  return value
}

export function nano(value: unknown, where: string): bigint {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,18})$/.test(value)) {
    throw new CatalogFormatError(`${where} is not an amount in nano-USD`)
  }
  return BigInt(value)
}

export function date(value: unknown, where: string): Date {
  const read = new Date(typeof value === 'string' ? value : Number.NaN)
  if (Number.isNaN(read.getTime())) throw new CatalogFormatError(`${where} is not a date`)
  return read
}

function optional<Key extends string, T>(
  from: Record<string, unknown>,
  key: Key,
  where: string,
  read: (value: unknown, where: string) => T,
): { [K in Key]?: T } {
  const value = from[key]
  if (value === undefined || value === null) return {}
  return { [key]: read(value, `${where}.${key}`) } as { [K in Key]?: T }
}
