import { describe, expect, it } from 'vitest'
import { decide, titleFor } from '../report-readings.mjs'

const good = (provider) => ({ provider, refusedBecause: null, errors: [] })
const bad = (provider, why = 'only 3 models have a price, and there were 40') => ({
  provider,
  refusedBecause: why,
  errors: ['HTTP 503'],
})
const run = 'https://github.com/o/r/actions/runs/1'

describe('telling somebody that a provider could not be read', () => {
  it('opens one issue, with the reason and the way in', () => {
    const [action, ...rest] = decide([bad('fal'), good('deepinfra')], [], run)
    expect(rest).toEqual([])
    expect(action).toMatchObject({ do: 'open', title: titleFor('fal') })
    expect(action.body).toContain('only 3 models have a price')
    expect(action.body).toContain('apps/server/src/collectors/fal.ts')
    expect(action.body).toContain('HTTP 503')
    expect(action.body).toContain(run)
  })

  it('stays quiet on the second day', () => {
    // An alarm that opens an issue a day is an alarm somebody turns off.
    expect(decide([bad('fal')], [{ number: 7, title: titleFor('fal') }], run)).toEqual([])
  })

  it('closes it when the provider is back, and leaves the others', () => {
    const open = [
      { number: 7, title: titleFor('fal') },
      { number: 8, title: titleFor('deepinfra') },
      { number: 9, title: '[Price]: fal is wrong' },
    ]
    expect(decide([good('fal'), bad('deepinfra')], open, run)).toEqual([{ do: 'close', number: 7 }])
  })

  it('says nothing on a good day', () => {
    expect(decide([good('fal'), good('deepinfra')], [], run)).toEqual([])
  })
})
