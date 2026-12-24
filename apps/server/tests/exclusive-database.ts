import { createPool } from '../src/db/connection.js'

/**
 * One test file at a time owns the test database.
 *
 * `database.test.ts` empties the users table before it starts. Any other file
 * writing to the same database at that moment loses its rows (a foreign key
 * error) or deadlocks with the TRUNCATE. Both happened at random in CI and made
 * healthy dependency updates look broken.
 *
 * `vitest.config.ts` prevents that by running the files one after the other.
 * This is the part that notices when it stops being true: the claim fails at
 * once, with the reason in the message, instead of a random run failing
 * somewhere else. It also catches a second process on the same database, such as
 * `npm run test:observar` left open while the gate runs.
 *
 * The lock belongs to a connection, so a crashed run releases it by itself.
 */
const TEST_DATABASE_LOCK = 8_140_772_302n

export async function claimTestDatabase(connectionString: string): Promise<() => Promise<void>> {
  const pool = createPool({ connectionString, applicationName: 'prumo-test-claim', max: 1 })
  const client = await pool.connect()
  const release = async (): Promise<void> => {
    client.release()
    await pool.end()
  }

  const answer = await client.query<{ claimed: boolean }>(
    'SELECT pg_try_advisory_lock($1) AS claimed',
    [TEST_DATABASE_LOCK],
  )

  if (answer.rows[0]?.claimed !== true) {
    await release()
    throw new Error(
      'Another test file is using this database right now. Test files must run one at a ' +
        'time: keep `fileParallelism: false` in vitest.config.ts, and stop any other ' +
        'vitest process pointed at the same DATABASE_URL.',
    )
  }

  return release
}
