import { isUnpriced, type CollectorResult } from './index.js'

/**
 * How much of a provider may disappear between two collections before it stops looking
 * like news and starts looking like a broken reader.
 */
export const MAX_LOSS_PERCENT = 30

export type Verdict =
  | { readonly store: true; readonly complete: boolean }
  | { readonly store: false; readonly why: string }

/**
 * Whether a collection may replace what is stored.
 *
 * A collector that breaks does not throw. It comes back with fewer models, or the same
 * models without prices, and says it went well: fal reworded one sentence and the FLUX.2
 * [pro] comparison left the screen without a line in any log. Storing that would close
 * good prices on the word of a bad reading. Refused, the last good ones stay, with their
 * own date on them, and leave the ranking by themselves after thirty days.
 *
 * `complete` is false when some page did not answer. What came back is good, but a model
 * that is not in it may still exist, so nothing may be retired on that evidence.
 */
export function judge(result: CollectorResult, pricedBefore: number): Verdict {
  const pricedNow = result.models.filter((m) => !isUnpriced(m.price)).length

  if (result.models.length === 0) {
    return { store: false, why: result.errors[0] ?? 'the provider listed no image model' }
  }
  if (pricedNow * 100 < pricedBefore * (100 - MAX_LOSS_PERCENT)) {
    return {
      store: false,
      why: `only ${pricedNow} models have a price, and there were ${pricedBefore}`,
    }
  }
  return { store: true, complete: result.errors.length === 0 }
}
