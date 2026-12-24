import { randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { expect, it } from 'vitest'
import { unreachableDatabase } from '../src/db/connection.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { testDatabaseUrl } from './exclusive-database.js'

/** A port that was free a moment ago, so nothing answers on it. */
async function closedPort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as AddressInfo
  await new Promise((resolve) => probe.close(resolve))
  return port
}

it('names the address when no database answers, and never the password', async () => {
  const url = new URL(`postgres://localhost:${await closedPort()}/prumo`)
  url.username = 'prumo'
  url.password = randomUUID()

  const error: unknown = await migrateDatabase(url.href).then(
    () => null,
    (cause: unknown) => cause,
  )

  const message = unreachableDatabase(error, url.href)
  expect(message).toContain(url.host)
  expect(message).toContain('docker compose up -d postgres')
  expect(message).not.toContain(url.password)
})

it('stays out of the way of any other error', () => {
  expect(unreachableDatabase(new Error('syntax error'), 'postgres://localhost/prumo')).toBeNull()
})

it('keeps the test suite, which empties tables, off the database in .env', () => {
  const pick = (env: Record<string, string>) => testDatabaseUrl(env as NodeJS.ProcessEnv)

  expect(pick({ DATABASE_URL: 'postgres://localhost:5432/prumo' })).toBe(
    'postgres://localhost:5432/prumo_test',
  )
  expect(pick({ DATABASE_URL: 'postgres://localhost:5432/prumo_test' })).toBe(
    'postgres://localhost:5432/prumo_test',
  )
  expect(pick({ DATABASE_URL: 'postgres://a/b', DATABASE_URL_TEST: 'postgres://c/d' })).toBe(
    'postgres://c/d',
  )
  expect(pick({})).toBe('')
})
