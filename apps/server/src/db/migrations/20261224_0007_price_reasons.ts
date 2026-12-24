import { sql, type Kysely } from 'kysely'

/**
 * Why a price is missing, and what a price assumes.
 *
 * Until here a model without a price was a model without a row in `price`, and the
 * screen filled the silence with "this provider does not publish one". For 485 fal
 * models that was false. `unpriced_reason` is the collector saying what it found, and
 * `unpriced_source` is the page where it looked.
 *
 * `mode` and `input_image_nano` are the two things a price can depend on besides the
 * size: which quality mode it is for, and what the picture you send adds to it.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE model
      ADD COLUMN unpriced_reason text CHECK (unpriced_reason IN (
        'not_published', 'published_not_parsed', 'billed_per_token', 'billed_by_time', 'not_verified'
      )),
      ADD COLUMN unpriced_detail text,
      ADD COLUMN unpriced_source text
  `.execute(db)

  await sql`
    ALTER TABLE price
      ADD COLUMN mode text,
      ADD COLUMN input_image_nano bigint CHECK (input_image_nano >= 0)
  `.execute(db)

  // The collectors before this migration misread prices: a web search surcharge became
  // the price of Nano Banana 2, one step became a whole FLUX.1 [schnell] picture, and
  // models that no longer exist were listed. Nothing in a stored row tells a good
  // reading from a bad one, so all of them are closed. The rows stay in the history, and
  // the next collection opens new ones.
  await sql`
    UPDATE price SET effective_to = now()
    WHERE effective_to IS NULL
      AND model_id IN (SELECT id FROM model WHERE provider IN ('fal', 'deepinfra'))
  `.execute(db)
  await sql`
    UPDATE model
    SET unpriced_reason = 'not_verified',
        unpriced_detail = 'the last reading came from a version that misread some prices; collect again'
    WHERE provider IN ('fal', 'deepinfra')
  `.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE price DROP COLUMN mode, DROP COLUMN input_image_nano`.execute(db)
  await sql`
    ALTER TABLE model
      DROP COLUMN unpriced_reason, DROP COLUMN unpriced_detail, DROP COLUMN unpriced_source
  `.execute(db)
}
