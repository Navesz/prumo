import { useEffect, useState } from 'react'
import { parseState, stateToSearch, type PageState } from './conditions.js'

/**
 * The conditions and the filters, kept in the address.
 *
 * `replaceState` and not `pushState`: trying four sizes should not take four presses of
 * the back button to leave.
 */
export function usePageState(
  search: string,
): readonly [PageState, (change: Partial<PageState>) => void] {
  const [state, setState] = useState(() => parseState(search))

  useEffect(() => {
    // Safari refuses more than a hundred of these in half a minute, and somebody who
    // types fast in the search field gets there.
    const timer = setTimeout(() => {
      const { pathname, hash } = window.location
      window.history.replaceState(null, '', `${pathname}${stateToSearch(state)}${hash}`)
    }, 150)
    return () => clearTimeout(timer)
  }, [state])

  return [state, (change) => setState((current) => ({ ...current, ...change }))]
}
