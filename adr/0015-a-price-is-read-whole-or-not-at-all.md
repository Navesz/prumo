# 0015 — A price is read whole, or not at all

**Status:** Accepted, 2026-12-24.

## Context

The index exists to be believed. On 2026-12-24 it was compared with the providers' own
pages, and these rows were on the screen:

- Nano Banana 2 at fal for $0.015. It costs $0.08. The other number was the surcharge
  for a web search, in the second sentence of the same paragraph.
- FLUX.1 [schnell] at DeepInfra for $0.0005. That is the price of one step.
- FLUX.2 [pro] at DeepInfra for $0.015, announced as half of what others charge. The
  same page says the first megapixel is $0.03, which is what fal charges.
- SDXL Turbo as the cheapest model of all. It had been withdrawn three weeks before.
- "This provider does not publish a price" beside 485 fal models that have one.

None of this failed. Each reader looked for a pattern, found one, and ignored the rest
of what the page said.

## Decision

**What a collector does not understand, it does not price.** A price written in words is
accepted only when every sentence around it is explained. Where the provider works an
example, the price that was read has to give the same result. Where two statements of the
same provider disagree and neither says which one holds, there is no price. (DeepInfra's
page for FLUX.2 [pro] opens with "$0.015 / image *". It does say: the asterisk is "Price
depends on the size. Details below", and the details put the first megapixel at $0.03.)

**A missing price says which kind of missing it is.** Six reasons, in the API and on the
screen: not published, published in a form that is not one image, billed per token,
billed by time, not verified, size not offered. "Not published" is used only when the
provider was read and gives none.

**A cost says what it assumes.** Three things besides the size:

- _Steps._ Each model runs at its own count, not at a global 25. The count is the one the
  provider quotes its price for. When it quotes the price of a single step, the count
  comes from a table with a source per entry, and without an entry there is no cost.
- _Mode._ When the price depends on quality or speed, the row shows the cheapest mode and
  names it.
- _Input picture._ A route that also bills the picture you send includes one of one
  megapixel.

**Two offers are compared only when they are the same thing**: the same model by exact
name, the same task, the same mode, both prices younger than thirty days.

**A collection that lost more than 30% of a provider's prices is not stored.** The last
good prices stay, with their own dates.

## Consequences

The contract goes to 0.3.0: `noCostReason` and `assumes` on each entry, and `steps` is
optional, meaning "each model at its own".

Both versions were run on the same recorded answers. The old one put a cost on 120
models: 75 kept their number, 27 got another one, 13 no longer exist, and 5 have no price
that can be stated. The new one puts a cost on 469. Most of the difference comes from
fal's `llms.txt` pages, which fal documents as the place of the exact, current price.

Models with a price at two providers went from 3 to 15. None of the three was a true
comparison.

### What we give up

- **A reworded page costs a row until somebody writes the new wording down.** That is
  the intended failure: it is visible, and it is not a wrong number.
- **One more request for each fal model without a sentence**, 344 today, five at a time,
  about a minute per collection.
- **"Cheapest mode" is not what everybody wants.** Somebody after quality sees a price
  that is not theirs, with the mode written under it.
- **The names are typed by hand.** A new model stays alone in its row until it is added.

## Reconsider if

- More than **60 of fal's price sentences** have no price, counted by the test over the
  recorded payload when it is refreshed. It was 59 of 213 on the day of this record, 28 of
  them billed per token. Then read the numbers from fal's pricing API, which needs a
  key, instead of the text.
- A sample of **ten random rows** finds one that does not match its source page.
