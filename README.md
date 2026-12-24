# Prumo

**What each provider charges for one AI image, with the source and the date of every price.**

**[Open the price index](https://navesz.github.io/prumo/)** · [Leia em português](README.pt-BR.md)

<a href="https://navesz.github.io/prumo/">
  <picture>
    <source media="(max-width: 600px) and (prefers-reduced-motion: reduce)" srcset="docs/media/price-index-phone.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/price-index.png">
    <source media="(max-width: 600px)" srcset="docs/media/price-index-phone.gif">
    <img src="docs/media/price-index.gif" alt="The price index, read on December 24, 2026. The size changes from 1024 × 1024 to 512 × 512, and FLUX.1 [dev] moves to the first row: $2.25 for a thousand images at DeepInfra and $25.00 at fal.ai, 11 times as much. At 1536 × 1536 it is 3.7 times.">
  </picture>
</a>

The same model can cost more at one provider than at another. One 1024×1024 image from FLUX.2
[klein] 9B costs **$0.006** at [fal](https://fal.ai/models/fal-ai/flux-2/klein/9b/llms.txt) and
**$0.015** at [DeepInfra](https://deepinfra.com/black-forest-labs/FLUX-2-klein-9b), 2.5 times
as much. Both pages were read on 2026-12-24.

## A price is a formula

There is no single "price per image" to compare. This is FLUX.1 [dev], on the same day:

| One image    | [DeepInfra](https://deepinfra.com/black-forest-labs/FLUX-1-dev) | [fal](https://fal.ai/models/fal-ai/flux/dev) | Gap  |
| ------------ | --------------------------------------------------------------- | -------------------------------------------- | ---- |
| **the rule** | $0.009 × (width ÷ 1024) × (height ÷ 1024) × (steps ÷ 25)        | $0.025 per megapixel, rounded up             |      |
| 512 × 512    | $0.00225                                                        | $0.025                                       | 11×  |
| 1024 × 1024  | $0.009                                                          | $0.025                                       | 2.8× |
| 1536 × 1536  | $0.02025                                                        | $0.075                                       | 3.7× |

DeepInfra has announced that it stops serving this model on 2027-01-31, and the page says so
next to the price. Prumo stores the rule and works out the cost at your size. For a number to
be on the page:

- It has a source, the date it was read and how it was read. After 30 days it leaves the
  ranking.
- A price written in words counts only when the whole text was understood. If not, the row
  has no price and [says why](adr/0015-a-price-is-read-whole-or-not-at-all.md).
- Two offers are compared only when they are the same model, for the same job.

The prices are what the providers publish. None was compared with an invoice, so look at the
source before you spend.

## What works today

- **The price index.** On 2026-12-24: 608 models at fal, DeepInfra and OpenRouter, 469 of
  them with the cost of one image, 15 sold by two of the three. A workflow reads the
  providers once a day.
- **The data**, free to use: [below](#use-the-data).
- **Your own copy**, in Docker: the same index, plus accounts, an encrypted vault for your
  provider keys, and a monthly and a daily spending cap.

## What does not

- **It does not make images yet.** That is the [studio](docs/STUDIO.md), which comes next:
  one prompt sent to several models with your own keys, the cost on the screen before you
  click, and a database that refuses what would go over your cap. The vault and the cap are
  built and tested. Until the studio exists, nothing in Prumo spends.
- **Ten providers are not read yet:** Replicate, Runware, Black Forest Labs, OpenAI, Google,
  KIE.ai, WaveSpeed, Together, Novita and Segmind.

## Use the data

Everything on the page is in one file, under CC BY 4.0. The format is in
[packages/catalog](packages/catalog/README.md), and `history.json` has every change.

<!-- data: CI runs this block on every pull request, against the page it built -->

```bash
curl -s https://navesz.github.io/prumo/catalog.json |
  jq -r '.models[] | select(.model == "flux.2-klein-9b" and .tasks[0] == "text-to-image")
         | [.usdPerImage, .provider, .collectedAt[:10]] | @tsv' | sort -n
```

```text
0.006   fal         2026-12-24
0.015   deepinfra   2026-12-24
```

## Run your own copy

It needs Docker with Compose v2, and any recent Node to write the `.env` file.

<!-- quick-start: CI runs this block on every pull request, from the third line on -->

```bash
git clone https://github.com/Navesz/prumo.git
cd prumo
node scripts/create-env.mjs      # writes .env with two new secrets
docker compose up -d --wait
```

Open <http://localhost:3000>. The first account you create owns the instance, and
registration closes after it. The index starts empty. This fills it, with no key:

<!-- fill: CI runs this block on every pull request, with recorded answers -->

```bash
docker compose exec prumo node scripts/coletar.mjs
```

- **`PRUMO_KEK`, in `.env`, opens every stored key.** Lose it and they are gone. Keep a copy
  away from the database backup, because the two together are the whole vault.
- **From another machine**, the index opens anywhere and signing in needs HTTPS.
  [.env.example](.env.example) says what to set.
- **Without Node**, copy `.env.example` to `.env` and fill `PRUMO_KEK` and `PRUMO_PEPPER`
  with `openssl rand -base64 32`, one run for each.

## Before you paste a key

**Whoever runs an instance can read the keys stored in it.** The encryption protects a leaked
database or a lost backup. It does not protect you from the operator, or from somebody who
breaks into the server. Create a key only for Prumo, with a spending limit at the provider if
it has one, and revoke it there when you stop. [SECURITY.md](SECURITY.md) has the threat
model and where to report a hole.

## Contribute

- **A wrong price:** [open this form](https://github.com/Navesz/prumo/issues/new?template=price_correction.yml)
  with the page that says otherwise.
- **A provider that is not read:** [this one](https://github.com/Navesz/prumo/issues/new?template=new_provider.yml).
- **Code:** [CONTRIBUTING.md](CONTRIBUTING.md) has the commands and the rules, and
  [adr/](adr/README.md) has the decisions. The [plan](PLANO.md) is in Portuguese.

The code is under [Apache-2.0](LICENSE) and the prices are under [CC BY 4.0](LICENSE-DATA).
What comes from others is in [THIRD_PARTY.md](THIRD_PARTY.md).
