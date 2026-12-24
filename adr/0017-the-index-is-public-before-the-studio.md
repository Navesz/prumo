# 0017 — The price index is public before the studio exists

**Status:** Accepted, 2026-12-24.

## Context

`PLANO.md` puts the live price index at M6, after the studio, and says why: without a
studio, the index is a pretty spreadsheet nobody uses. The order was already changed once,
when the index was built ahead of M3 so that a person could see which provider is worth a
key.

What changed since is what the index is worth alone. Three collectors read 608 models
with no key and no account. 442 of them have a cost for one image, and 15 are sold by two
providers, some of them at 2.8 times the price. Nobody who asks "where is this model
cheapest" needs an account at Prumo to be answered, and until now they needed a Postgres.

## Decision

**The index is a static site on GitHub Pages.** The page that a self-hosted instance
serves is built a second time with `--mode site`: same components, no API, no settings.
Each page is a file with the numbers of the day in it, so it can be read before any script
runs, and without one.

**The data is a file.** `catalog.json` has every row with its price as stated, its source,
its date and how it was read, and it is licensed CC BY 4.0. The page itself reads that
file, and works out the cost at each size in the browser with the code the server uses.

**The file says when, never "fresh".** Whoever reads it compares the date with today. A
file that calls itself fresh would go on doing it after the workflow stops.

**A workflow reads the prices once a day** and stores them on a branch of their own,
`catalog-data`, that it creates itself. `main` takes changes from pull requests, and a
reading is not a change anybody reviews. A provider that fails, or that loses more than
30% of its prices ([ADR 0015](0015-a-price-is-read-whole-or-not-at-all.md)), keeps its
last good rows and gets one issue.

**The code of other people cannot write.** The job that installs the npm packages and
reads the providers has a token that can only read. The job that can push to the branch
installs nothing.

**The history is a list of changes.** One line per price that moved, with the price as
stated, so the past can be drawn at the size somebody asks for today. No line is edited,
and a push that would shorten the file is refused.

## Consequences

The studio, the vault and the caps stay where they are: in the self-hosted part, which
shares its first screen with the public page. The order of the milestones after M2 does
not change.

### What we give up

- **A wrong price is now wrong in public.** That is what ADR 0015 is for, and it is why
  every price links to its page and to a form.
- **A second copy of the rules for storing a reading.** `collectInto` writes to Postgres
  and `takeSnapshot` to a file. Both ask `judge` whether to believe a reading, and each has
  its tests.
- **A self-hosted instance has no price history on the screen.** Its database keeps one,
  and no route gives it out.
- **The branch grows.** Each reading renews 608 dates: about 4 kB a day once packed,
  measured over four readings.
- **GitHub's schedule is a best effort.** A run can be late, and GitHub turns schedules
  off in a repository without activity. The page then ages in front of everybody: the
  dates stay, and after thirty days nothing is ranked.

## Reconsider if

- The branch passes **20 MB**, measured with `git clone --single-branch --branch catalog-data`.
  Then keep the dates per provider and not per row.
- **Two readings in a row** are refused for a provider whose page did not change. The 30%
  rule is then too tight.
- fal or DeepInfra asks not to be read this way.
