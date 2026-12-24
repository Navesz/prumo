import type { ReactNode } from 'react'
import { useI18n } from './i18n/index.js'
import { LOCALES } from './i18n/locale.js'

/** A plumb bob on its line. It is what "prumo" means. */
export function PlumbBob() {
  return (
    <svg className="bob" viewBox="0 0 14 24" aria-hidden="true">
      <path className="bob-line" d="M7 0v9" />
      <path className="bob-weight" d="M4.5 9h5l2.5 4-5 11-5-11z" />
    </svg>
  )
}

export function Masthead({ home, children }: { home: string; children?: ReactNode }) {
  const { m, locale, setLocale } = useI18n()

  return (
    <header className="masthead">
      <a className="skip" href="#prices">
        {m.site.skip}
      </a>
      <a className="brand" href={home} aria-label={m.site.home}>
        <PlumbBob />
        <strong>Prumo</strong>
      </a>
      <span className="tagline">{m.site.tagline}</span>

      <div className="masthead-end">
        {children}
        <div role="group" aria-label={m.site.language} className="languages">
          {LOCALES.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              lang={id}
              aria-label={name}
              aria-pressed={id === locale}
              onClick={() => setLocale(id)}
            >
              {id.slice(0, 2).toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    </header>
  )
}
