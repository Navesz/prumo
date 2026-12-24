import { useMemo } from 'react'
import type { Catalog } from '@prumo/catalog'
import { I18nProvider, useI18n } from '../i18n/index.js'
import { Masthead } from '../masthead.js'
import { PagesContext, REPOSITORY } from '../price-index/data.js'
import { ModelPage } from '../price-index/model-page.js'
import type { Locale } from '../price-index/money.js'
import { day } from '../price-index/money.js'
import { PriceIndex } from '../price-index/price-index.js'
import { slugIn } from '../price-index/slug.js'
import { siteData } from './load.js'

export interface SiteProps {
  readonly catalog: Catalog
  readonly base: string
  /** The part of the address after `base`. */
  readonly path: string
  readonly search: string
  readonly locale: Locale
  readonly now: Date
}

/**
 * The whole public site. The build renders it into files with the numbers of the day, and
 * the browser renders the same thing again with the controls working.
 */
export function Site({ catalog, base, path, search, locale, now }: SiteProps) {
  const data = useMemo(() => siteData(catalog, base), [catalog, base])
  const slug = slugIn(path)

  return (
    <I18nProvider initial={locale}>
      <PagesContext value={{ base }}>
        <div className="page">
          <Masthead home={base}>
            <ReadOn at={catalog.generatedAt} />
            <a className="masthead-link" href={`${base}catalog.json`}>
              catalog.json
            </a>
            <a className="masthead-link" href={REPOSITORY}>
              GitHub
            </a>
          </Masthead>
          <main>
            {slug === null ? (
              <PriceIndex data={data} now={now} search={search} />
            ) : (
              <ModelPage data={data} slug={slug} now={now} search={search} />
            )}
          </main>
        </div>
      </PagesContext>
    </I18nProvider>
  )
}

function ReadOn({ at }: { at: Date }) {
  const { m, locale } = useI18n()
  return <span className="masthead-note">{m.site.readOn(day(at, locale))}</span>
}
