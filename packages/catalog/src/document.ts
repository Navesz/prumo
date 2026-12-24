import {
  CatalogFormatError,
  date,
  number,
  priceFromJson,
  priceToJson,
  record,
  text,
  type PriceJson,
} from './json.js'
import {
  evaluate,
  modelId,
  type CatalogModel,
  type CollectionMethod,
  type UnpricedReason,
} from './offer.js'
import { REFERENCE_TARGET, type Assumption } from './pricing.js'
import { providerName, READ_PROVIDERS, UNREAD_PROVIDERS } from './providers.js'

/**
 * `catalog.json`: the whole index in one file, for people and programs outside this
 * repository. The format is described in packages/catalog/README.md.
 *
 * Each row carries the price as the provider states it, with its page, its date and how
 * it was read. What one 1024x1024 image costs is there too, already worked out, because
 * most readers want that number and not a formula to implement. It is derived: reading
 * the file back ignores it and works it out again.
 */
export const SCHEMA_VERSION = 1

/** What came out of the last visit to one provider. */
export interface ProviderReading {
  readonly id: string
  /** The last reading that was accepted. Null when there has never been one. */
  readonly readAt: Date | null
  /**
   * Set when a later reading failed or lost too many prices, and was thrown away. The
   * rows of this provider are then the last good ones, with their own dates.
   */
  readonly refused: { readonly at: Date; readonly why: string } | null
}

export interface Catalog {
  readonly generatedAt: Date
  readonly providers: readonly ProviderReading[]
  readonly models: readonly CatalogModel[]
}

export interface CatalogDocument {
  readonly schemaVersion: typeof SCHEMA_VERSION
  readonly generatedAt: string
  readonly license: 'CC-BY-4.0'
  readonly attribution: string
  readonly documentation: string
  /** What `usdPerImage` is the price of. */
  readonly reference: { readonly width: number; readonly height: number; readonly images: 1 }
  readonly providers: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly url: string
    readonly models: number
    /** The ones with a `usdPerImage`. */
    readonly priced: number
    readonly readAt: string | null
    readonly refused: { readonly at: string; readonly why: string } | null
  }>
  /** Providers of image models that nothing here reads yet. */
  readonly notRead: ReadonlyArray<{ readonly id: string; readonly name: string }>
  readonly models: readonly ModelJson[]
}

export interface ModelJson {
  readonly id: string
  readonly provider: string
  readonly endpoint: string
  readonly name: string
  /** Equal in two rows only when they are the same model. Null when it was not recognised. */
  readonly model: string | null
  readonly modelName: string | null
  readonly maker: string | null
  readonly tasks: readonly string[]
  readonly watermark: CatalogModel['watermark']
  readonly license: string | null
  readonly price: PriceJson | null
  readonly usdPerImage: string | null
  readonly assumes: Assumption | null
  readonly unpriced: { readonly reason: UnpricedReason; readonly detail: string } | null
  readonly note: string | null
  readonly source: string | null
  readonly method: CollectionMethod | null
  readonly collectedAt: string
  readonly priceSince: string | null
  readonly retiresAt: string | null
}

/** 9000000 nano-USD is "0.009". Exact, with no zeros after the last digit. */
export function nanoToUsd(nano: bigint): string {
  const whole = nano / 1_000_000_000n
  const rest = (nano % 1_000_000_000n).toString().padStart(9, '0').replace(/0+$/, '')
  return rest === '' ? whole.toString() : `${whole}.${rest}`
}

const iso = (when: Date | null): string | null => when?.toISOString() ?? null

export function toDocument(catalog: Catalog): CatalogDocument {
  const rows = catalog.models.map((model) => toModelJson(model, catalog.generatedAt))

  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: catalog.generatedAt.toISOString(),
    license: 'CC-BY-4.0',
    attribution:
      'Price and model data from Prumo (https://github.com/Navesz/prumo), licensed CC BY 4.0.',
    documentation: 'https://github.com/Navesz/prumo/blob/main/packages/catalog/README.md',
    reference: { width: REFERENCE_TARGET.width, height: REFERENCE_TARGET.height, images: 1 },
    providers: catalog.providers.map((reading) => {
      const models = rows.filter((row) => row.provider === reading.id)
      return {
        id: reading.id,
        name: providerName(reading.id),
        url: READ_PROVIDERS.find((p) => p.id === reading.id)?.url ?? '',
        models: models.length,
        priced: models.filter((row) => row.usdPerImage !== null).length,
        readAt: iso(reading.readAt),
        refused: reading.refused && {
          at: reading.refused.at.toISOString(),
          why: reading.refused.why,
        },
      }
    }),
    notRead: UNREAD_PROVIDERS.map(({ id, name }) => ({ id, name })),
    models: rows,
  }
}

function toModelJson(model: CatalogModel, now: Date): ModelJson {
  const { identity, cost } = evaluate(model, REFERENCE_TARGET, now)
  const known = identity.matchedBy === 'known-family'

  return {
    id: modelId(model),
    provider: model.provider,
    endpoint: model.endpoint,
    name: model.name,
    model: known ? identity.key : null,
    modelName: known ? identity.label : null,
    maker: identity.maker,
    tasks: model.tasks,
    watermark: model.watermark,
    license: model.license,
    price: model.price && priceToJson(model.price),
    usdPerImage: cost.comparable ? nanoToUsd(cost.nano) : null,
    assumes: cost.comparable ? cost.assumes : null,
    unpriced: model.unpriced,
    note: model.note,
    source: model.source,
    method: model.method,
    collectedAt: model.collectedAt.toISOString(),
    priceSince: iso(model.priceSince),
    retiresAt: iso(model.retiresAt),
  }
}

// --- reading it back ------------------------------------------------------------------

const REASONS: ReadonlySet<string> = new Set<UnpricedReason>([
  'not_published',
  'published_not_parsed',
  'billed_per_token',
  'billed_by_time',
  'not_verified',
])
const METHODS: ReadonlySet<string> = new Set<CollectionMethod>([
  'doc',
  'api',
  'measured',
  'estimated',
])
const WATERMARKS: ReadonlySet<string> = new Set<CatalogModel['watermark']>([
  'synthid',
  'none',
  'unknown',
])

function oneOf<T extends string>(values: ReadonlySet<string>, value: unknown, where: string): T {
  if (typeof value !== 'string' || !values.has(value)) {
    throw new CatalogFormatError(`${where} is not a value this code knows`)
  }
  return value as T
}

const orNull = <T>(value: unknown, read: (value: unknown) => T): T | null =>
  value === null || value === undefined ? null : read(value)

function list<T>(value: unknown, where: string, read: (item: unknown, where: string) => T): T[] {
  if (!Array.isArray(value)) throw new CatalogFormatError(`${where} is not a list`)
  return value.map((item, i) => read(item, `${where}[${i}]`))
}

/** The other half of `toDocument`. Throws with the place in the file that is wrong. */
export function parseDocument(json: unknown): Catalog {
  const document = record(json, 'catalog')
  if (number(document['schemaVersion'], 'schemaVersion') !== SCHEMA_VERSION) {
    throw new CatalogFormatError(`schemaVersion ${String(document['schemaVersion'])} is not read`)
  }

  return {
    generatedAt: date(document['generatedAt'], 'generatedAt'),
    providers: list(document['providers'], 'providers', (item, where) => {
      const provider = record(item, where)
      return {
        id: text(provider['id'], `${where}.id`),
        readAt: orNull(provider['readAt'], (value) => date(value, `${where}.readAt`)),
        refused: orNull(provider['refused'], (value) => {
          const refused = record(value, `${where}.refused`)
          return {
            at: date(refused['at'], `${where}.refused.at`),
            why: text(refused['why'], `${where}.refused.why`),
          }
        }),
      }
    }),
    models: list(document['models'], 'models', parseModel),
  }
}

function parseModel(item: unknown, where: string): CatalogModel {
  const model = record(item, where)
  const optionalText = (key: string) => orNull(model[key], (v) => text(v, `${where}.${key}`))
  const optionalDate = (key: string) => orNull(model[key], (v) => date(v, `${where}.${key}`))

  const price = orNull(model['price'], (value) => priceFromJson(value, `${where}.price`))
  const unpriced = orNull(model['unpriced'], (value) => {
    const missing = record(value, `${where}.unpriced`)
    return {
      reason: oneOf<UnpricedReason>(REASONS, missing['reason'], `${where}.unpriced.reason`),
      detail: text(missing['detail'], `${where}.unpriced.detail`),
    }
  })
  // A row with neither would be shown as a blank cell, and a blank reads as "free".
  if ((price === null) === (unpriced === null)) {
    throw new CatalogFormatError(`${where} needs a price or a reason, and only one of them`)
  }

  return {
    provider: text(model['provider'], `${where}.provider`),
    endpoint: text(model['endpoint'], `${where}.endpoint`),
    name: text(model['name'], `${where}.name`),
    tasks: list(model['tasks'], `${where}.tasks`, text),
    watermark: oneOf(WATERMARKS, model['watermark'], `${where}.watermark`),
    license: optionalText('license'),
    price,
    unpriced,
    note: optionalText('note'),
    source: optionalText('source'),
    method: orNull(model['method'], (v) => oneOf<CollectionMethod>(METHODS, v, `${where}.method`)),
    collectedAt: date(model['collectedAt'], `${where}.collectedAt`),
    priceSince: optionalDate('priceSince'),
    retiresAt: optionalDate('retiresAt'),
  }
}
