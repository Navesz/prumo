import { sql, type Kysely } from 'kysely'

/**
 * The day a provider says it stops serving a route.
 *
 * On 2026-12-24 DeepInfra had already announced the end of four of the fifteen models the
 * index compares, and was the cheapest of the two for three of them. A recommendation
 * that ends in five weeks has to say so.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE model ADD COLUMN retires_at timestamptz`.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE model DROP COLUMN retires_at`.execute(db)
}
