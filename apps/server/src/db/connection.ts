import { Kysely, PostgresDialect } from 'kysely'
import pg from 'pg'
import type { Database } from './schema.js'

/**
 * One pool. One transaction API. One way into the database.
 *
 * No other file constructs a pool. Two access paths is how you end up with two
 * transactions believing they are one — and here that means a job charged with
 * nothing in the ledger, or recorded with nothing charged.
 */

/**
 * The restricted role every runtime connection drops into. Created by migration
 * 0002. Nothing outside the migration pool should ever talk to Postgres as
 * anything else.
 */
export const APP_ROLE = 'prumo_app'

let installed = false

/**
 * The `pg` driver returns int8 (OID 20) as a STRING, because an int8 does not fit
 * in a JS number. Every money column in Prumo is a bigint, so without this the
 * ledger would add strings together and produce, silently, garbage.
 *
 * There is a test that proves this is on. A trap you fixed once and did not pin
 * down with a test is a trap you will meet again.
 */
export function installTypeParsers(): void {
  if (installed) return
  pg.types.setTypeParser(pg.types.builtins.INT8, (value) => BigInt(value))
  installed = true
}

export interface PoolOptions {
  readonly connectionString: string
  readonly max?: number
  readonly applicationName?: string
  /**
   * Role to drop into on every connection.
   *
   * This is not hardening around the edges — it is what makes row level security
   * work at all. PostgreSQL documents that a superuser, and any role with
   * BYPASSRLS, ALWAYS bypasses row security; `FORCE ROW LEVEL SECURITY` closes
   * the table-owner hole and not that one. The default compose sets
   * `POSTGRES_USER: prumo`, which IS the cluster superuser, so without this every
   * policy in the database is decoration and one user can read another's rows.
   *
   * Leave it undefined for the migration pool, which needs to be the owner.
   */
  readonly role?: string
}

export function createPool(options: PoolOptions): pg.Pool {
  installTypeParsers()

  const pool = new pg.Pool({
    connectionString: options.connectionString,
    max: options.max ?? 10,
    application_name: options.applicationName ?? 'prumo',
    // A connection that never times out is a connection that hides a dead
    // network from you until the pool is exhausted.
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    ...(options.role === undefined ? {} : { onConnect: dropTo(options.role) }),
  })

  // Postgres restarting must not take the server with it. An 'error' event nobody
  // listens to ends a Node process, and `pg` raises one on every open connection
  // when the database goes away. The pool replaces a lost connection by itself.
  pool.on('error', (error) => {
    process.stderr.write(`database connection lost: ${error.message}\n`)
  })
  // The same event on a connection that is busy. The query on it fails with this
  // very error and reports it, so there is nothing to add here.
  pool.on('connect', (client) => client.on('error', () => undefined))

  return pool
}

/**
 * Runs before the pool hands a new connection to anybody.
 *
 * On failure the pool closes the connection and the caller gets this error. A
 * connection that could not drop its privileges is a connection still holding
 * them, and using it would serve queries with row level security bypassed — the
 * exact defect this whole mechanism exists to prevent.
 */
function dropTo(role: string) {
  return async (client: pg.ClientBase): Promise<void> => {
    try {
      await client.query(`SET ROLE ${quoteIdentifier(role)}`)
    } catch (cause) {
      throw new Error(`Could not SET ROLE ${role}; refusing to use this connection`, { cause })
    }
  }
}

/**
 * One sentence for "there is no database at that address", or null when the error
 * is about something else.
 *
 * The driver's own error for this is an AggregateError with an empty message and a
 * stack trace, which is what a person sees on their first run when Postgres is not
 * up yet. The address is named; the password in the URL never is.
 */
export function unreachableDatabase(error: unknown, connectionString: string): string | null {
  const code = error instanceof Error && 'code' in error ? error.code : undefined
  if (code !== 'ECONNREFUSED' && code !== 'ENOTFOUND' && code !== 'EAI_AGAIN') return null

  const address = URL.canParse(connectionString) ? new URL(connectionString).host : 'DATABASE_URL'
  return `No database answers at ${address}. Start one with \`docker compose up -d postgres\`, or check DATABASE_URL.`
}

/** The role name is ours, not user input — but building SQL by concatenation is
 *  a habit, and habits leak into places where the value is not ours. */
function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`
}

export function createDb(pool: pg.Pool): Kysely<Database> {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
}

export type Db = Kysely<Database>
