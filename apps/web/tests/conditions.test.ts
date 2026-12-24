import { describe, expect, it } from 'vitest'
import {
  conditionsToSearch,
  DEFAULTS,
  parseState,
  stateToSearch,
  type PageState,
} from '../src/price-index/conditions.js'

describe('the page in its address', () => {
  it('has a plain address when nothing was changed', () => {
    expect(stateToSearch(DEFAULTS)).toBe('')
    expect(parseState('')).toEqual(DEFAULTS)
  })

  it('opens the same from a copied address', () => {
    const state: PageState = {
      width: 1920,
      height: 1080,
      steps: 8,
      images: 50_000,
      job: 'edit',
      sort: 'price',
      reversed: true,
      query: 'flux & co',
      provider: 'deepinfra',
      unpriced: true,
    }
    const search = stateToSearch(state)
    expect(search).toBe(
      '?size=1920x1080&steps=8&images=50000&job=edit&sort=price&order=reversed&q=flux+%26+co&provider=deepinfra&unpriced=1',
    )
    expect(parseState(search)).toEqual(state)
  })

  it('takes the conditions along to a model, and leaves the filters', () => {
    expect(conditionsToSearch(parseState('?size=2048x2048&q=flux&job=edit'))).toBe(
      '?size=2048x2048',
    )
  })

  it.each([
    ['?size=9999x9999', 'a size over the limit of the API'],
    ['?size=1024', 'half a size'],
    ['?size=0x0', 'no size'],
    ['?size=1024.5x1024', 'a fraction of a pixel'],
    ['?steps=0', 'no steps'],
    ['?steps=many', 'words'],
    ['?images=-5', 'less than nothing'],
    ['?images=1e9', 'an exponent'],
    ['?job=dance', 'a job nobody does'],
    ['?sort=__proto__', 'a column that is not one'],
  ])('falls back to the default for %s: %s', (search) => {
    expect(parseState(search)).toEqual(DEFAULTS)
  })
})
