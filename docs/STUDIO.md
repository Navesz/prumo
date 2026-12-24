# The studio

**It is not built.** Nothing in Prumo generates an image. This page is the design of the part
that will: you write one prompt, choose several models, see what each one will cost, and Prumo
sends it to all of them with your own provider keys. There is no margin in between, because the
money goes from your account at the provider to the provider.

Some of what it needs is already there:

| Piece                                                                     | Today                                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Accounts, sessions, each user's rows closed to the others by the database | works                                                                    |
| The key vault: store, check with the provider, revoke                     | works. Six of the thirteen providers have no free call to check with     |
| Monthly and daily cap, and the reservation that refuses to go over it     | works and tested against Postgres. Nothing calls it yet                  |
| The cost of one image at a size                                           | works, for the providers in the [index](https://navesz.github.io/prumo/) |
| Provider adapters, queue, worker, storage, gallery, ledger                | not started                                                              |

The state of each milestone is in [PLANO.md](../PLANO.md), section 11, in Portuguese. Marks
used in this repository: ✅ proven, 🧪 decided and not measured, 🔴 an open question that stops
code. Everything below is 🧪 unless it says otherwise.

## From a prompt to an image

```text
  prompt + 8 selected routes
       |
       v
  POST /batches   command_id is a UUID v7 made by the browser
       |
       |   ONE transaction. No outbound HTTP inside it.
       +---> processed_commands : INSERT. A primary key violation means it already
       |                          happened: the stored answer goes back, and nothing
       |                          is charged twice
       +---> price              : a pure function over the formula. Never eval
       +---> reserve            : conditional UPDATE on budgets, month and then day.
       |                          Zero rows = over the cap = the batch is refused
       +---> batch + N generations + N ledger entries + N tasks
       |
     COMMIT ---> NOTIFY
       |
       v
  worker : takes a provider_slot row, then a task row, both with
           FOR UPDATE SKIP LOCKED. No slot, no work.
           The earliest deadline goes first, not the oldest task.
       |
       +--[ dispatch ]--> open the vault, POST to the provider with the user's key
       +--[ poll     ]--> reschedules itself after 2, 5, 10, 20 s, never under 2 s
       +--[ ingest   ]--> priority 0: stream the bytes, SHA-256 on the way through,
       |                  store them, make 3 variants, settle the ledger
       v
  gallery  <--- server-sent events, one connection per tab
```

`processed_commands` and `budgets` are tables in the migrations today. The others are in
[ESQUEMA.md](ESQUEMA.md) (Portuguese), and [ADR 0001](../adr/0001-english-as-repository-language.md)
has their English names.

### The cap is a condition of the write

✅ The reservation is the check. This is what runs in
[`repositories.ts`](../apps/server/src/db/repositories.ts):

```sql
UPDATE budgets
   SET reserved_nano = reserved_nano + $cost
 WHERE user_id = $user AND period = $period AND period_start = $start
   AND spent_nano + reserved_nano <= cap_nano - $cost
RETURNING cap_nano, spent_nano, reserved_nano;
```

Zero rows back means the cap would be broken. There is no moment between checking and
debiting, so two requests cannot both take the last cent: a test fires them at the same time
and expects one winner. Money is an integer in nano-USD, because there are images at $0.0005
and cents would lose them ([ADR 0003](../adr/0003-money-as-integer-nano-usd.md),
[ADR 0007](../adr/0007-budget-invariant-in-the-where-clause.md)).

### Nothing is done before the bytes are here

An output address at Black Forest Labs lives ten minutes. At Replicate the address and its
whole record live one hour. A worker that takes the oldest task first and is eleven minutes
late loses an image that was already paid for, and nobody sees an error. That is why the queue
goes by deadline ([ADR 0009](../adr/0009-earliest-deadline-first-queue.md)). The gallery keeps
every image until its owner deletes it, so the disk of an instance will only grow
([ADR 0010](../adr/0010-assumed-scale-and-retention.md)).

### No HTTP inside a transaction

Open a transaction, call the provider, meet a deadlock, and the transaction starts over and
calls the provider again: two images, two charges. ✅ The boundary check in CI refuses an HTTP
client or a database driver imported from `domain/` or `app/`.

### What is not decided

🔴 How to account for a generation that failed after the provider charged for it. No spending
screen is written before that has an answer.

## Why the keys are on the server

The first plan kept them encrypted in the browser. fal says in writing that most production
applications need a server in the middle, Replicate, OpenAI, Google and BFL refuse calls from
a browser, no provider gives out a short-lived token for one, and a queue has to go on working
after the tab is closed. The price of that decision is that **whoever runs the instance can
read the keys** ([ADR 0004](../adr/0004-server-side-key-vault.md),
[SECURITY.md](../SECURITY.md)).

## The providers

Read on 2026-08-24 in each provider's own documentation, never with a real key. The endpoints,
limits and sources are in [PROVEDORES.md](PROVEDORES.md) (Portuguese). No adapter exists.

| Provider      | Header                             | Mode         | Cost in the answer      | What shapes the design                                                                              |
| ------------- | ---------------------------------- | ------------ | ----------------------- | --------------------------------------------------------------------------------------------------- |
| fal           | `Authorization: Key`, not `Bearer` | queue + sync | partly                  | The HTTP body is flat. Webhooks come again up to 31 times                                           |
| Replicate     | `Bearer`                           | queue        | no                      | Output and record are deleted after 1 hour. No billing API, so the ledger is always an estimate     |
| KIE.ai        | `Bearer`                           | queue        | partly                  | `resultJson` is a string with JSON inside                                                           |
| WaveSpeed     | `Bearer`                           | queue + sync | partly                  | A new account gets 2 at a time and 5 a minute. It has an endpoint that quotes a price               |
| Runware       | `Bearer`, or a task                | both         | yes, with `includeCost` | Takes several models in one request, so part of it can fail                                         |
| OpenAI        | `Bearer`                           | sync         | partly                  | May ask an organisation for an ID document and a face scan. Output is always base64                 |
| Google Gemini | `x-goog-api-key`                   | sync         | partly                  | SynthID in every image: invisible, and it cannot be removed                                         |
| BFL           | `x-key`                            | queue        | yes                     | The output address lives 10 minutes                                                                 |
| Together      | `Bearer`                           | sync         | no                      | Its CDN answers 403 to an empty User-Agent                                                          |
| Novita        | `Bearer`                           | queue        | no                      | On 2026-12-24 its two Qwen-Image pages were gone                                                    |
| DeepInfra     | `Bearer`                           | sync         | no                      | The only one with the whole OpenAI image API, so it will be the first adapter                       |
| Segmind       | `x-api-key`                        | both         | unknown                 | Answers 401 when `Authorization` comes along                                                        |
| Fireworks     | `Bearer`                           | sync         | no                      | Will have no adapter. It deprecated image generation on 2026-06-10, and the route still answers 401 |

There is no `base_url` column in the database. The server sends requests with somebody's paid
key, so where they go is a closed list in code.

## When to use something else

- **You want an image today.** Use a hosted studio, or the playground of the provider itself.
  They exist, and a new model is there on the day it comes out.
- **You want one account and one bill.** Use a gateway such as OpenRouter. Prumo will ask you
  to have an account, and a card, at each provider.

What the studio adds is the cost of each route before the click, marked as exact or as an
estimate, a cap that eight simultaneous generations cannot go over together, and no margin.
