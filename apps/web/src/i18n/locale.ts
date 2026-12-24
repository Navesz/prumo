import type { Locale } from '../price-index/money.js'

export const LOCALES: ReadonlyArray<{ readonly id: Locale; readonly name: string }> = [
  { id: 'en', name: 'English' },
  { id: 'pt-BR', name: 'Português' },
]

export const STORAGE_KEY = 'prumo.locale'

/** `pt`, `pt-PT` and `PT-br` are all Portuguese to us. Null is a language nobody wrote. */
export function toLocale(tag: string | null | undefined): Locale | null {
  const language = tag?.toLowerCase().split('-')[0]
  if (language === 'pt') return 'pt-BR'
  return language === 'en' ? 'en' : null
}

/**
 * The address first (`?lang=pt`), then what this person chose before, then the browser's
 * list in its own order, then English.
 */
export function chooseLocale({
  search,
  stored,
  preferred,
}: {
  search: string
  stored: string | null
  preferred: readonly string[]
}): Locale {
  return (
    toLocale(new URLSearchParams(search).get('lang')) ??
    toLocale(stored) ??
    preferred.map(toLocale).find((locale) => locale !== null) ??
    'en'
  )
}
