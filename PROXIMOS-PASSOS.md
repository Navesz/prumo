# What is waiting for a person

The state of each milestone is in [PLANO.md](PLANO.md), section 11, in Portuguese. This page
has only what a machine cannot do. Checked on 2026-12-24.

## To decide before M3

- 🔴 **How to account for a job that failed after the provider charged for it.** It is blocker
  1 in section 14 of the plan, and no spending screen is written before it has an answer.

## To look up

- **Which providers offer a spending limit per key.** It takes an open account at each one.
  Where there is none, a leaked key can spend without a limit, and the screen of that provider
  has to say so.
- **Whether Google really turned Imagen off on 2026-08-17.** It was read in somebody else's
  documentation, never at Google.

## To run once on the owner's machine

CI runs the tests against a real Postgres on every pull request. Docker Desktop did not start
on that machine in August, so they have not run there yet:

```bash
docker compose up -d --wait postgres
npm run verificar
```

They create and empty `prumo_test`, and leave the other database alone.
