import { evaluate, parseDocument, providerName, REFERENCE_TARGET } from '@prumo/catalog'
import { renderToStaticMarkup } from 'react-dom/server'
import { en } from '../i18n/en.js'
import { DEFAULTS } from '../price-index/conditions.js'
import { groupOffers, isSafeSlug, jobOf, slugOf } from '../price-index/groups.js'
import { findModel } from '../price-index/model-page.js'
import { exactMoney } from '../price-index/money.js'
import { Site } from './site.js'

/** One file of the site. */
export interface PageFile {
  /** Under the address of the site: `model/flux.1-dev/`, or nothing for the first page. */
  readonly path: string
  readonly title: string
  readonly description: string
  readonly html: string
}

/**
 * Every page of the site as text, for the build script to write.
 *
 * In English and with the default conditions, because one file can only say one thing.
 */
export function* renderPages(json: unknown, base: string): Generator<PageFile> {
  const catalog = parseDocument(json)
  const now = catalog.generatedAt

  const render = (path: string): string =>
    renderToStaticMarkup(
      <Site catalog={catalog} base={base} path={path} search="" locale="en" now={now} />,
    )

  const offers = catalog.models.map((model) => evaluate(model, REFERENCE_TARGET, now))
  const compared = groupOffers(offers.filter((o) => jobOf(o) === 'generate')).filter(
    (group) => group.compared.length > 0,
  )
  const read = new Intl.ListFormat('en').format(catalog.providers.map((p) => providerName(p.id)))

  yield {
    path: '',
    title: `Prumo: ${en.site.tagline}`,
    description: en.site.description(offers.length, read, compared.length),
    html: render(''),
  }

  const slugs = new Set(offers.map(slugOf).filter(isSafeSlug))
  for (const slug of slugs) {
    const group = findModel(catalog, slug, now, DEFAULTS)[0]?.group
    if (!group) continue
    const best = group.compared[0] ?? group.best
    const path = `model/${slug}/`
    yield {
      path,
      title: en.model.title(group.title),
      description: best
        ? en.model.description(
            group.title,
            exactMoney(best.cost.nano, 'en'),
            providerName(best.provider),
          )
        : en.model.descriptionNoPrice(group.title),
      html: render(path),
    }
  }
}
