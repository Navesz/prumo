import { modelId, providerName, type Offer, type PriceChange } from '@prumo/catalog'
import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/index.js'
import { targetOf, type Conditions } from './conditions.js'
import type { PriceData } from './data.js'
import { count, day, exactMoney, money } from './money.js'
import { drawSteps, seriesOf, type Point } from './series.js'

type History = ReadonlyMap<string, readonly PriceChange[]>

/**
 * One line per route whose price has moved, each on its own vertical scale. What it has to
 * show is that the price moved and when, and a cut of a tenth would be flat next to a
 * route that costs five times as much.
 *
 * The routes that never moved are one sentence. Five flat lines say nothing five times.
 */
export function PriceHistory({
  offers,
  conditions,
  decimals,
  load,
  now,
}: {
  offers: readonly Offer[]
  conditions: Conditions
  decimals: number
  load: NonNullable<PriceData['loadHistory']>
  now: Date
}) {
  const { m, locale } = useI18n()
  const [history, setHistory] = useState<History | 'failed' | null>(null)

  useEffect(() => {
    let current = true
    load().then(
      (loaded) => current && setHistory(loaded),
      () => current && setHistory('failed'),
    )
    return () => {
      current = false
    }
  }, [load])

  const routes =
    history === null || history === 'failed'
      ? []
      : offers.flatMap((offer) => {
          const changes = history.get(modelId(offer)) ?? []
          const points = seriesOf(offer, changes, targetOf(conditions))
          return points.length > 0 ? [{ offer, points }] : []
        })
  const moved = routes.filter(({ points }) => points.length > 1)
  const still = routes.filter(({ points }) => points.length === 1)
  const since = still.reduce<Date | null>((first, { points }) => {
    const at = points[0]!.at
    return first === null || at < first ? at : first
  }, null)

  return (
    <section className="block" aria-busy={history === null}>
      <h2>{m.model.history}</h2>
      {history === 'failed' && <p role="status">{m.model.noHistory}</p>}
      {moved.length > 0 && (
        <>
          <p className="block-hint">{m.model.historyHint}</p>
          <ul className="history">
            {moved.map(({ offer, points }) => (
              <Line
                key={modelId(offer)}
                offer={offer}
                points={points}
                images={BigInt(conditions.images)}
                decimals={decimals}
                now={now}
              />
            ))}
          </ul>
        </>
      )}
      {since !== null && (
        <p className="history-still">
          {moved.length > 0
            ? m.model.othersStill(
                count(still.length, locale),
                day(since, locale),
                still.length === 1,
              )
            : m.model.allStill(day(since, locale))}
        </p>
      )}
    </section>
  )
}

function Line({
  offer,
  points,
  images,
  decimals,
  now,
}: {
  offer: Offer
  points: readonly Point[]
  images: bigint
  decimals: number
  now: Date
}) {
  const { m, locale } = useI18n()
  const priced = points.filter((p): p is Point & { nano: bigint } => p.nano !== null)
  const first = priced[0]
  const last = points.at(-1)
  if (!first || !last) return null

  const { path, end } = drawSteps(points, now)
  const total = (nano: bigint) => money(nano * images, decimals, locale)

  return (
    <li>
      <div className="offer-where">
        <span className="offer-provider">{providerName(offer.provider)}</span>
        <span className="route">{offer.endpoint}</span>
      </div>
      <div
        className="history-line"
        role="img"
        aria-label={m.model.chart(
          offer.endpoint,
          exactMoney(first.nano, locale),
          last.nano === null ? m.missing.not_published : exactMoney(last.nano, locale),
        )}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={path} vectorEffect="non-scaling-stroke" />
        </svg>
        {end !== null && (
          <span className="mark mark-lowest" style={{ insetBlockStart: `${end}%` }} />
        )}
      </div>
      <div className="history-text">
        {last.nano !== null && (
          <span className="history-steps">
            {priced.slice(-3).map((p) => (
              <span key={p.at.getTime()}>{total(p.nano)}</span>
            ))}
          </span>
        )}
        <span>
          {last.nano === null
            ? m.model.gone(day(last.at, locale))
            : m.model.changedOn(day(last.at, locale))}
        </span>
      </div>
    </li>
  )
}
