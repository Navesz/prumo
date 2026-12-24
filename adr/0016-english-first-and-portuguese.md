# 0016 — The screen speaks English first, and Portuguese

**Status:** Accepted, 2026-12-24. Replaces one paragraph of [ADR 0001](0001-english-as-repository-language.md), the one that made the interface Portuguese only.

## Context

ADR 0001 put the whole repository in English so that strangers can correct a price, and
kept the interface in Portuguese, with its strings in one module. Two things happened to
that decision.

The strings never went into a module. On 2026-12-24 they were in the markup of nine
components, so nobody could have translated a value.

And the interface stopped being for the owner alone. The price index is a public page now
([ADR 0017](0017-the-index-is-public-before-the-studio.md)). Somebody who reads the
README in English and opens the page met a screen they could not read.

## Decision

**Every sentence on the screen is in `apps/web/src/i18n`, in two tables.** `en.ts` is the
original and its shape is a type. `pt-BR.ts` has to have that type, so a missing key does
not compile. Three things the compiler cannot see are tests: a place such as `{low}` left
out of a translation, a sentence that was copied and not translated, and a sentence
written in a component.

**English is the default.** The page starts in the first language of the browser's list
that exists here, and in English when none does. A choice made with the switch, or that
came in the address (`?lang=pt`), is remembered.

**Numbers follow the language.** `$1,234.50` and `US$ 1.234,50`, by `Intl`, from an exact
decimal. Dates are in UTC, because that is the day in `catalog.json`.

**What the server writes stays English and is translated by the page.** The collectors
explain a missing price in about thirty fixed sentences, and the API answers errors with a
code. The page has a table for both. A sentence that is not in it is shown in English and
marked `lang="en"`.

## Consequences

The language of the code did not change. Identifiers, comments and commits are English,
and the exceptions of ADR 0001 are the same list.

### What we give up

- **Two sentences to write for each one.** A change of wording that forgets Portuguese
  compiles, because the key is still there. Only a new key is caught.
- **The files of the public site are in English.** A reader in Portuguese gets the page
  after its script has run, a moment later, and a search engine indexes English only.
- **A new sentence in a collector appears in English** on the Portuguese page until
  somebody adds it to the table.

## Reconsider if

- A third language is offered by somebody who will maintain it. Two tables fit in one
  bundle. Three should be loaded one at a time.
- The sentences the collectors write pass **sixty**. Then they should carry a code, as the
  errors of the API do.
