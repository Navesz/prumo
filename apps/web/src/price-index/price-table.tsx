import { modelId, providerName } from '@prumo/catalog'
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useI18n } from '../i18n/index.js'
import { Amount } from './amount.js'
import { conditionsToSearch, SORTS, type PageState, type SortColumn } from './conditions.js'
import { usePages } from './data.js'
import { isGap, isSafeSlug, type Group } from './groups.js'
import { columnDecimals, columnWidth, count, money, shortDay, times } from './money.js'
import { correctionUrl, OfferLine } from './offer-line.js'
import { gridBackground, Marks, RulerLabels, usePlumbLine } from './ruler.js'
import type { Scale } from './scale.js'

/** Enough to scroll through. The rest is one press away, and the search finds all of it. */
const FIRST_ROWS = 40

/**
 * The table. One set of elements for every width: below 760 px the same row is laid out
 * in three lines instead of six columns, so nothing exists twice.
 *
 * The roles are written out because `display: grid` on a table row makes browsers forget
 * that it is one, and a screen reader then reads a price without saying of which model.
 */
export function PriceTable({
  groups,
  state,
  scale,
  onChange,
}: {
  groups: readonly Group[]
  state: PageState
  scale: Scale
  onChange: (change: Partial<PageState>) => void
}) {
  const { m, locale } = useI18n()
  const [opened, setOpened] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const { plumb, follow, hide } = usePlumbLine(scale)

  const decimals = useMemo(() => decimalsFor(groups, state.images), [groups, state.images])
  const style = useMemo(() => {
    const amounts = groups
      .flatMap((g) => g.offers)
      .flatMap((o) => (o.cost.comparable ? [o.cost.nano * BigInt(state.images)] : []))
    return { ...gridBackground(scale), ...columnWidth(amounts, decimals, locale) }
  }, [groups, scale, decimals, state.images, locale])

  const compared = groups.filter((g) => g.compared.length > 0).length
  // Only the order by gap puts the compared ones together, and only then is there a
  // place where the others begin.
  const divided = state.sort === 'gap' && compared > 0 && compared < groups.length
  const shown = all ? groups : groups.slice(0, Math.max(FIRST_ROWS, compared))

  const sortBy = (column: SortColumn) =>
    onChange(
      state.sort === column ? { reversed: !state.reversed } : { sort: column, reversed: false },
    )

  return (
    <>
      <table className={compared > 0 ? 'prices' : 'prices has-no-gap'} role="table" style={style}>
        <caption className="sr-only">
          {m.table.caption(count(state.images, locale), `${state.width} × ${state.height}`)}
        </caption>
        <thead role="rowgroup">
          <tr role="row">
            <SortableHeader column="name" className="cell-model" state={state} onSort={sortBy}>
              {m.table.model}
            </SortableHeader>
            <SortableHeader column="price" className="cell-lowest" state={state} onSort={sortBy}>
              {m.table.lowest}
            </SortableHeader>
            <th role="columnheader" className="cell-scale">
              <span className="sr-only">{m.table.scale}</span>
              <RulerLabels scale={scale} />
              <span className="track plumb-track">{plumb}</span>
            </th>
            <th role="columnheader" className="cell-highest">
              {m.table.highest}
            </th>
            <SortableHeader column="gap" className="cell-gap" state={state} onSort={sortBy}>
              {m.table.gap}
            </SortableHeader>
            <th role="columnheader" className="cell-toggle" aria-hidden="true" />
          </tr>
        </thead>

        <tbody role="rowgroup" onPointerMove={follow} onPointerLeave={hide}>
          {shown.map((group, i) => (
            <Row
              key={group.slug}
              group={group}
              state={state}
              scale={scale}
              decimals={decimals}
              opened={opened === group.slug}
              divider={
                divided && i === compared
                  ? m.table.alone(count(groups.length - compared, locale))
                  : null
              }
              onToggle={() => setOpened(opened === group.slug ? null : group.slug)}
            />
          ))}
        </tbody>
      </table>

      {shown.length < groups.length && (
        <button type="button" className="show-all" onClick={() => setAll(true)}>
          {m.table.showAll(count(groups.length, locale))}
        </button>
      )}
    </>
  )
}

/** One number of decimals for every amount in the table, the open rows included. */
export function decimalsFor(groups: readonly Group[], images: number): number {
  return columnDecimals(groups.flatMap((g) => (g.best ? [g.best.cost.nano * BigInt(images)] : [])))
}

function SortableHeader({
  column,
  className,
  state,
  onSort,
  children,
}: {
  column: SortColumn
  className: string
  state: PageState
  onSort: (column: SortColumn) => void
  children: string
}) {
  const { m } = useI18n()
  const active = state.sort === column
  // Names and prices start from the smallest, gaps from the largest.
  const descending = (column === 'gap') !== state.reversed
  const Arrow = descending ? ArrowDown : ArrowUp

  return (
    <th
      role="columnheader"
      className={className}
      aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}
    >
      <button
        type="button"
        className={active ? 'sort is-active' : 'sort'}
        title={m.table.sortBy[column]}
        onClick={() => onSort(column)}
      >
        {children}
        {active && <Arrow aria-hidden="true" />}
      </button>
    </th>
  )
}

function Row({
  group,
  state,
  scale,
  decimals,
  opened,
  divider,
  onToggle,
}: {
  group: Group
  state: PageState
  scale: Scale
  decimals: number
  opened: boolean
  divider: string | null
  onToggle: () => void
}) {
  const { m, locale } = useI18n()
  const panel = useId()
  const pages = usePages()

  const { best, compared } = group
  const dearest = compared.at(-1)
  const images = BigInt(state.images)
  const total = (nano: bigint) => Number(nano * images) / 1e9
  const known = group.offers[0]?.identity.matchedBy === 'known-family'

  const toggle = () => {
    // Somebody who drags over a price wants to copy it, not to open the row.
    if (window.getSelection()?.isCollapsed === false) return
    onToggle()
  }

  return (
    <>
      {divider !== null && (
        <tr role="row" className="divider">
          <th role="rowheader" scope="rowgroup">
            {divider}
          </th>
        </tr>
      )}

      <tr
        role="row"
        className={`row${dearest ? ' is-compared' : ''}${opened ? ' is-open' : ''}`}
        onClick={toggle}
      >
        <th role="rowheader" scope="row" className="cell-model">
          <button
            type="button"
            className="model-name"
            aria-expanded={opened}
            aria-controls={panel}
            title={m.table.details(group.title)}
            onClick={(event) => {
              event.stopPropagation()
              onToggle()
            }}
          >
            {group.title}
          </button>
          <span className={known ? 'model-maker' : 'route'}>
            {known ? group.maker : group.offers[0]?.endpoint}
          </span>
        </th>

        <td role="cell" className="cell-lowest">
          {best ? (
            <>
              <Amount nano={best.cost.nano * images} decimals={decimals} />
              <span className="provider">
                {providerName(best.provider)}
                {best.retiresAt && (
                  <span className="until">{m.table.until(shortDay(best.retiresAt, locale))}</span>
                )}
              </span>
            </>
          ) : (
            <span className="missing">{m.missing[group.missing ?? 'not_verified']}</span>
          )}
        </td>

        <td role="cell" className="cell-scale">
          {best && dearest && (
            <span className="sr-only">
              {m.table.spread(
                money(best.cost.nano * images, decimals, locale),
                money(dearest.cost.nano * images, decimals, locale),
              )}
            </span>
          )}
          <Marks
            scale={scale}
            amounts={
              dearest
                ? compared.map((o) => total(o.cost.nano))
                : best
                  ? [total(best.cost.nano)]
                  : []
            }
          />
        </td>

        <td role="cell" className="cell-highest">
          {dearest && (
            <>
              <Amount nano={dearest.cost.nano * images} decimals={decimals} />
              <span className="provider">{providerName(dearest.provider)}</span>
            </>
          )}
        </td>

        <td role="cell" className="cell-gap">
          {dearest &&
            (isGap(group) ? (
              <strong>{times(group.factor, locale)}</strong>
            ) : (
              <span className="same">{m.table.same}</span>
            ))}
        </td>

        <td role="cell" className="cell-toggle" aria-hidden="true">
          <ChevronDown />
        </td>
      </tr>

      {opened && (
        <tr role="row" className="detail" id={panel}>
          <td role="cell">
            <ul className="offers">
              {group.offers.map((offer) => (
                <OfferLine
                  key={modelId(offer)}
                  offer={offer}
                  conditions={state}
                  decimals={decimals}
                />
              ))}
            </ul>
            <p className="detail-links">
              {isSafeSlug(group.slug) && (
                <a className="link" href={pages.model(group.slug, conditionsToSearch(state))}>
                  {m.offer.allSizes}
                </a>
              )}
              {group.offers[0] && (
                <a
                  className="link link-quiet"
                  href={correctionUrl(group.offers[0])}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {m.offer.correct}
                </a>
              )}
            </p>
          </td>
        </tr>
      )}
    </>
  )
}

/** For the narrow layout, where the headers of the columns are not on screen. */
export function SortMenu({
  state,
  onChange,
}: {
  state: PageState
  onChange: (change: Partial<PageState>) => void
}) {
  const { m } = useI18n()
  return (
    <select
      className="field sort-menu"
      aria-label={m.table.sortBy[state.sort]}
      value={state.sort}
      onChange={(event) => onChange({ sort: event.target.value as SortColumn, reversed: false })}
    >
      {SORTS.map((column) => (
        <option key={column} value={column}>
          {m.table.sortMenu[column]}
        </option>
      ))}
    </select>
  )
}
