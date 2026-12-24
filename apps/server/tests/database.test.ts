import { modelId } from '@prumo/catalog'
import { sql } from 'kysely'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createBudgets } from '../src/app/budgets.js'
import { createCatalog } from '../src/app/catalog.js'
import type { UserRecord } from '../src/app/ports.js'
import type { CollectedModel, CollectedPrice, Unpriced } from '../src/collectors/index.js'
import { collectInto, type ProviderReport } from '../src/collectors/run.js'
import { markMissing, pricedModels, writeCatalog } from '../src/db/catalog.js'
import { APP_ROLE, createDb, createPool } from '../src/db/connection.js'
import { migrateToLatest } from '../src/db/migrate.js'
import * as priceReasons from '../src/db/migrations/20261224_0007_price_reasons.js'
import { createUnitOfWork } from '../src/db/unit-of-work.js'
import { createIds } from '../src/security/identity.js'
import { claimTestDatabase, ensureTestDatabase, testDatabaseUrl } from './exclusive-database.js'
import { recorded } from './recorded-providers.js'

/**
 * The tests a mock cannot do.
 *
 * Row level security, the reservation race and the driver's bigint handling are
 * all properties of Postgres, not of our TypeScript. Testing them against a fake
 * would prove that the fake behaves — which is exactly the class of comfort that
 * lets a real isolation bug ship.
 *
 * They run against a real container. In CI that is the `postgres:17-alpine`
 * service; locally it is `docker compose up -d postgres`.
 */

// No credentials live in this repository, not even a local default. The URL
// comes from the environment; `tests/setup.ts` loads .env when there is one.
const url = testDatabaseUrl()

let reachable = false
let releaseDatabase = async (): Promise<void> => undefined

// Same split as production: the admin pool owns the schema, the app pool runs as
// the restricted role. Testing through a superuser connection would have proved
// that the policies parse, not that they hold.
const adminPool = createPool({ connectionString: url, applicationName: 'prumo-test-admin', max: 2 })
const adminDb = createDb(adminPool)

const pool = createPool({
  connectionString: url,
  applicationName: 'prumo-test',
  max: 5,
  role: APP_ROLE,
})
const db = createDb(pool)
const uow = createUnitOfWork(db)
const ids = createIds()
const clock = { now: () => new Date() }

beforeAll(async () => {
  if (url === '') {
    process.stderr.write(
      [
        '',
        '[database.test] DATABASE_URL is not set. Run `node scripts/create-env.mjs` and',
        '[database.test] `docker compose up -d postgres`. These assertions are the',
        '[database.test] ones a mock cannot make. SKIPPED.',
        '',
        '',
      ].join(String.fromCharCode(10)),
    )
    return
  }

  // Probe on the ADMIN pool, never the app pool. The app pool runs `SET ROLE
  // prumo_app` on every connection, and that role is created by migration 0002 —
  // so touching it first fails with `role "prumo_app" does not exist` before the
  // migration has had a chance to run. Order is the whole content of this comment.
  try {
    await ensureTestDatabase(url)
    await sql`SELECT 1`.execute(adminDb)
    reachable = true
  } catch {
    // Loud on purpose. A skipped integration suite that says nothing reads as a
    // green run, and "the isolation test passes" is an acceptance criterion.
    process.stderr.write(
      `\n[database.test] No Postgres at ${new URL(url).host}. Run \`docker compose up -d postgres\`.\n` +
        '[database.test] These assertions are the ones a mock cannot make. SKIPPED.\n\n',
    )
    return
  }

  releaseDatabase = await claimTestDatabase(url)
  await migrateToLatest(adminDb)
  await sql`TRUNCATE users, sessions, budgets, processed_commands RESTART IDENTITY CASCADE`.execute(
    adminDb,
  )
})

afterAll(async () => {
  await pool.end().catch(() => undefined)
  await adminPool.end().catch(() => undefined)
  await releaseDatabase()
})

/*
 * Sem Postgres, o teste é PULADO — nunca aprovado.
 *
 * `return` cedo faz o vitest reportar "passed" para um corpo que não asseriu
 * nada: quem roda sem banco vê a suíte inteira verde e acredita que a camada de
 * dados foi verificada. É a mesma doença que a config do lychee e o
 * dependency-review tinham — um passo que parece guardar algo e não guarda.
 * `ctx.skip()` marca a linha como pulada, e a contagem final denuncia.
 */
const run = (name: string, fn: () => Promise<void>) =>
  it(name, async (ctx) => {
    if (!reachable) ctx.skip(`sem Postgres em DATABASE_URL_TEST — este teste não rodou`)
    await fn()
  })

async function makeUser(email: string): Promise<UserRecord> {
  return uow.run({ kind: 'bootstrap', reason: 'register' }, (repos) =>
    repos.users.insert({
      id: ids.next(),
      email,
      passwordHash: 'scrypt$N=131072,r=8,p=1$c2FsdA==$aGFzaA==',
      name: null,
      role: 'user',
      timezone: 'America/Sao_Paulo',
    }),
  )
}

describe('the database, for real', () => {
  run('hands back int8 as a bigint, not as a string', async () => {
    // Without the type parser this returns "9007199254740993" and the ledger
    // starts concatenating instead of adding — silently.
    const result = await sql<{ value: bigint }>`SELECT 9007199254740993::bigint AS value`.execute(
      db,
    )
    const value = result.rows[0]?.value

    expect(typeof value).toBe('bigint')
    expect(value).toBe(9_007_199_254_740_993n)
    expect((value as bigint) + 1n).toBe(9_007_199_254_740_994n)
  })

  run('stores and reads a nano-USD amount without losing a single unit', async () => {
    const user = await makeUser(`money-${ids.next()}@prumo.test`)
    const budgets = createBudgets({ uow, clock, ids })

    // 9,223,372,036 USD in nano-USD: the top of the bigint range.
    const cap = 9_223_372_036_854_775_807n
    const saved = await budgets.setCap(user, 'month', cap)

    expect(saved.capNano).toBe(cap)
  })

  run("does not let one user reach another user's data", async () => {
    // The acceptance criterion of M1. Without this the isolation is intent.
    const alice = await makeUser(`alice-${ids.next()}@prumo.test`)
    const bob = await makeUser(`bob-${ids.next()}@prumo.test`)

    const budgets = createBudgets({ uow, clock, ids })
    await budgets.setCap(alice, 'month', 10_000_000_000n)
    await budgets.setCap(bob, 'month', 20_000_000_000n)

    const aliceSees = await budgets.list(alice)
    expect(aliceSees.every((budget) => budget.userId === alice.id)).toBe(true)

    // Now the attack: inside BOB's scope, ask the repository for ALICE's budgets.
    // This is a repository written wrong, or a tampered parameter, or an id that
    // leaked through a route — the shapes a real isolation bug takes. The first
    // door (the WHERE clause) is being handed the wrong value on purpose, so only
    // the second door can save us.
    const now = clock.now()

    const leaked = await uow.run({ kind: 'user', userId: bob.id }, (repos) =>
      repos.budgets.listForUser(alice.id, now),
    )
    expect(leaked, "Bob asked for Alice's budgets and got rows").toHaveLength(0)

    // And the control: the same call, in the same scope, for Bob's own rows. If
    // this were also empty, the test above would pass for the wrong reason.
    const own = await uow.run({ kind: 'user', userId: bob.id }, (repos) =>
      repos.budgets.listForUser(bob.id, now),
    )
    expect(own.length).toBeGreaterThan(0)
    expect(own.every((budget) => budget.userId === bob.id)).toBe(true)
  })

  run('runs as a role that CANNOT bypass row level security', async () => {
    // The assertion that would have caught the first CI failure directly.
    // PostgreSQL: a superuser, and any role with BYPASSRLS, always bypasses row
    // security — FORCE ROW LEVEL SECURITY does not change that. So enabling RLS
    // means nothing until you also prove what role you are.
    const who = await sql<{
      current_user: string
      is_superuser: boolean
      bypassrls: boolean
    }>`
      SELECT current_user,
             rolsuper    AS is_superuser,
             rolbypassrls AS bypassrls
        FROM pg_roles
       WHERE rolname = current_user
    `.execute(db)

    const role = who.rows[0]
    expect(role?.current_user).toBe(APP_ROLE)
    expect(role?.is_superuser, 'the runtime role must not be a superuser').toBe(false)
    expect(role?.bypassrls, 'the runtime role must not have BYPASSRLS').toBe(false)
  })

  run('forces row level security even for the table owner', async () => {
    // The trap: without FORCE, the owner bypasses every policy — and in the
    // default compose the app connects AS the owner. The isolation would have
    // been decoration from day one.
    const rows = await sql<{
      relname: string
      relrowsecurity: boolean
      relforcerowsecurity: boolean
    }>`
      SELECT relname, relrowsecurity, relforcerowsecurity
        FROM pg_class
       WHERE relname IN ('users', 'sessions', 'budgets', 'processed_commands')
    `.execute(db)

    expect(rows.rows).toHaveLength(4)
    for (const row of rows.rows) {
      expect(row.relrowsecurity, `${row.relname} has RLS enabled`).toBe(true)
      expect(row.relforcerowsecurity, `${row.relname} FORCES RLS`).toBe(true)
    }
  })

  run('hands out no connection that failed to become the restricted role', async () => {
    // Without the role, the connection belongs to the owner and reads everybody.
    const broken = createPool({ connectionString: url, max: 1, role: 'prumo_missing' })
    try {
      await expect(broken.query('SELECT 1')).rejects.toThrow(/SET ROLE prumo_missing/)
    } finally {
      await broken.end()
    }
  })

  run('survives losing every connection, and opens new ones', async () => {
    // What a Postgres restart looks like from here. One connection is idle and one
    // is in the middle of a query; either used to be enough to end the process.
    const lonely = createPool({
      connectionString: url,
      applicationName: 'prumo-test-lost',
      max: 2,
      role: APP_ROLE,
    })
    try {
      await Promise.all([lonely.query('SELECT 1'), lonely.query('SELECT 1')])
      const busy = lonely.query('SELECT pg_sleep(20)').then(
        () => 'finished',
        () => 'failed',
      )
      await sql`SELECT pg_sleep(0.2)`.execute(adminDb)
      await sql`
        SELECT pg_terminate_backend(pid) FROM pg_stat_activity
        WHERE application_name = 'prumo-test-lost'
      `.execute(adminDb)
      expect(await busy).toBe('failed')

      // The two connections close in their own time, and a query that lands on one
      // about to close fails like the busy one did. After both are gone, the next has
      // to get a new one.
      await vi.waitFor(() => expect(lonely.totalCount).toBe(0), { timeout: 5_000 })
      const who = await lonely.query<{ role: string }>('SELECT current_user AS role')
      expect(who.rows[0]?.role).toBe(APP_ROLE)
    } finally {
      await lonely.end()
    }
  })

  run('lets exactly one of two concurrent runs take the last cent of the cap', async () => {
    // The race the whole design exists to make impossible. Two batches, one cent
    // of headroom, fired at the same time. One wins. Never both, never neither.
    const user = await makeUser(`race-${ids.next()}@prumo.test`)
    const budgets = createBudgets({ uow, clock, ids })

    const cap = 10_000_000n // US$ 0.01
    const budget = await budgets.setCap(user, 'month', cap)

    const attempt = () =>
      uow.run({ kind: 'user', userId: user.id }, (repos) =>
        repos.budgets.reserve({
          userId: user.id,
          period: 'month',
          periodStart: budget.periodStart,
          costNano: cap,
        }),
      )

    const [first, second] = await Promise.all([attempt(), attempt()])
    const winners = [first, second].filter((result) => result.reserved).length

    expect(winners).toBe(1)

    const after = await budgets.list(user)
    const month = after.find((b) => b.period === 'month')
    expect(month?.reservedNano).toBe(cap)
    expect((month?.reservedNano ?? 0n) + (month?.spentNano ?? 0n)).toBeLessThanOrEqual(cap)
  })

  run('reports how much was left when it refuses', async () => {
    const user = await makeUser(`headroom-${ids.next()}@prumo.test`)
    const budgets = createBudgets({ uow, clock, ids })
    const budget = await budgets.setCap(user, 'month', 1_000_000n)

    const refused = await uow.run({ kind: 'user', userId: user.id }, (repos) =>
      repos.budgets.reserve({
        userId: user.id,
        period: 'month',
        periodStart: budget.periodStart,
        costNano: 5_000_000n,
      }),
    )

    expect(refused.reserved).toBe(false)
    if (!refused.reserved) {
      // The screen needs this number to offer "generate only the cheapest N".
      expect(refused.availableNano).toBe(1_000_000n)
    }
  })

  run('refuses a second command with the same id', async () => {
    const user = await makeUser(`idem-${ids.next()}@prumo.test`)
    const commandId = ids.next()

    const record = () =>
      uow.run({ kind: 'user', userId: user.id }, (repos) =>
        repos.commands.record({
          commandId,
          userId: user.id,
          route: 'test',
          status: 200,
          result: { ok: true },
        }),
      )

    await record()
    await expect(record()).rejects.toThrow()

    const found = await uow.run({ kind: 'user', userId: user.id }, (repos) =>
      repos.commands.find(commandId),
    )
    expect(found?.status).toBe(200)
  })
})

describe('the stored price index', () => {
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000)
  const index = async () =>
    (await createCatalog({ uow, clock }).index()).map(({ cost, ...offer }) => ({
      ...offer,
      modelId: modelId(offer),
      costNano: cost.comparable ? cost.nano : null,
      assumes: cost.comparable ? cost.assumes : null,
      noCostReason: cost.comparable ? null : cost.code,
      explanation: cost.comparable ? cost.explanation : cost.reason,
    }))

  const collected = (
    endpointId: string,
    price: CollectedPrice | Unpriced,
    collectedAt: Date,
  ): CollectedModel => ({
    provider: 'fal',
    endpointId,
    name: endpointId,
    tasks: ['text-to-image'],
    watermark: 'unknown',
    price,
    source: `https://fal.ai/models/${endpointId}`,
    collectedAt,
    method: 'api',
  })

  const bySize: CollectedPrice = {
    basis: 'formula',
    unitNano: 80_000_000n,
    formula: {
      kind: 'by_size',
      tiers: [
        { upToPixels: 1_048_576, nano: 80_000_000n },
        { upToPixels: null, nano: 120_000_000n },
      ],
    },
    mode: 'low',
    inputImageNano: 5_000_000n,
  }

  const empty = () => sql`TRUNCATE model CASCADE`.execute(adminDb)

  run('gives back a price list, its mode and its input picture', async () => {
    await empty()
    await writeCatalog(adminDb, [collected('acme/list', bySize, hoursAgo(1))])

    expect(await index()).toMatchObject([
      { costNano: 85_000_000n, assumes: { mode: 'low', inputImage: true }, fresh: true },
    ])
  })

  run('does not open a new row for a price that did not move', async () => {
    // jsonb returns the keys of a formula in its own order. Compared as text, the same
    // price looked new every time and the history filled up with nothing.
    await empty()
    await writeCatalog(adminDb, [collected('acme/list', bySize, hoursAgo(2))])
    const again = await writeCatalog(adminDb, [collected('acme/list', bySize, hoursAgo(1))])

    expect(again).toMatchObject({ pricesOpened: 0, pricesClosed: 0, unchanged: 1 })
  })

  run('closes a price the provider no longer states, and says why', async () => {
    await empty()
    await writeCatalog(adminDb, [collected('acme/list', bySize, hoursAgo(2))])
    expect(await pricedModels(adminDb, 'fal')).toBe(1)

    const token: Unpriced = { reason: 'billed_per_token', detail: 'billed per token now' }
    const after = await writeCatalog(adminDb, [collected('acme/list', token, hoursAgo(1))])
    expect(after).toMatchObject({ pricesOpened: 0, pricesClosed: 1 })
    expect(await pricedModels(adminDb, 'fal')).toBe(0)
    expect(await index()).toMatchObject([
      {
        costNano: null,
        noCostReason: 'billed_per_token',
        explanation: 'billed per token now',
        source: 'https://fal.ai/models/acme/list',
      },
    ])

    // And the reason goes away with the next price.
    await writeCatalog(adminDb, [collected('acme/list', bySize, hoursAgo(0))])
    expect(await index()).toMatchObject([{ costNano: 85_000_000n, noCostReason: null }])
  })

  run('retires a model that is gone, and takes it back if it returns', async () => {
    await empty()
    await writeCatalog(adminDb, [
      collected('acme/stays', bySize, hoursAgo(5)),
      collected('acme/goes', bySize, hoursAgo(5)),
    ])
    const startedAt = hoursAgo(1)
    await writeCatalog(adminDb, [collected('acme/stays', bySize, startedAt)])

    expect(await markMissing(adminDb, 'fal', startedAt)).toBe(1)
    expect((await index()).map((e) => e.name)).toEqual(['acme/stays'])

    await writeCatalog(adminDb, [collected('acme/goes', bySize, hoursAgo(0))])
    expect((await index()).map((e) => e.name).sort()).toEqual(['acme/goes', 'acme/stays'])
  })

  // The day the answers were recorded, and the day after. With today's date, a model that
  // was announced to stop on 2027-01-31 would disappear from these tests that day.
  const recordedOn = new Date('2026-12-24T12:00:00Z')
  const nextDay = new Date('2026-12-25T12:00:00Z')

  async function collectAll(fetchImpl: typeof globalThis.fetch, at: Date) {
    const reports: Record<string, ProviderReport> = {}
    for await (const report of collectInto(adminDb, { fetchImpl, now: () => at })) {
      reports[report.provider] = report
    }
    return reports
  }

  run('stores a whole collection, and a second one changes nothing', async () => {
    await empty()
    const first = await collectAll(recorded, recordedOn)
    const priced = Object.values(first).map((r) => r.stored?.pricesOpened)
    expect(first.fal?.unpriced[0]?.[0]).toBe('published_not_parsed')
    expect(priced.every((count) => (count ?? 0) > 0)).toBe(true)

    // From the provider's answer to the row on the screen, through Postgres.
    const entries = new Map((await index()).map((e) => [e.modelId, e.costNano]))
    expect(entries.get('deepinfra:black-forest-labs/FLUX-1-schnell')).toBe(2_000_000n)
    expect(entries.get('fal:fal-ai/nano-banana-2')).toBe(80_000_000n)
    expect(entries.get('fal:fal-ai/flux-2/klein/9b/edit')).toBe(22_000_000n)
    expect(entries.get('openrouter:google/gemini-3.1-flash-image')).toBeNull()

    // DeepInfra's list already carries the day it stops serving this one.
    const dev = (await index()).find((e) => e.endpoint === 'black-forest-labs/FLUX-1-dev')
    expect(dev?.retiresAt).toEqual(new Date('2027-01-31T15:00:00Z'))
    expect(dev?.priceSince).toEqual(recordedOn)

    const second = await collectAll(recorded, nextDay)
    for (const { stored } of Object.values(second)) {
      expect(stored).toMatchObject({ pricesOpened: 0, pricesClosed: 0, retired: 0 })
    }
    expect(Object.values(second).map((r) => r.stored?.unchanged)).toEqual(priced)
  })

  run('keeps the last prices when a provider rewrites its pages', async () => {
    await empty()
    await collectAll(recorded, recordedOn)
    const before = await pricedModels(adminDb, 'fal')

    // Every sentence replaced by one nobody has written a template for.
    const reworded: typeof globalThis.fetch = async (input, init) => {
      const answer = await recorded(input, init)
      if (!String(input).startsWith('https://fal.ai/api/')) return answer
      const body = (await answer.json()) as { items: object[]; pages: number }
      const items = body.items.map((item) => ({ ...item, pricingInfoOverride: 'Ask us.' }))
      return new Response(JSON.stringify({ ...body, items }))
    }
    const after = await collectAll(reworded, nextDay)

    expect(after.fal).toMatchObject({
      stored: null,
      refusedBecause: expect.stringMatching(/^only 0 models/),
    })
    expect(after.deepinfra?.stored).not.toBeNull()
    expect(await pricedModels(adminDb, 'fal')).toBe(before)
  })

  run('retires nothing when part of a provider did not answer', async () => {
    await empty()
    await collectAll(recorded, recordedOn)
    const before = (await index()).length

    const partial: typeof globalThis.fetch = async (input, init) =>
      String(input).endsWith('/fal-ai/sana/llms.txt')
        ? new Response('busy', { status: 503 })
        : recorded(input, init)
    const after = await collectAll(partial, nextDay)

    expect(after.fal?.errors).toEqual(['fal-ai/sana: HTTP 503'])
    expect(after.fal?.stored?.retired).toBe(0)
    expect((await index()).length).toBe(before)
  })

  run('closes the prices of the version that misread them', async () => {
    await empty()
    await priceReasons.down(adminDb as never)
    await sql`
      INSERT INTO model (id, provider, endpoint_id, name) VALUES
        ('fal:acme/old', 'fal', 'acme/old', 'old'),
        ('openrouter:acme/token', 'openrouter', 'acme/token', 'token')
    `.execute(adminDb)
    await sql`
      INSERT INTO price (model_id, basis, unit_nano, source, collected_at, method) VALUES
        ('fal:acme/old', 'per_image', 15000000, 'https://fal.ai', now(), 'api'),
        ('openrouter:acme/token', 'per_output_token', 60000, 'https://openrouter.ai', now(), 'api')
    `.execute(adminDb)

    await priceReasons.up(adminDb as never)

    expect(await index()).toMatchObject([
      { name: 'old', costNano: null, noCostReason: 'not_verified' },
      { name: 'token', costNano: null, noCostReason: 'billed_per_token' },
    ])
    const kept = await sql<{ total: bigint }>`SELECT count(*) AS total FROM price`.execute(adminDb)
    expect(kept.rows[0]?.total).toBe(2n)
  })
})
