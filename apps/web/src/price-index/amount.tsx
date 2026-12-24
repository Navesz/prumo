import { useI18n } from '../i18n/index.js'
import { moneyParts } from './money.js'

/**
 * One amount in a column of them. Same number of decimals in the whole column and digits
 * of one width, so the decimal points line up; what matters less is quieter.
 */
export function Amount({ nano, decimals }: { nano: bigint; decimals: number }) {
  const { locale } = useI18n()
  const { lead, main, tail } = moneyParts(nano, decimals, locale)
  return (
    <span className="amount">
      <span className="amount-quiet">{lead}</span>
      {main}
      <span className="amount-quiet">{tail}</span>
    </span>
  )
}
