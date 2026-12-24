import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Locale } from '../price-index/money.js'
import { en, type Messages } from './en.js'
import { chooseLocale, STORAGE_KEY } from './locale.js'
import { ptBR } from './pt-BR.js'

const MESSAGES: Readonly<Record<Locale, Messages>> = { en, 'pt-BR': ptBR }

interface I18n {
  readonly locale: Locale
  readonly m: Messages
  readonly setLocale: (locale: Locale) => void
}

const Context = createContext<I18n>({ locale: 'en', m: en, setLocale: () => {} })

export const useI18n = (): I18n => use(Context)

/** Storage throws when the browser blocks it. The choice then lasts for this page only. */
function stored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function remember(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // Blocked storage: nothing to remember it in.
  }
}

/**
 * The language to start in. One that came in the address counts as a choice: the next page
 * is opened without it, and must not go back to another language.
 */
export function browserLocale(): Locale {
  const { search } = window.location
  const locale = chooseLocale({ search, stored: stored(), preferred: navigator.languages })
  if (new URLSearchParams(search).has('lang')) remember(locale)
  // Before the first render, so nothing is ever read out with the wrong voice.
  document.documentElement.lang = locale
  return locale
}

export function I18nProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const [locale, setLocale] = useState(initial)

  useEffect(() => {
    // Screen readers pick the voice, and the browser the hyphenation, from this.
    document.documentElement.lang = locale
  }, [locale])

  const value = useMemo<I18n>(
    () => ({
      locale,
      m: MESSAGES[locale],
      setLocale(next) {
        setLocale(next)
        remember(next)
      },
    }),
    [locale],
  )

  return <Context value={value}>{children}</Context>
}

/** Puts elements in the places a sentence marks with `{name}`. */
export function Rich({
  text,
  parts,
}: {
  text: string
  parts: Readonly<Record<string, ReactNode>>
}) {
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1]
    return <span key={i}>{name === undefined ? piece : parts[name]}</span>
  })
}
