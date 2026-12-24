import { evaluate, providerName } from '@prumo/catalog'
import { Search } from 'lucide-react'
import { useMemo } from 'react'
import { Rich, useI18n } from '../i18n/index.js'
import { About } from './about.js'
import { ConditionsBar } from './conditions-bar.js'
import {
  conditionsToSearch,
  DEFAULTS,
  JOBS,
  targetOf,
  type Job,
  type PageState,
} from './conditions.js'
import { usePages, type PriceData } from './data.js'
import { filterGroups, groupOffers, isGap, jobOf, sortGroups, type Group } from './groups.js'
import { count, day, money, times } from './money.js'
import { decimalsFor, PriceTable, SortMenu } from './price-table.js'
import { createScale } from './scale.js'
import { usePageState } from './use-page-state.js'
import { useTitle } from './use-title.js'

export function PriceIndex({
  data,
  now,
  search,
}: {
  data: PriceData
  now: Date
  /** The address, for the first render. After that it follows the controls. */
  search: string
}) {
  const { m, locale } = useI18n()
  const [state, change] = usePageState(search)
  useTitle(`Prumo: ${m.site.tagline}`)
  const { width, height, steps, images, job } = state

  const byJob = useMemo(() => {
    const target = targetOf({ width, height, steps, images })
    const offers = data.models.map((model) => evaluate(model, target, now))
    return Object.fromEntries(
      JOBS.map((job) => [job, groupOffers(offers.filter((offer) => jobOf(offer) === job))]),
    ) as Record<Job, Group[]>
  }, [data.models, now, width, height, steps, images])

  const groups = byJob[job]
  const visible = useMemo(() => sortGroups(filterGroups(groups, state), state), [groups, state])

  // From every row of this job and not from the visible ones: the ruler must not move
  // while somebody types in the search field.
  const scale = useMemo(
    () =>
      createScale(
        groups
          .flatMap((g) => [g.best, g.compared.at(-1)])
          .flatMap((offer) => (offer ? [(Number(offer.cost.nano) / 1e9) * images] : [])),
      ),
    [groups, images],
  )

  const unpriced = groups.filter((g) => g.best === null).length
  const filtered = state.query !== '' || state.provider !== ''
  const size = `${width} × ${height}`

  return (
    <>
      <header className="question">
        <h1>{m.title(count(images, locale), size, images === 1)}</h1>
        <Answer groups={groups} state={state} providers={data.providers} />
      </header>

      <ConditionsBar conditions={state} onChange={change} />

      <section id="prices" aria-label={m.filters.label} className="filters">
        <div role="radiogroup" aria-label={m.conditions.job} className="jobs">
          {JOBS.map((option) => (
            <label key={option} className="option option-job">
              <input
                type="radio"
                name="job"
                checked={job === option}
                onChange={() => change({ job: option })}
              />
              <span>
                {m.conditions.jobs[option]}{' '}
                <small>{count(byJob[option].filter((g) => g.best).length, locale)}</small>
              </span>
            </label>
          ))}
        </div>

        <span className="search">
          <Search aria-hidden="true" />
          <input
            type="search"
            className="field"
            aria-label={m.filters.search}
            placeholder={m.filters.searchPlaceholder}
            value={state.query}
            onChange={(event) => change({ query: event.target.value })}
          />
        </span>

        <select
          className="field"
          aria-label={m.filters.provider}
          value={state.provider}
          onChange={(event) => change({ provider: event.target.value })}
        >
          <option value="">{m.filters.allProviders}</option>
          {data.providers.map(({ id }) => (
            <option key={id} value={id}>
              {providerName(id)}
            </option>
          ))}
        </select>

        <SortMenu state={state} onChange={change} />
      </section>

      <p role="status" className={filtered ? 'found' : 'found sr-only'}>
        {m.filters.found(count(visible.length, locale), visible.length === 1)}
        {filtered && (
          <button
            type="button"
            className="link"
            onClick={() => change({ query: '', provider: '' })}
          >
            {m.filters.clear}
          </button>
        )}
      </p>

      {visible.length > 0 ? (
        <PriceTable groups={visible} state={state} scale={scale} onChange={change} />
      ) : (
        <div className="empty">
          <p>
            <strong>
              {filtered
                ? m.filters.none
                : data.models.length === 0
                  ? m.states.empty
                  : m.states.allStale}
            </strong>
          </p>
          <p>
            {filtered ? (
              m.filters.noneHint
            ) : data.files ? (
              // On the public site nobody can run anything about it.
              m.states.readingStopped
            ) : (
              <Rich text={m.states.emptyHint} parts={{ command: <code>npm run coletar</code> }} />
            )}
          </p>
        </div>
      )}

      {/* At the end of the list, where somebody who did not find a model is. */}
      {unpriced > 0 && (
        <p className="unpriced">
          {m.filters.unpriced(count(unpriced, locale), unpriced === 1)}{' '}
          <button
            type="button"
            className="link"
            aria-pressed={state.unpriced}
            onClick={() => change({ unpriced: !state.unpriced })}
          >
            {state.unpriced ? m.filters.hide : m.filters.show}
          </button>
        </p>
      )}

      <About data={data} groups={Object.values(byJob).flat()} />
    </>
  )
}

/**
 * The first sentence of the page is an answer, with today's numbers in it: the model
 * whose price differs the most between two providers.
 */
function Answer({
  groups,
  state,
  providers,
}: {
  groups: readonly Group[]
  state: PageState
  providers: PriceData['providers']
}) {
  const { m, locale } = useI18n()
  const pages = usePages()

  const compared = groups.filter((group) => group.compared.length > 0)
  const widest = sortGroups(compared, DEFAULTS)[0]
  const best = widest?.compared[0]
  const dearest = widest?.compared.at(-1)
  if (!widest || !best || !dearest) {
    return groups.some((group) => group.best) ? (
      <p className="answer answer-quiet">{m.answerNone(providers.length)}</p>
    ) : null
  }

  const images = BigInt(state.images)
  const decimals = decimalsFor(compared, state.images)
  const last = providers.reduce<Date | null>(
    (newest, { readAt }) => (readAt && (!newest || readAt > newest) ? readAt : newest),
    null,
  )
  return (
    <p className="answer">
      {isGap(widest) ? (
        <Rich
          text={m.answer}
          parts={{
            model: (
              <a
                className="answer-model"
                href={pages.model(widest.slug, conditionsToSearch(state))}
              >
                {widest.title}
              </a>
            ),
            low: <b>{money(best.cost.nano * images, decimals, locale)}</b>,
            cheap: providerName(best.provider),
            high: <b>{money(dearest.cost.nano * images, decimals, locale)}</b>,
            dear: providerName(dearest.provider),
            factor: <b className="answer-factor">{times(widest.factor, locale)}</b>,
          }}
        />
      ) : (
        m.answerSame
      )}{' '}
      <span className="answer-quiet">
        {m.coverage(compared.length, providers.length)}
        {/* On a phone the top line has no room for the date, and a price without one is
            folklore. */}
        {last !== null && <span className="answer-date"> {m.site.readOn(day(last, locale))}.</span>}
      </span>
    </p>
  )
}
