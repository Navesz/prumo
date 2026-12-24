import type { CatalogModel, PriceChange, ProviderReading } from '@prumo/catalog'
import { createContext, use } from 'react'

/**
 * What the price pages need, wherever it came from.
 *
 * A self-hosted instance asks its API and the public site reads a file. Both hand over
 * the same routes, with the price as it was stated, and everything after that is the same
 * code: the cost at a size is worked out here in the browser, so changing the size asks
 * nobody anything.
 */
export interface PriceData {
  readonly models: readonly CatalogModel[]
  readonly providers: readonly ProviderReading[]
  /** Names of the providers whose prices nobody reads yet. */
  readonly unread: readonly string[]
  /** Null where there is no history to show. */
  readonly loadHistory: (() => Promise<ReadonlyMap<string, readonly PriceChange[]>>) | null
  /** The open files, where they are published. */
  readonly files: { readonly catalog: string; readonly history: string } | null
}

export interface Pages {
  /** The address the site is served under, with a slash at the end. */
  readonly base: string
}

export const PagesContext = createContext<Pages>({ base: '/' })

/** Addresses inside the site. `search` carries the conditions along. */
export function usePages() {
  const { base } = use(PagesContext)
  return {
    index: (search = '') => `${base}${search}`,
    model: (slug: string, search = '') => `${base}model/${slug}/${search}`,
  }
}

export const REPOSITORY = 'https://github.com/Navesz/prumo'
