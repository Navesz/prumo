# Changelog

All notable changes to Prumo are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

Nothing has been tagged. What runs is the price index, public and self-hosted, and in
a self-hosted instance also accounts, the key vault and the spending caps. Nothing
generates an image yet.

`CITATION.cff` carries `0.1.0` as the version to cite for the repository in this
pre-release state. The first tagged release gets its own section here.

### Added

- The price index: what each provider charges for one image, for models at fal, DeepInfra and OpenRouter, with the source, the date and the method of each price.
- Accounts and sessions. The first account owns the instance. Each user's rows are closed to the others by row level security, under a role that cannot bypass it ([ADR 0013](adr/0013-application-runs-as-a-restricted-role.md)).
- The key vault: a provider key is stored encrypted (AES-256-GCM, one data key per credential), checked with the provider where a free call exists, and never sent back ([ADR 0004](adr/0004-server-side-key-vault.md)).
- A monthly and a daily spending cap, and the reservation that refuses to go over it. Nothing spends yet.
- `docs/STUDIO.md`: the design of the part that will generate images, out of the README and corrected against the code.
- `scripts/readme-film.mjs` films the price page for the README.
- Build plan (`PLANO.md`): one Node binary serving HTTP, worker and SSE selected by `PRUMO_PAPEL`; two compose services; money as integer nano-USD; the spending ceiling enforced by a conditional `UPDATE` instead of a prior check; the queue ordered by deadline rather than arrival, because a FLUX output URL lives ten minutes and a late worker loses an image that was already paid for.
- Database design (`docs/ESQUEMA.md`): 21 tables, with the reasoning for the six that carry the architecture — `orcamento`, `slot_provedor`, `tarefa`, `geracao`, `lancamento`, `credencial_provedor` — including why `CHECK (gasto + reservado <= teto)` is forbidden and why the vault's AAD is recomputed rather than stored.
- Provider survey (`docs/PROVEDORES.md`): thirteen providers read against their official documentation on 2026-08-24, with auth header, mode, cost-on-response, output lifetime, rate limits, traps and sources per provider. Documentation reading only — no provider was called with a real key, and unconfirmed lines are marked as such.
- Vendored `ferramental/`, copied from `Navesz/alicerce`: `verificar` (the single command that decides whether a task is done), `fronteiras` (layer rules with a planted violation proving each one fails), `segredo` (credential scan over tracked files), `elos`, `portao` and the git hooks. Plain Node, zero dependencies, names kept in Portuguese so it can be resynchronised with its origin.
- `node scripts/create-env.mjs` writes `.env` with two new secrets, and never replaces one that is already there.
- `npm run backup` dumps the compose database into `backups/`, reads the file back to the end, and leaves the KEK out. `SECURITY.md` has the restore commands.
- Each cost says what it assumes: how many steps, which mode, and whether the picture an edit starts from is included. Each model without one says why, with one of six reasons ([ADR 0015](adr/0015-a-price-is-read-whole-or-not-at-all.md)).
- `npm run coletar` refuses a reading that lost more than 30% of a provider's prices, exits with 1 when a provider could not be read, and retires models that are gone.
- Two CI jobs that follow the documentation. `compose-smoke` runs the README quick start, creates an account, restarts, stops the database and restores a backup. `dev-smoke` runs the development commands.
- The price index as a public page, <https://navesz.github.io/prumo/>, read once a day by a workflow ([ADR 0017](adr/0017-the-index-is-public-before-the-studio.md)). It is a static site: no server, no account, and the numbers are in the files, so it can be read without its script.
- The prices as open data, under CC BY 4.0: `catalog.json` with the formula, source, date and method of each one, and `history.json` with every change. The format is in [packages/catalog/README.md](packages/catalog/README.md).
- Size, steps and number of images are chosen on the page, and the address keeps them. The costs are worked out in the browser with the code the server uses.
- A page per model: each provider with its formula, the same prices at five sizes, and the history.
- The interface in English, next to Portuguese ([ADR 0016](adr/0016-english-first-and-portuguese.md)).
- The day a provider stops serving a route is shown next to its price. DeepInfra has announced it for four of the fifteen models sold by two providers.
- Licensing and provenance: Apache-2.0 for the code (`LICENSE`), CC BY 4.0 for the price catalogue (`LICENSE-DATA`), the dependency and service boundaries in `THIRD_PARTY.md` — which records `axios` as prohibited, the thirteen providers as the user's own contracts, and the correction channel for a wrong price — and `CITATION.cff`.

### Changed

- The README is about the price index, which exists, and not about the studio, which does not. It went from 24 to 6 kB, in both languages.
- `SECURITY.md`, `THIRD_PARTY.md`, `CONTRIBUTING.md`, the plan and the agent instructions describe what runs. They still said that there was no account, no vault and no `package.json`.
- CI runs every command of the README. The one that fills the index runs to the end in the Docker image, against its database, with the recorded answers of the providers.
- `GET /api/catalog` sends the price as stated in `price`, next to the cost, and with it `endpoint`, `license`, `priceSince` and `retiresAt`. The contract is 0.4.0.
- The price index is one table on one logarithmic ruler, with the lowest and the highest price of each model on it. Generating, editing and tools are three lists and never one ranking. Two prices that differ by less than 5% used to be called the same; now both are shown, with `1.04×` beside them.
- The arithmetic of a price moved from the server to `packages/catalog`.
- The price index runs each model at its own step count instead of 25 for all, and `steps` in `GET /api/catalog` is optional. The contract is 0.3.0.
- Image tools such as film grain and background removal are behind a filter, apart from the models that make a picture.
- Upgrading closes the fal and DeepInfra prices already stored, because the old readings cannot be told apart from the good ones. Run `npm run coletar` afterwards.
- Signing in needs HTTPS outside localhost, and the page says so before it asks for a password. `PRUMO_URL_PUBLICA` holds the address; with an `https://` one, cookies are `Secure` and HSTS is on. The price index opens on any address ([ADR 0014](adr/0014-the-operator-states-the-address.md)).
- `X-Forwarded-*` headers count only from the addresses in the new `PRUMO_TRUSTED_PROXIES`, which is empty by default. An instance behind a proxy has to set it.
- Readiness is at `/saude/pronto`, next to `/saude/vivo`, and answers 503 when the database does not answer within three seconds. The copies of both under `/api` are gone.
- `npm run dev` starts the compiler, the server and the page together.
- Compose publishes Postgres on `127.0.0.1` only.
- The database tests run on `<name>_test`, next to the database in `DATABASE_URL`, and never on that one.
- Every dependency updated within its major version, and the minimum versions in the `package.json` files raised to match. The web bundle grew from 152 to 168 kB gzipped, most of it React 19.3 and Zod 4.6; the pages render the same.
- Dependabot opens one pull request for all security fixes instead of one per advisory, waits a week before proposing a new release, and no longer proposes types for a Node version the project does not run.

### Fixed

- The boundary rules see an import of a package of this repository. Its built folder was excluded, so `domain/` could import the contract and the check passed.
- FLUX1.1 [pro] has no price above 1440 pixels on a side, which is the most its maker takes. At 2048×2048 the arithmetic gave a gap of four times between two pictures that cannot be bought.
- Prices at DeepInfra follow what its own pages say. FLUX.1 [schnell] was shown at the price of one step and FLUX.2 [pro] at half price; 17 withdrawn models were still listed, one of them as the cheapest of all.
- A surcharge at fal is no longer taken for the price. Nano Banana 2 showed $0.015, which is what a web search adds, and costs $0.08.
- The 344 fal models shown as "this provider does not publish a price" are read from the page where fal publishes it.
- A row compares one model with itself. Qwen-Image was in one row with Qwen-Image-3.0-Pro, and FLUX.1 [dev] with three models built on top of it.
- A price older than 30 days no longer leads the ranking.
- `npm run dev`, `npm run migrar` and `npm run coletar` start on a fresh clone and read `.env`.
- The page opens over plain HTTP at any address, not only on localhost.
- The server keeps running when Postgres restarts, and reconnects by itself.
- The Docker build no longer picks up `.env`, or a `node_modules` installed on another system.
- CI no longer fails at random. Two test files shared one database while running in parallel; they now run one at a time, and an overlap stops with a message that says so.

### Security

- Sign-in and registration have their own limits: 10 attempts per address and 30 per e-mail in 15 minutes.
- `npm audit` went from 26 findings to 0. Half came from the `shadcn` command line tool, which was a runtime dependency because of one stylesheet import. The part of it in use now lives in the repository.

### Not yet true

- No image is generated. There is no provider adapter, queue, worker, gallery or ledger. The next milestone is one image from one model, with its cost taken out of the cap ([docs/STUDIO.md](docs/STUDIO.md)).
- Ten providers in the plan have no price in the index.
- No price was compared with an invoice.

[Unreleased]: https://github.com/Navesz/prumo/commits/main
