# The price catalogue

What each provider charges for one image, in every AI image model it lists, as data.

- `catalog.json`: the last reading. <https://navesz.github.io/prumo/catalog.json>
- `history.json`: every change since the first day. <https://navesz.github.io/prumo/history.json>

Both are written once a day by [a workflow](../../.github/workflows/index.yml), and both
are also on the `catalog-data` branch, where the history is one line per change. The
prices are read from what the providers publish. Nothing is measured, and no price has
been compared with an invoice.

The code in this folder is the arithmetic behind them. It has no dependencies, and the
server, the collectors and the page run it.

## Using it

The cheapest places to run one model, for one 1024×1024 image:

```bash
curl -s https://navesz.github.io/prumo/catalog.json |
  jq -r '.models[] | select(.model == "flux.1-dev" and .usdPerImage != null)
         | [.usdPerImage, .provider, .endpoint] | @tsv' | sort -n
```

`usdPerImage` is worked out already. For another size, use `price`.

**Look at `collectedAt` before you use a number.** The file does not say whether it is
fresh, because it cannot know when you are reading it. Prumo stops ranking a price after
30 days.

## One row

| Field                             | What it is                                                                                                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                              | `provider:endpoint`. Does not change.                                                                                                                                       |
| `provider`, `endpoint`, `name`    | As the provider writes them.                                                                                                                                                |
| `model`, `modelName`, `maker`     | Equal in two rows only when they are the same model by exact name. `null` when nobody has confirmed which model it is.                                                      |
| `tasks`                           | `text-to-image` makes a picture. `image-tool` is film grain, upscaling, background removal. Anything else edits a picture you send.                                         |
| `price`                           | The price as the provider states it. `null` when there is none for one image.                                                                                               |
| `usdPerImage`                     | One image at 1024×1024 with what `assumes` says. A decimal in a string, exact.                                                                                              |
| `assumes`                         | `steps` that were counted, the quality `mode` (always the cheapest one), and whether `inputImage`, one picture of 1 MP that you send, is in the number.                     |
| `unpriced`                        | Why there is no price: `not_published`, `published_not_parsed`, `billed_per_token`, `billed_by_time` or `not_verified`, and a sentence. Set exactly when `price` is `null`. |
| `note`                            | What the price leaves out.                                                                                                                                                  |
| `source`, `collectedAt`, `method` | The page, the moment it was read, and how: `api` for a machine-readable list, `doc` for a page written for people.                                                          |
| `priceSince`                      | The first reading that found this same price.                                                                                                                               |
| `retiresAt`                       | The day the provider says it stops serving the route.                                                                                                                       |
| `license`, `watermark`            | As far as the provider says. `synthid` is Google's invisible watermark.                                                                                                     |

`providers` says when each one was last read. `refused` is set when a later reading failed
and was thrown away: the rows are then the last good ones. `notRead` lists the providers
nobody reads yet, so that their absence is not taken for a missing price.

## A price

Every amount is an integer in nano-USD (US$ 1 = 1,000,000,000), written as a string so
that no parser turns it into a float.

| `basis`            | The cost of one image                                             |
| ------------------ | ----------------------------------------------------------------- |
| `per_image`        | `unitNano`                                                        |
| `per_megapixel`    | `unitNano × MP`                                                   |
| `per_output_token` | `unitNano × tokensPerImage`. No cost when the count is not known. |
| `formula`          | See below. `unitNano` repeats the first amount of the formula.    |

**1 MP is 1024 × 1024 pixels**, and not a million: both fal and DeepInfra say so.
`inputImageNano`, when it is there, is added at the end.

| `formula.kind`                   | The cost of one image                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `linear_in_megapixels_and_steps` | `baseNano × MP × steps ÷ referenceSteps`                                                                                           |
| `first_megapixel_then_rest`      | `firstNano + perExtraMegapixelNano × (MP − 1)`, with the rest rounded up when `roundedUp` is true                                  |
| `started_megapixels`             | `perMegapixelNano × MP`, with MP rounded up                                                                                        |
| `by_size`                        | The `nano` of the first tier whose `upToPixels` covers the size. `null` covers any size, and past the last tier there is no price. |
| `multiplied_above_resolution`    | `baseNano`, times `multiplier` above `abovePixels`                                                                                 |

[`src/pricing.ts`](src/pricing.ts) is this table as code.

## The history

`history.json` maps each `id` to its changes, oldest first: `at`, the `price` from then
on, and `because` when there is none any more (`route_gone` when the route itself went
away). A price holds until the next line, and days without a change have no line.

## Licence

The data is under [CC BY 4.0](../../LICENSE-DATA): use it for anything, and credit
"Price and model data from Prumo (<https://github.com/Navesz/prumo>)". The code is under
[Apache-2.0](../../LICENSE).

A wrong price is worth
[an issue](https://github.com/Navesz/prumo/issues/new?template=price_correction.yml) with
the page that says otherwise.
