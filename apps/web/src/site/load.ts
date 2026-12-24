import {
  parseDocument,
  parseHistoryDocument,
  providerName,
  UNREAD_PROVIDERS,
  type Catalog,
} from '@prumo/catalog'
import type { PriceData } from '../price-index/data.js'

/**
 * The public site has no server: its data is two files next to the page. Nothing in this
 * folder may import the API client, and a boundary rule holds it to that. A page that
 * asked `/api` on GitHub Pages would get a 404 from somebody else's site.
 */
export function siteData(catalog: Catalog, base: string): PriceData {
  const files = { catalog: `${base}catalog.json`, history: `${base}history.json` }
  let history: ReturnType<typeof readHistory> | null = null

  return {
    models: catalog.models,
    providers: catalog.providers,
    unread: UNREAD_PROVIDERS.map(({ id }) => providerName(id)),
    // Once for the whole visit, and only on a page that shows it.
    loadHistory: () => (history ??= readHistory(files.history)),
    files,
  }
}

async function readJson(url: string): Promise<unknown> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.json()
}

const readHistory = async (url: string) => parseHistoryDocument(await readJson(url))

export const readCatalog = async (base: string): Promise<Catalog> =>
  parseDocument(await readJson(`${base}catalog.json`))
