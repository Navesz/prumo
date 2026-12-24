import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { useI18n } from '../i18n/index.js'
import { roundMoney } from './money.js'
import type { Scale } from './scale.js'

/**
 * The scale column: the marks of one row, on the same ruler as every other row.
 *
 * The lines are one background, worked out once for the table and read by each cell. Drawn
 * as elements they would be ten more in every row.
 */
export function gridBackground(scale: Scale): CSSProperties {
  const stops = scale.ticks.flatMap(({ at, major }) => {
    const line = major ? 'var(--grid-major)' : 'var(--grid-minor)'
    const x = `${(at * 100).toFixed(3)}%`
    return [
      `transparent calc(${x} - 0.5px)`,
      `${line} calc(${x} - 0.5px)`,
      `${line} calc(${x} + 0.5px)`,
      `transparent calc(${x} + 0.5px)`,
    ]
  })
  return { '--grid': `linear-gradient(90deg, ${stops.join(', ')})` } as CSSProperties
}

const percent = (at: number): string => `${(at * 100).toFixed(2)}%`

export function Marks({ scale, amounts }: { scale: Scale; amounts: readonly number[] }) {
  const places = amounts.map((amount) => scale.place(amount))
  const first = places[0]
  const last = places.at(-1)
  if (first === undefined || last === undefined) return <span className="track" />

  return (
    <span className="track">
      {last > first && (
        <span
          className="span"
          style={{ insetInlineStart: percent(first), inlineSize: percent(last - first) }}
        />
      )}
      {places.map((at, i) => (
        <span
          key={i}
          className={i === 0 ? 'mark mark-lowest' : 'mark'}
          style={{ insetInlineStart: percent(at) }}
        />
      ))}
    </span>
  )
}

export function RulerLabels({ scale }: { scale: Scale }) {
  const { locale } = useI18n()
  const format = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 4 })
  return (
    <span className="track ruler" aria-hidden="true">
      {scale.ticks.map(({ value, at, major }) => (
        <span
          key={value}
          className={major ? 'tick tick-major' : 'tick'}
          style={{ insetInlineStart: percent(at) }}
        >
          {format.format(value)}
        </span>
      ))}
    </span>
  )
}

/**
 * A plumb line, which is what the name of this project means.
 *
 * It hangs from the ruler to the pointer and says the price at that place, because
 * nobody reads a logarithmic scale between two marks by eye. It writes to the DOM without
 * going through React: this runs on every movement of the mouse, over hundreds of rows.
 */
export function usePlumbLine(scale: Scale) {
  const { locale } = useI18n()
  const line = useRef<HTMLSpanElement>(null)

  const hide = () => line.current?.setAttribute('hidden', '')

  const follow = (event: PointerEvent<HTMLElement>) => {
    const element = line.current
    const head = element?.closest('thead')
    const track = head?.querySelector('.ruler')?.getBoundingClientRect()
    if (!element || !head || !track || event.pointerType !== 'mouse') return

    const at = (event.clientX - track.left) / track.width
    const height = event.clientY - head.getBoundingClientRect().bottom
    const overText = event.target instanceof Element && event.target.closest('.detail') !== null
    if (at < 0 || at > 1 || height < 0 || overText) return hide()

    element.removeAttribute('hidden')
    element.style.insetInlineStart = percent(at)
    element.style.blockSize = `${height}px`
    element.dataset['reading'] = roundMoney(scale.read(at), locale)
  }

  const plumb: ReactNode = <span ref={line} className="plumb" aria-hidden="true" hidden />
  return { plumb, follow, hide }
}
