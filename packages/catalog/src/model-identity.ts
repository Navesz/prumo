/**
 * Recognising that two providers are selling the same model.
 *
 * This is the product's reason to exist. fal calls it "FLUX.1 [schnell]"; DeepInfra
 * calls it "black-forest-labs/FLUX-1-schnell". Same weights, same output, different
 * price, and a table that shows them as two unrelated rows hides the fact the whole
 * index was built to surface.
 *
 * Pure: no clock, no I/O, no network. A name goes in, an identity comes out.
 *
 * ## Why this is a list of exact names
 *
 * There is no derivable id across providers. A path at WaveSpeed, a bare string at
 * KIE, a versioned AIR at Runware, `owner/name` plus a hash at Replicate.
 *
 * This file used to match with patterns, guarded by a list of words that mean
 * "another model". The list was always one word behind. On 2026-12-24 it put Qwen-Image
 * and Qwen-Image-3.0-Pro in one row, FLUX.1 [dev] together with Krea, SRPO and the LoRA
 * routes, and GPT Image 2, 2.5 and 2.6 under one name.
 *
 * So the test is turned around. After dropping punctuation, the maker and the words that
 * only name a task, what is left must be EXACTLY one of the names below. A version, a
 * size or a suffix nobody wrote down is not ignored: the model stays unresolved and
 * keeps its own row, which is never wrong. Missing a match costs a comparison. Inventing
 * one tells somebody they can pay US$ 0.002 for a model that costs US$ 0.025, and they
 * find out from their invoice.
 */

export interface ModelIdentity {
  /** Stable key for grouping. `flux.1-schnell`, `nano-banana-pro`. */
  readonly key: string
  /** What a person calls it. `FLUX.1 [schnell]`. */
  readonly label: string
  /** Who made the weights, when it is known. */
  readonly maker: string | null
  /** How the match was made, so the screen can be honest about confidence. */
  readonly matchedBy: 'known-family' | 'unresolved'
  /** How many steps this model is made to run in, when that was read somewhere. */
  readonly usualSteps?: number
  /** The longest side the maker's own API accepts, in pixels, when that was read somewhere. */
  readonly maxSide?: number
}

interface KnownModel {
  readonly key: string
  readonly label: string
  /** Every way a provider writes it. Compared whole, after `reduce`. */
  readonly names: readonly string[]
  /**
   * Endpoints whose title does not say which model runs behind them. Each one is here
   * because the provider's own page says so.
   */
  readonly endpoints?: readonly string[]
  readonly usualSteps?: number
  /** Only for a model that every provider passes on from its maker. */
  readonly maxSide?: number
}

interface Family {
  readonly key: string
  readonly label: string
  readonly maker: string
  readonly models: readonly KnownModel[]
}

const FAMILIES: readonly Family[] = [
  {
    key: 'flux',
    label: 'FLUX',
    maker: 'Black Forest Labs',
    models: [
      {
        key: 'flux.1-schnell',
        label: 'FLUX.1 [schnell]',
        names: ['FLUX.1 schnell'],
        // Black Forest Labs' model card runs it with num_inference_steps=4, and 4 is fal's
        // default. Read on 2026-12-24:
        // https://github.com/black-forest-labs/flux/blob/main/model_cards/FLUX.1-schnell.md
        // https://fal.ai/models/fal-ai/flux/schnell/llms.txt
        // DeepInfra defaults to 1 and bills every step.
        usualSteps: 4,
      },
      { key: 'flux.1-dev', label: 'FLUX.1 [dev]', names: ['FLUX.1 dev'] },
      { key: 'flux.1-krea-dev', label: 'FLUX.1 Krea [dev]', names: ['FLUX.1 Krea dev'] },
      { key: 'flux.1-pro', label: 'FLUX.1 [pro]', names: ['FLUX.1 pro'] },
      {
        key: 'flux.1.1-pro',
        label: 'FLUX1.1 [pro]',
        names: ['FLUX1.1 pro'],
        // The weights are not public, so fal and DeepInfra pass the request on to Black
        // Forest Labs, whose API takes 256 to 1440 on each side. Without this, 2048x2048
        // was "4x the price" at fal, for a picture nobody can buy. Read on 2026-12-24,
        // /v1/flux-pro-1.1 in https://api.bfl.ai/openapi.json
        maxSide: 1440,
      },
      {
        key: 'flux.1.1-pro-ultra',
        label: 'FLUX1.1 [pro] ultra',
        names: ['FLUX1.1 pro ultra'],
      },
      {
        key: 'flux.1-kontext-dev',
        label: 'FLUX.1 Kontext [dev]',
        names: ['FLUX.1 Kontext dev'],
      },
      {
        key: 'flux.1-kontext-pro',
        label: 'FLUX.1 Kontext [pro]',
        names: ['FLUX.1 Kontext pro'],
      },
      {
        key: 'flux.1-kontext-max',
        label: 'FLUX.1 Kontext [max]',
        names: ['FLUX.1 Kontext max'],
      },
      // "Base" is not a synonym. The 4B card calls itself distilled and runs in 4 steps;
      // the base card says "Undistilled" and runs in 50. Read on 2026-12-24:
      // https://huggingface.co/black-forest-labs/FLUX.2-klein-4B
      // https://huggingface.co/black-forest-labs/FLUX.2-klein-base-4B
      { key: 'flux.2-klein-4b', label: 'FLUX.2 [klein] 4B', names: ['FLUX.2 klein 4B'] },
      {
        key: 'flux.2-klein-4b-base',
        label: 'FLUX.2 [klein] 4B Base',
        names: ['FLUX.2 klein 4B Base', 'FLUX.2 klein base 4B'],
      },
      { key: 'flux.2-klein-9b', label: 'FLUX.2 [klein] 9B', names: ['FLUX.2 klein 9B'] },
      {
        key: 'flux.2-klein-9b-base',
        label: 'FLUX.2 [klein] 9B Base',
        names: ['FLUX.2 klein 9B Base', 'FLUX.2 klein base 9B'],
      },
      {
        key: 'flux.2-dev',
        label: 'FLUX.2 [dev]',
        names: ['FLUX.2 dev'],
        // Titled "FLUX 2"; the page says "Text-to-image generation with FLUX.2 [dev]".
        endpoints: ['fal-ai/flux-2'],
      },
      { key: 'flux.2-pro', label: 'FLUX.2 [pro]', names: ['FLUX.2 pro'] },
      { key: 'flux.2-flex', label: 'FLUX.2 [flex]', names: ['FLUX.2 flex'] },
      { key: 'flux.2-max', label: 'FLUX.2 [max]', names: ['FLUX.2 max'] },
      { key: 'flux.2-flash', label: 'FLUX.2 [flash]', names: ['FLUX.2 flash'] },
      { key: 'flux.2-turbo', label: 'FLUX.2 [turbo]', names: ['FLUX.2 turbo'] },
      { key: 'flux.3', label: 'FLUX.3', names: ['FLUX.3', 'FLUX 3 Image'] },
      { key: 'flux.3-klein', label: 'FLUX.3 [klein]', names: ['FLUX.3 klein'] },
      { key: 'flux.3.1', label: 'FLUX.3.1', names: ['FLUX 3.1', 'FLUX 3.1 Image'] },
    ],
  },
  {
    // Google gives each of these two names, and providers list either or both. fal's page
    // for gemini-3.1-flash-image-preview says "a.k.a Nano Banana 2", and the one for
    // gemini-3-pro-image-preview says "a.k.a Nano Banana Pro".
    key: 'nano-banana',
    label: 'Nano Banana',
    maker: 'Google',
    models: [
      {
        key: 'nano-banana',
        label: 'Nano Banana',
        names: [
          'Nano Banana',
          'Gemini 2.5 Flash Image',
          'Nano Banana (Gemini 2.5 Flash Image)',
          // How fal writes it in the path: fal-ai/gemini-25-flash-image.
          'Gemini 25 Flash Image',
        ],
      },
      {
        key: 'nano-banana-2',
        label: 'Nano Banana 2',
        names: [
          'Nano Banana 2',
          'Gemini 3.1 Flash Image',
          'Nano Banana 2 (Gemini 3.1 Flash Image)',
        ],
      },
      {
        key: 'nano-banana-2-lite',
        label: 'Nano Banana 2 Lite',
        names: [
          'Nano Banana 2 Lite',
          'Gemini 3.1 Flash Lite Image',
          'Nano Banana 2 Lite (Gemini 3.1 Flash Lite Image)',
        ],
      },
      {
        key: 'nano-banana-pro',
        label: 'Nano Banana Pro',
        names: ['Nano Banana Pro', 'Gemini 3 Pro Image', 'Nano Banana Pro (Gemini 3 Pro Image)'],
      },
      {
        key: 'nano-banana-2.1',
        label: 'Nano Banana 2.1',
        names: ['Nano Banana 2.1', 'Gemini Nano Banana 2.1'],
      },
      {
        key: 'nano-banana-3',
        label: 'Nano Banana 3',
        names: ['Nano Banana 3', 'Gemini Nano Banana 3'],
      },
    ],
  },
  {
    key: 'qwen-image',
    label: 'Qwen-Image',
    maker: 'Alibaba',
    models: [
      { key: 'qwen-image', label: 'Qwen-Image', names: ['Qwen Image'] },
      { key: 'qwen-image-2512', label: 'Qwen-Image 2512', names: ['Qwen Image 2512'] },
      { key: 'qwen-image-layered', label: 'Qwen-Image Layered', names: ['Qwen Image Layered'] },
      { key: 'qwen-image-3', label: 'Qwen-Image 3', names: ['Qwen Image 3'] },
      { key: 'qwen-image-3-pro', label: 'Qwen-Image 3 Pro', names: ['Qwen Image 3 Pro'] },
      { key: 'qwen-image-edit', label: 'Qwen-Image Edit', names: ['Qwen Image Edit'] },
      {
        key: 'qwen-image-edit-2509',
        label: 'Qwen-Image Edit 2509',
        names: ['Qwen Image Edit 2509'],
      },
      {
        key: 'qwen-image-edit-2511',
        label: 'Qwen-Image Edit 2511',
        names: ['Qwen Image Edit 2511'],
      },
    ],
  },
  {
    key: 'seedream',
    label: 'Seedream',
    maker: 'ByteDance',
    models: [
      { key: 'seedream-3', label: 'Seedream 3', names: ['Seedream 3'] },
      { key: 'seedream-4', label: 'Seedream 4', names: ['Seedream 4'] },
      { key: 'seedream-4.5', label: 'Seedream 4.5', names: ['Seedream 4.5'] },
      { key: 'seedream-5-pro', label: 'Seedream 5 Pro', names: ['Seedream 5 Pro'] },
      { key: 'seedream-5.5', label: 'Seedream 5.5', names: ['Seedream 5.5'] },
    ],
  },
  {
    key: 'ideogram',
    label: 'Ideogram',
    maker: 'Ideogram',
    models: [
      {
        key: 'ideogram-v3',
        label: 'Ideogram V3',
        names: ['Ideogram V3'],
        // Titled "Ideogram Text to Image", with the version only in the path.
        endpoints: ['fal-ai/ideogram/v3'],
      },
      // fal titles the image-to-image route of the same endpoint "V4.0q".
      { key: 'ideogram-v4', label: 'Ideogram V4', names: ['Ideogram V4', 'Ideogram V4.0q'] },
      { key: 'ideogram-v4.5', label: 'Ideogram V4.5', names: ['Ideogram V4.5'] },
      { key: 'ideogram-v4.6', label: 'Ideogram V4.6', names: ['Ideogram V4.6'] },
    ],
  },
  {
    key: 'sdxl',
    label: 'SDXL',
    maker: 'Stability AI',
    models: [
      { key: 'sdxl', label: 'SDXL', names: ['SDXL', 'Stable Diffusion XL'] },
      {
        key: 'sdxl-turbo',
        label: 'SDXL Turbo',
        names: ['SDXL Turbo', 'Stable Diffusion XL Turbo'],
      },
    ],
  },
  {
    key: 'gpt-image',
    label: 'GPT Image',
    maker: 'OpenAI',
    models: [
      { key: 'gpt-image-1', label: 'GPT Image 1', names: ['GPT Image 1'] },
      { key: 'gpt-image-2', label: 'GPT Image 2', names: ['GPT Image 2'] },
    ],
  },
  {
    key: 'recraft',
    label: 'Recraft',
    maker: 'Recraft',
    models: [
      { key: 'recraft-v3', label: 'Recraft V3', names: ['Recraft V3'] },
      { key: 'recraft-v4', label: 'Recraft V4', names: ['Recraft V4'] },
      { key: 'recraft-v4-pro', label: 'Recraft V4 Pro', names: ['Recraft V4 Pro'] },
      { key: 'recraft-v4.1', label: 'Recraft V4.1', names: ['Recraft V4.1'] },
    ],
  },
  {
    key: 'fibo',
    label: 'FIBO',
    maker: 'Bria',
    models: [{ key: 'fibo-2', label: 'FIBO 2', names: ['Fibo 2'] }],
  },
  {
    key: 'imagen',
    label: 'Imagen',
    maker: 'Google',
    models: [{ key: 'imagen-4', label: 'Imagen 4', names: ['Imagen 4'] }],
  },
]

/**
 * Words that say what a route DOES, or who made the model. Never which model it is.
 *
 * Short on purpose, because everything here is ignored for good. `edit`, `lora`,
 * `fast`, `inpainting`, `max` and `base` are not in it: each one names something with a
 * price of its own.
 */
const IGNORED =
  /\b(?:text to image|image to image|t2i|i2i|txt2img|img2img|api|endpoint|preview|latest|generate|black forest labs|blackforestlabs|bytedance|stabilityai|stability ai)\b/g

/**
 * The same, for the path of an endpoint. `edit` is allowed here and only here: in
 * `fal-ai/flux-2/klein/4b/edit` it is the route that takes a picture, on the same
 * weights. The index compares a route only with routes that do the same job.
 */
const IGNORED_IN_PATH = /\b(?:fal ai|edit|alibaba|google|openai|bria|qwen(?= qwen))\b/g

/** `black-forest-labs/FLUX-1-schnell` and `FLUX.1 [schnell]` both become `flux 1 schnell`. */
function reduce(text: string): string {
  return (
    text
      .toLowerCase()
      // "Google: Nano Banana 2" is the maker, a colon, and the name.
      .replace(/^[a-z0-9 .-]+:\s+/, '')
      .replace(/[^a-z0-9.]+/g, ' ')
      // "flux.1" and "flux1.1" write the version against the name.
      .replace(/([a-z])\.(?=\d)/g, '$1 ')
      .replace(/\bflux(?=\d)/g, 'flux ')
      .replace(/\bv(?=\d)/g, '')
      // 3.0 and 3 are the same version.
      .replace(/\b(\d+)\.0\b(?!\.)/g, '$1')
      .replace(IGNORED, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

const BY_NAME = new Map<string, { family: Family; model: KnownModel }>()
const BY_ENDPOINT = new Map<string, { family: Family; model: KnownModel }>()

for (const family of FAMILIES) {
  for (const model of family.models) {
    for (const name of model.names) BY_NAME.set(reduce(name), { family, model })
    for (const endpoint of model.endpoints ?? []) BY_ENDPOINT.set(endpoint, { family, model })
  }
}

/**
 * Whether the path says something the title left out.
 *
 * fal titles `qwen-image-2512` and `qwen-image-2512/lora` the same and charges them
 * differently. The word that tells them apart is only in the path.
 */
function pathAgrees(endpointId: string, model: KnownModel): boolean {
  const known = new Set(model.names.flatMap((name) => reduce(name).split(' ')))
  return reduce(endpointId)
    .replace(IGNORED_IN_PATH, ' ')
    .split(' ')
    .every((word) => word === '' || known.has(word))
}

export function identifyModel(rawName: string, endpointId?: string): ModelIdentity {
  // `ByteDance/Seedream-4` is an owner and a name. The owner is not part of the model.
  const name = reduce(rawName.replace(/^[\w.-]+\/(?=[^/]+$)/, ''))

  const found =
    (endpointId === undefined ? undefined : BY_ENDPOINT.get(endpointId)) ?? BY_NAME.get(name)

  if (found) {
    const { family, model } = found
    const agrees =
      endpointId === undefined || BY_ENDPOINT.has(endpointId) || pathAgrees(endpointId, model)

    if (agrees) {
      return {
        key: model.key,
        label: model.label,
        maker: family.maker,
        matchedBy: 'known-family',
        ...(model.usualSteps === undefined ? {} : { usualSteps: model.usualSteps }),
        ...(model.maxSide === undefined ? {} : { maxSide: model.maxSide }),
      }
    }
  }

  // No match is a good answer. The model keeps its own identity and its own row.
  return {
    key: `unresolved:${rawName.toLowerCase().trim()}`,
    label: rawName,
    maker: null,
    matchedBy: 'unresolved',
  }
}

/** Every family the table knows how to group, for a filter that offers real options. */
export function knownFamilies(): ReadonlyArray<{ key: string; label: string; maker: string }> {
  return FAMILIES.map((f) => ({ key: f.key, label: f.label, maker: f.maker }))
}
