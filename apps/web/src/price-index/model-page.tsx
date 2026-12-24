import { evaluate, modelId, providerName, type Offer } from '@prumo/catalog'
import { ArrowLeft } from 'lucide-react'
import { useMemo } from 'react'
import { Rich, useI18n } from '../i18n/index.js'
import { Amount } from './amount.js'
import { ConditionsBar } from './conditions-bar.js'
import {
  conditionsToSearch,
  JOBS,
  SIZES,
  targetOf,
  type Conditions,
  type Job,
} from './conditions.js'
import { usePages, type PriceData } from './data.js'
import { groupOffers, isGap, jobOf, missingReason, slugOf, type Group } from './groups.js'
import { columnDecimals, columnWidth, count, money, times } from './money.js'
import { correctionUrl, OfferLine } from './offer-line.js'
import { PriceHistory } from './price-history.js'
import { usePageState } from './use-page-state.js'
import { useTitle } from './use-title.js'

/** The routes of the model at this address, with the title they share. */
export function findModel(
  data: Pick<PriceData, 'models'>,
  slug: string,
  now: Date,
  conditions: Conditions,
) {
  const target = targetOf(conditions)
  const offers = data.models
    .map((model) => evaluate(model, target, now))
    .filter((offer) => slugOf(offer) === slug)

  return JOBS.flatMap((job): Array<{ job: Job; group: Group }> => {
    const [group] = groupOffers(offers.filter((offer) => jobOf(offer) === job))
    return group ? [{ job, group }] : []
  })
}

export function ModelPage({
  data,
  slug,
  now,
  search,
}: {
  data: PriceData
  slug: string
  now: Date
  search: string
}) {
  const { m, locale } = useI18n()
  const pages = usePages()
  const [state, change] = usePageState(search)
  const { width, height, steps, images } = state

  const jobs = useMemo(
    () => findModel(data, slug, now, { width, height, steps, images }),
    [data, slug, now, width, height, steps, images],
  )
  const first = jobs[0]?.group
  useTitle(first ? m.model.title(first.title) : m.model.unknown)

  const back = (
    <a className="link back" href={pages.index(conditionsToSearch(state))}>
      <ArrowLeft aria-hidden="true" />
      {m.model.back}
    </a>
  )
  if (!first) {
    return (
      <div className="question">
        {back}
        <h1>{m.model.unknown}</h1>
        <p className="answer">{m.model.unknownHint}</p>
      </div>
    )
  }

  const best = first.compared[0] ?? first.best
  const dearest = first.compared.at(-1)
  const amounts = jobs.flatMap(({ group }) =>
    group.offers.flatMap((o) => (o.cost.comparable ? [o.cost.nano * BigInt(images)] : [])),
  )
  const decimals = columnDecimals(amounts)
  const total = (nano: bigint) => money(nano * BigInt(images), decimals, locale)

  return (
    <>
      <header className="question">
        {back}
        <h1>
          {first.title}
          {first.maker && <span className="maker">{first.maker}</span>}
        </h1>
        {best && (
          <p className="answer">
            <Rich
              text={dearest && isGap(first) ? m.model.answer : m.model.answerOne}
              parts={{
                images: m.conditions.imagesValue(count(images, locale), images === 1),
                low: <b>{total(best.cost.nano)}</b>,
                cheap: providerName(best.provider),
                high: dearest && <b>{total(dearest.cost.nano)}</b>,
                dear: dearest && providerName(dearest.provider),
                factor: <b className="answer-factor">{times(first.factor, locale)}</b>,
                providers: new Intl.ListFormat(locale).format(
                  (first.compared.length > 0 ? first.compared : [best]).map((o) =>
                    providerName(o.provider),
                  ),
                ),
              }}
            />
          </p>
        )}
      </header>

      <ConditionsBar conditions={state} onChange={change} />

      {jobs.map(({ job, group }) => (
        <section key={job} className="block">
          <h2>
            {m.model.offers}
            <small>{m.model.jobs[job]}</small>
          </h2>
          <ul className="offers offers-page" style={columnWidth(amounts, decimals, locale)}>
            {group.offers.map((offer) => (
              <OfferLine
                key={modelId(offer)}
                offer={offer}
                conditions={state}
                decimals={decimals}
              />
            ))}
          </ul>
          {group.best && <BySize group={group} conditions={state} now={now} />}
        </section>
      ))}

      {data.loadHistory && first.offers.some((o) => o.price !== null) && (
        <PriceHistory
          offers={jobs.flatMap(({ group }) => group.offers).filter((o) => o.price !== null)}
          conditions={state}
          decimals={decimals}
          load={data.loadHistory}
          now={now}
        />
      )}

      {first.offers[0] && (
        <p className="block">
          <a
            className="link"
            href={correctionUrl(first.offers[0])}
            target="_blank"
            rel="noreferrer noopener"
          >
            {m.offer.correct}
          </a>
        </p>
      )}
    </>
  )
}

/**
 * The same routes at five sizes. This is the table that shows that a price is a formula:
 * one provider can be the cheapest at 1024 and the dearest at 2048.
 */
function BySize({ group, conditions, now }: { group: Group; conditions: Conditions; now: Date }) {
  const { m } = useI18n()
  const images = BigInt(conditions.images)
  const offers = group.offers.filter(
    (o) => o.price !== null && missingReason(o) !== 'billed_per_token',
  )

  const columns = SIZES.map(([width, height]) => {
    const cells = offers.map((offer): Offer => {
      return evaluate(offer, targetOf({ ...conditions, width, height }), now)
    })
    const ranked = cells.flatMap((o) => (o.cost.comparable && o.fresh ? [o.cost.nano] : []))
    const lowest = ranked.length > 1 ? ranked.reduce((a, b) => (b < a ? b : a)) : null
    // When everybody charges the same there is no lowest one to mark.
    const marked = lowest !== null && ranked.some((nano) => nano !== lowest) ? lowest : null
    return { width, height, cells, marked }
  })

  const decimals = columnDecimals(
    columns.flatMap(({ cells }) =>
      cells.flatMap((o) => (o.cost.comparable ? [o.cost.nano * images] : [])),
    ),
  )

  return (
    <div className="by-size">
      <h3>{m.model.bySize}</h3>
      <p className="block-hint">{m.model.bySizeHint}</p>
      <div className="by-size-scroll" tabIndex={0} role="group" aria-label={m.model.bySize}>
        <table>
          <thead>
            <tr>
              <th scope="col">{m.offer.route}</th>
              {columns.map(({ width, height }) => (
                <th
                  key={`${width}x${height}`}
                  scope="col"
                  className={
                    width === conditions.width && height === conditions.height ? 'is-current' : ''
                  }
                >
                  {width} × {height}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {offers.map((offer, row) => (
              <tr key={modelId(offer)}>
                <th scope="row">
                  <span className="offer-where">
                    <span className="offer-provider">{providerName(offer.provider)}</span>
                    <span className="route">{offer.endpoint}</span>
                  </span>
                </th>
                {columns.map(({ width, height, cells, marked }) => {
                  const cost = cells[row]?.cost
                  const lowest = cost?.comparable === true && cost.nano === marked
                  return (
                    <td key={`${width}x${height}`} className={lowest ? 'is-lowest' : ''}>
                      {cost?.comparable ? (
                        <Amount nano={cost.nano * images} decimals={decimals} />
                      ) : (
                        <span className="missing">{m.missing[cost?.code ?? 'not_verified']}</span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
