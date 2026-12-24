import { commandId } from '@prumo/contract'
import { afterEach, expect, it, vi } from 'vitest'
import { newCommandId } from '../src/command-id.js'

afterEach(() => vi.unstubAllGlobals())

it('makes an id the server accepts in a page opened over plain HTTP', () => {
  // What the browser offers there: random bytes, and no randomUUID.
  const { getRandomValues } = crypto
  vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) })

  const ids = Array.from({ length: 50 }, newCommandId)
  for (const id of ids) expect(commandId.safeParse(id).success, id).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
})
