import { providerName, type Offer } from '@prumo/catalog'
import { ArrowUpRight } from 'lucide-react'
import { useI18n } from '../i18n/index.js'
import { translate } from '../i18n/server-text.js'
import { Amount } from './amount.js'
import type { Conditions } from './conditions.js'
import { REPOSITORY } from './data.js'
import { writeFormula } from './formula.js'
import { missingReason } from './groups.js'
import { count, day, exactMoney, money } from './money.js'

/**
 * One route at one provider: what it costs, how that number comes about, and the page
 * and the day it was read. The table opens into these, and a model's page is made of them.
 */
export function OfferLine({
  offer,
  conditions,
  decimals,
}: {
  offer: Offer
  conditions: Conditions
  decimals: number
}) {
  const { m, locale } = useI18n()
  const missing = missingReason(offer)
  const total = offer.cost.comparable ? offer.cost.nano * BigInt(conditions.images) : null

  return (
    <li className="offer">
      <div className="offer-where">
        <span className="offer-provider">{providerName(offer.provider)}</span>
        <span className="route">{offer.endpoint}</span>
      </div>

      <div className="offer-price">
        {total === null ? (
          <span className="missing">{m.missing[missing ?? 'not_verified']}</span>
        ) : (
          <Amount nano={total} decimals={decimals} />
        )}
      </div>

      <div className="offer-formula">
        <Formula offer={offer} conditions={conditions} />
        <Remarks offer={offer} />
      </div>

      <div className="offer-source">
        <Source offer={offer} />
        {offer.priceSince && offer.priceSince.getTime() < offer.collectedAt.getTime() && (
          <span>{m.offer.since(day(offer.priceSince, locale))}</span>
        )}
      </div>
    </li>
  )
}

function Formula({ offer, conditions }: { offer: Offer; conditions: Conditions }) {
  const { m, locale } = useI18n()
  if (!offer.cost.comparable) {
    const { text, lang } = translate(offer.cost.reason, locale)
    // The reason for a size is about the size, and it is worked out here, not collected.
    return offer.cost.code === 'size_not_offered' ? (
      <p>{m.missing.size_not_offered}</p>
    ) : (
      <p lang={lang}>{text}</p>
    )
  }

  const written = writeFormula(offer, conditions, m, locale)
  if (!written) return null
  const { images } = conditions
  const total = offer.cost.nano * BigInt(images)

  return (
    <>
      <p className="formula">
        {written.expression}
        {written.perImage !== null && (
          <>
            {' = '}
            <span className="formula-result">
              {exactMoney(written.perImage, locale)} {m.formula.perImage}
            </span>
          </>
        )}
      </p>
      {images > 1 && (
        <p className="formula formula-quiet">
          × {m.formula.images(count(images, locale))} ={' '}
          {money(total, total >= 1_000_000_000n ? 2 : 4, locale)}
        </p>
      )}
      {written.tiers.length > 1 && (
        <p className="tiers">
          {written.tiers.map((tier) => (
            <span key={tier.text} className={tier.used ? 'tier tier-used' : 'tier'}>
              {tier.text}
            </span>
          ))}
        </p>
      )}
    </>
  )
}

/** Everything the number leaves out, or rests on. */
function Remarks({ offer }: { offer: Offer }) {
  const { m, locale } = useI18n()
  const mode = offer.cost.comparable ? offer.cost.assumes.mode : null
  const note = offer.note && translate(offer.note, locale)

  return (
    <>
      {mode !== null && <p className="remark">{m.formula.mode(mode)}</p>}
      {note && (
        <p className="remark" lang={note.lang}>
          {note.text}
        </p>
      )}
      {offer.watermark === 'synthid' && <p className="remark">{m.offer.watermark}</p>}
      {offer.retiresAt && (
        <p className="remark remark-warning">
          {m.offer.retires(providerName(offer.provider), day(offer.retiresAt, locale))}
        </p>
      )}
      {missingReason(offer) === 'out_of_date' && (
        <p className="remark remark-warning">{m.offer.stale}</p>
      )}
    </>
  )
}

/** A link to the page the number came from, and the day it was read there. */
function Source({ offer }: { offer: Offer }) {
  const { m, locale } = useI18n()
  const read = m.offer.readOn(day(offer.collectedAt, locale))
  if (!offer.source) return <span>{read}</span>

  const { host } = new URL(offer.source)
  return (
    <>
      <a
        className="link"
        href={offer.source}
        target="_blank"
        rel="noreferrer noopener"
        title={m.offer.opensProvider}
      >
        {host.replace(/^www\./, '')}
        <ArrowUpRight aria-hidden="true" />
      </a>
      <span>
        {offer.method ? `${m.offer.methods[offer.method]}, ` : ''}
        {read}
      </span>
    </>
  )
}

/** The form for a wrong price, with what the page shows already written in it. */
export function correctionUrl(offer: Offer): string {
  const shown = offer.cost.comparable
    ? `${exactMoney(offer.cost.nano, 'en')} per image`
    : (missingReason(offer) ?? '')
  const params = new URLSearchParams({
    template: 'price_correction.yml',
    title: `[Price]: ${offer.endpoint} at ${providerName(offer.provider)}`,
    model: offer.endpoint,
    current: shown,
  })
  return `${REPOSITORY}/issues/new?${params.toString()}`
}
