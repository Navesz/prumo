import { sql } from 'kysely'
import { isUnpriced, type CollectedModel } from '../collectors/index.js'
import type { Db } from './connection.js'

/**
 * Writing a collected price into the catalogue.
 *
 * Append-only: a price row is never edited. When the number changes, the current
 * row is CLOSED with `effective_to` and a new one opens. That is what turns the
 * table into a history instead of a claim about today — and it is why
 * `preco_snapshot` on a generation can point at a row that will still say, a year
 * from now, what the price was when the money was spent.
 *
 * Runs as the OWNER, on the migration pool. `prumo_app` has SELECT on these
 * tables and nothing else.
 */
/**
 * A formula carries nano-USD as bigint, and `JSON.stringify` refuses bigint
 * outright — so it has to become a decimal string on the way into jsonb and a
 * bigint again on the way out. Doing it here, at the database boundary, is what
 * keeps every layer above this file working in integers.
 */
function formulaToJson(formula: unknown): unknown {
  if (formula === null || formula === undefined) return null
  return JSON.parse(
    JSON.stringify(formula, (_key, value: unknown) =>
      typeof value === 'bigint' ? value.toString(10) : value,
    ),
  )
}

/**
 * The other half. `nano`, and every key ending in `Nano`, holds money and comes back as
 * bigint, at any depth: a price list by size keeps its amounts inside an array.
 */
export function formulaFromJson(stored: unknown): unknown {
  if (stored === null || stored === undefined) return null
  if (Array.isArray(stored)) return stored.map(formulaFromJson)
  if (typeof stored !== 'object') return stored

  return Object.fromEntries(
    Object.entries(stored).map(([key, value]) => [
      key,
      /^nano$|Nano$/.test(key) && typeof value === 'string'
        ? BigInt(value)
        : formulaFromJson(value),
    ]),
  )
}

/**
 * Whether a stored formula and a collected one are the same price.
 *
 * jsonb does not keep the order keys were written in, so comparing the two as text says
 * "different" about the same formula. Every collection would then close the row and open
 * an identical one, and the history would fill with changes that never happened.
 */
export function sameFormula(stored: unknown, collected: unknown): boolean {
  const ordered = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(ordered)
    if (value === null || typeof value !== 'object') return value
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, inner]) => [key, ordered(inner)]),
    )
  }
  return (
    JSON.stringify(ordered(stored ?? null)) === JSON.stringify(ordered(formulaToJson(collected)))
  )
}

export interface CatalogWriteResult {
  readonly models: number
  readonly pricesOpened: number
  readonly pricesClosed: number
  readonly unchanged: number
}

export async function writeCatalog(
  db: Db,
  collected: readonly CollectedModel[],
): Promise<CatalogWriteResult> {
  let models = 0
  let pricesOpened = 0
  let pricesClosed = 0
  let unchanged = 0

  for (const item of collected) {
    const id = `${item.provider}:${item.endpointId}`
    const { price } = item
    const missing = isUnpriced(price) ? price : null

    await db
      .insertInto('model')
      .values({
        id,
        provider: item.provider,
        endpoint_id: item.endpointId,
        name: item.name,
        family: item.family ?? null,
        tasks: item.tasks as string[],
        watermark: item.watermark,
        license: item.license ?? null,
        thumbnail_url: item.thumbnailUrl ?? null,
        description: item.description ?? null,
        last_seen_at: item.collectedAt,
        unpriced_reason: missing?.reason ?? null,
        unpriced_detail: missing?.detail ?? null,
        unpriced_source: missing ? item.source : null,
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          name: item.name,
          family: item.family ?? null,
          tasks: item.tasks as string[],
          watermark: item.watermark,
          license: item.license ?? null,
          thumbnail_url: item.thumbnailUrl ?? null,
          description: item.description ?? null,
          active: true,
          discontinued_at: null,
          last_seen_at: item.collectedAt,
          unpriced_reason: missing?.reason ?? null,
          unpriced_detail: missing?.detail ?? null,
          unpriced_source: missing ? item.source : null,
        }),
      )
      .execute()

    models += 1

    const current = await db
      .selectFrom('price')
      .select(['id', 'basis', 'unit_nano', 'formula', 'mode', 'input_image_nano'])
      .where('model_id', '=', id)
      .where('effective_to', 'is', null)
      .executeTakeFirst()

    if (isUnpriced(price)) {
      // The provider was read today and this price was not there. Leaving yesterday's
      // open would show it as current for thirty more days.
      if (current) {
        await db
          .updateTable('price')
          .set({ effective_to: item.collectedAt })
          .where('id', '=', current.id)
          .execute()
        pricesClosed += 1
      }
      continue
    }

    const same =
      current !== undefined &&
      current.basis === price.basis &&
      current.unit_nano === price.unitNano &&
      current.mode === (price.mode ?? null) &&
      current.input_image_nano === (price.inputImageNano ?? null) &&
      sameFormula(current.formula, price.formula)

    if (same) {
      // The number did not move. Only where and when it was read does — otherwise every
      // collection would open a new row and the history would be noise.
      await db
        .updateTable('price')
        .set({
          collected_at: item.collectedAt,
          source: item.source,
          method: item.method,
          note: price.note ?? null,
        })
        .where('id', '=', current.id)
        .execute()
      unchanged += 1
      continue
    }

    if (current) {
      await db
        .updateTable('price')
        .set({ effective_to: item.collectedAt })
        .where('id', '=', current.id)
        .execute()
      pricesClosed += 1
    }

    await db
      .insertInto('price')
      .values({
        model_id: id,
        effective_from: item.collectedAt,
        basis: price.basis,
        unit_nano: price.unitNano,
        formula: formulaToJson(price.formula) as never,
        tokens_per_image: price.tokensPerImage ?? null,
        mode: price.mode ?? null,
        input_image_nano: price.inputImageNano ?? null,
        source: item.source,
        collected_at: item.collectedAt,
        method: item.method,
        note: price.note ?? null,
      })
      .execute()

    pricesOpened += 1
  }

  return { models, pricesOpened, pricesClosed, unchanged }
}

/**
 * Models a collector stopped reporting.
 *
 * Marked inactive rather than deleted: a generation from last month still points
 * at one, and "this model no longer exists" is a fact a user needs, not a row to
 * make disappear.
 */
export async function markMissing(db: Db, provider: string, seenAt: Date): Promise<number> {
  const result = await db
    .updateTable('model')
    .set({ active: false, discontinued_at: seenAt })
    .where('provider', '=', provider)
    .where('last_seen_at', '<', seenAt)
    .where('active', '=', true)
    .executeTakeFirst()

  return Number(result.numUpdatedRows)
}

/** How many of a provider's models have a price today. */
export async function pricedModels(db: Db, provider: string): Promise<number> {
  const row = await db
    .selectFrom('model')
    .innerJoin('price', (join) =>
      join.onRef('price.model_id', '=', 'model.id').on('price.effective_to', 'is', null),
    )
    .where('model.provider', '=', provider)
    .where('model.active', '=', true)
    .select(({ fn }) => fn.countAll<string>().as('total'))
    .executeTakeFirst()

  return Number(row?.total ?? 0)
}

/** Used by the collector script only; the app role cannot write here. */
export async function catalogCounts(db: Db): Promise<{ models: number; prices: number }> {
  const row = await sql<{ models: string; prices: string }>`
    SELECT (SELECT count(*) FROM model WHERE active) AS models,
           (SELECT count(*) FROM price JOIN model ON model.id = price.model_id
             WHERE price.effective_to IS NULL AND model.active) AS prices
  `.execute(db)

  return { models: Number(row.rows[0]?.models ?? 0), prices: Number(row.rows[0]?.prices ?? 0) }
}
