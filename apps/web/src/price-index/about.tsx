import { evaluate, providerName, REFERENCE_TARGET } from '@prumo/catalog'
import { Rich, useI18n } from '../i18n/index.js'
import { REPOSITORY, type PriceData } from './data.js'
import { countMissing, type Group } from './groups.js'
import { count, day } from './money.js'

/**
 * Below the table: what is missing from it, how it was made, and how to take it away.
 *
 * The first part is there because a table that shows only what was easy to read looks
 * like the whole market.
 */
export function About({ data, groups }: { data: PriceData; groups: readonly Group[] }) {
  const { m, locale } = useI18n()
  const missing = countMissing(groups)
  const total = missing.reduce((sum, [, n]) => sum + n, 0)
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(data.unread)

  return (
    <div className="about">
      <section>
        <h2>{m.about.outside}</h2>
        {total > 0 && (
          <>
            <p>{m.about.outsideCount(count(total, locale))}</p>
            <ul className="tally">
              {missing.map(([reason, n]) => (
                <li key={reason}>
                  <span>{count(n, locale)}</span>
                  {m.missingLong[reason]}
                </li>
              ))}
            </ul>
          </>
        )}
        {data.unread.length > 0 && <p>{m.about.unread(names)}</p>}
      </section>

      <section>
        <h2>{m.about.how}</h2>
        <p>{m.about.howText}</p>
        <p>{m.about.comparable}</p>
        <p>
          <Rich
            text={m.about.contribute}
            parts={{
              report: (
                <a
                  className="link"
                  href={`${REPOSITORY}/issues/new?template=price_correction.yml`}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {m.about.report}
                </a>
              ),
            }}
          />
        </p>
      </section>

      <section>
        <h2>{m.about.readings}</h2>
        <Readings data={data} />
        {data.files && (
          <>
            <h2>{m.about.data}</h2>
            <p>
              <Rich
                text={m.about.dataText}
                parts={{
                  file: (
                    <a className="link" href={data.files.catalog}>
                      catalog.json
                    </a>
                  ),
                  history: (
                    <a className="link" href={data.files.history}>
                      history.json
                    </a>
                  ),
                }}
              />{' '}
              <a className="link" href={`${REPOSITORY}/blob/main/packages/catalog/README.md`}>
                {m.about.format}
              </a>
            </p>
          </>
        )}
      </section>
    </div>
  )
}

/** Who was read and when, and who failed since. */
function Readings({ data }: { data: PriceData }) {
  const { m, locale } = useI18n()

  return (
    <ul className="readings">
      {data.providers.map(({ id, readAt, refused }) => {
        const models = data.models.filter((model) => model.provider === id)
        const priced = models.filter(
          (model) => evaluate(model, REFERENCE_TARGET, model.collectedAt).cost.comparable,
        )
        return (
          <li key={id}>
            <strong>{providerName(id)}</strong>
            <span>{readAt ? day(readAt, locale) : m.about.never}</span>
            <span className="readings-count">
              {m.about.pricedOf(count(priced.length, locale), count(models.length, locale))}
            </span>
            {refused && (
              <span className="remark-warning">{m.about.refused(day(refused.at, locale))}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
