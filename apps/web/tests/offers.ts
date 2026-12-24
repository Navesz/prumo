import { evaluate, type CatalogModel, type Offer, type PriceRecord } from '@prumo/catalog'

/** Rows for the tests of the price pages, built the way the page builds them. */

export const NOW = new Date('2026-12-24T12:00:00Z')
export const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

export function model(
  route: string,
  price: PriceRecord | null,
  more: Partial<CatalogModel> = {},
): CatalogModel {
  const provider = route.split(':')[0] ?? ''
  const endpoint = route.slice(provider.length + 1)
  return {
    provider,
    endpoint,
    name: 'FLUX.2 [pro]',
    tasks: ['text-to-image'],
    watermark: 'unknown',
    license: null,
    price,
    unpriced: price ? null : { reason: 'billed_per_token', detail: 'billed per token' },
    note: null,
    source: `https://example.com/${endpoint}`,
    collectedAt: NOW,
    method: 'api',
    priceSince: null,
    retiresAt: null,
    ...more,
  }
}

/** A flat price per image, in thousandths of a dollar. */
export const flat = (thousandths: number, more: Partial<PriceRecord> = {}): PriceRecord => ({
  basis: 'per_image',
  unitNano: BigInt(Math.round(thousandths * 1_000_000)),
  ...more,
})

export const offer = (
  route: string,
  price: PriceRecord | null = flat(30),
  more: Partial<CatalogModel> = {},
  target = { width: 1024, height: 1024 },
): Offer => evaluate(model(route, price, more), target, NOW)
