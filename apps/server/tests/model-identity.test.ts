import { describe, expect, it } from 'vitest'
import { identifyModel, knownFamilies } from '../src/domain/model-identity.js'

/**
 * The tests that decide whether the price comparison is trustworthy.
 *
 * A false match here is not a cosmetic bug: it tells somebody they can pay
 * US$ 0.0005 for a model that actually costs US$ 0.009, and they find out from
 * their invoice. So the bar is asymmetric — missing a match is fine, inventing
 * one is not.
 */

describe('recognising the same model across providers', () => {
  it('matches the pair the whole product exists to show', () => {
    // fal's title and DeepInfra's model_name for the same weights.
    const fal = identifyModel('FLUX.1 [schnell]', 'fal-ai/flux/schnell')
    const deepinfra = identifyModel('black-forest-labs/FLUX-1-schnell')

    expect(fal.key).toBe('flux.1-schnell')
    expect(deepinfra.key).toBe(fal.key)
    expect(fal.maker).toBe('Black Forest Labs')
  })

  it('matches FLUX.2, which is where the real cross-provider data is today', () => {
    expect(identifyModel('FLUX.2 [dev]').key).toBe('flux.2-dev')
    expect(identifyModel('black-forest-labs/FLUX-2-dev').key).toBe('flux.2-dev')
    expect(identifyModel('FLUX.2 [klein] 4B', 'fal-ai/flux-2/klein/4b').key).toBe('flux.2-klein-4b')
    expect(identifyModel('black-forest-labs/FLUX-2-klein-4b').key).toBe('flux.2-klein-4b')
  })

  it('keeps the base weights apart from the distilled ones', () => {
    // This file used to say they were the same model. Black Forest Labs' own cards say
    // otherwise: klein 4B is distilled and runs in 4 steps, klein base 4B is "Undistilled"
    // and runs in 50.
    expect(identifyModel('FLUX.2 [klein] 4B Base').key).toBe('flux.2-klein-4b-base')
    expect(identifyModel('FLUX.2 [klein] 9B Base').key).not.toBe(
      identifyModel('black-forest-labs/FLUX-2-klein-9b').key,
    )
  })

  it('does not put two versions in one row', () => {
    // The names on the screen on 2026-12-24, when one row said "o mais caro custa 1,7x"
    // about the first four of them.
    const names = [
      ['Qwen Image', 'fal-ai/qwen-image'],
      ['Qwen Image 2512', 'fal-ai/qwen-image-2512'],
      ['Qwen Image Layered', 'fal-ai/qwen-image-layered'],
      ['Qwen/Qwen-Image-3.0-Pro', 'Qwen/Qwen-Image-3.0-Pro'],
      ['Qwen Image 3 Text to Image', 'alibaba/qwen-image-3/text-to-image'],
      ['Seedream 5.0 Pro Text to Image', 'bytedance/seedream/v5/pro/text-to-image'],
      ['Seedream 5.5 Text to Image', 'bytedance/seedream/v5.5/text-to-image'],
      ['Nano Banana 2', 'fal-ai/nano-banana-2'],
      ['Nano Banana 2.1', 'google/nano-banana-2.1'],
      ['Nano Banana 3', 'google/nano-banana-3'],
      ['GPT Image 2 API', 'openai/gpt-image-2'],
      ['GPT Image 2.5 Flare Text to Image', 'openai/gpt-image-2.5/flare/text-to-image'],
      ['FLUX.1 [dev]', 'fal-ai/flux/dev'],
      ['FLUX.1 Krea [dev]', 'fal-ai/flux/krea'],
      ['FLUX.1 SRPO [dev]', 'fal-ai/flux/srpo'],
      ['FLUX.1 [dev] with LoRAs', 'fal-ai/flux-lora'],
      ['FLUX1.1 [pro]', 'fal-ai/flux-pro/v1.1'],
      ['Juggernaut Flux Pro', 'rundiffusion-fal/juggernaut-flux/pro'],
    ] as const
    const keys = names.map(([name, id]) => identifyModel(name, id).key)
    expect(new Set(keys).size).toBe(names.length)
  })

  it('reads what the path says and the title leaves out', () => {
    // Same title, different price: the LoRA route costs more.
    expect(identifyModel('Qwen Image 2512', 'fal-ai/qwen-image-2512').key).toBe('qwen-image-2512')
    expect(identifyModel('Qwen Image 2512', 'fal-ai/qwen-image-2512/lora').matchedBy).toBe(
      'unresolved',
    )
    // Half price, because it runs later.
    expect(
      identifyModel(
        'Google: Nano Banana 2 (Gemini 3.1 Flash Image)',
        'google/gemini-3.1-flash-image:batch',
      ).matchedBy,
    ).toBe('unresolved')
  })

  it('knows a model by the two names its maker gives it', () => {
    const names = [
      'google/nano-banana-pro',
      'google/gemini-3-pro-image',
      'Gemini 3 Pro Image Preview',
      'Google: Nano Banana Pro (Gemini 3 Pro Image)',
    ]
    expect(new Set(names.map((name) => identifyModel(name).key))).toEqual(
      new Set(['nano-banana-pro']),
    )
  })

  it('treats 5.0 and 5 as one version, and 5.5 as another', () => {
    expect(identifyModel('ByteDance/Seedream-5.0-Pro').key).toBe('seedream-5-pro')
    expect(identifyModel('Seedream 5 Pro').key).toBe('seedream-5-pro')
    expect(identifyModel('ByteDance/Seedream-5.5').key).toBe('seedream-5.5')
  })

  it('knows how many steps schnell runs in', () => {
    expect(identifyModel('black-forest-labs/FLUX-1-schnell').usualSteps).toBe(4)
    expect(identifyModel('black-forest-labs/FLUX-1-dev').usualSteps).toBeUndefined()
  })

  it('does NOT confuse variants that cost different amounts', () => {
    // The failure that would matter. schnell is US$ 0.0005 on DeepInfra and dev
    // is US$ 0.009 — eighteen times more. Collapsing them would be a lie with a
    // price tag on it.
    const schnell = identifyModel('FLUX.1 [schnell]')
    const dev = identifyModel('FLUX.1 [dev]')
    const kontext = identifyModel('black-forest-labs/FLUX.1-Kontext-dev')

    expect(schnell.key).not.toBe(dev.key)
    expect(dev.key).not.toBe(kontext.key)
    expect(kontext.key).toBe('flux.1-kontext-dev')
  })

  it('does not let a general rule swallow a more specific one', () => {
    // With patterns, `flux.2` matched "FLUX.2 [klein]" too, and only the order of the
    // table stopped it. With whole names there is nothing to order.
    expect(identifyModel('FLUX.2 [klein] 9B').key).toBe('flux.2-klein-9b')
    expect(identifyModel('FLUX.2 [flex]').key).toBe('flux.2-flex')
    expect(identifyModel('FLUX.2 Pro').key).toBe('flux.2-pro')
  })

  it('strips the task from the name, because a task is not a model', () => {
    // fal lists the same weights under several endpoints. Left in, "Text to
    // Image" and "Image to Image" would split one model into rows that cannot be
    // compared to anything.
    const t2i = identifyModel('Ideogram V4.0 Text to Image', 'fal-ai/ideogram/v4')
    const i2i = identifyModel('Ideogram V4.0q Image to Image', 'fal-ai/ideogram/v4/image-to-image')

    expect(t2i.key).toBe('ideogram-v4')
    expect(i2i.key).toBe(t2i.key)
  })

  it('refuses the match when a qualifier is left over', () => {
    // A guarda que existe porque a tela chegou a exibir estas três mentiras com
    // número: fal `Qwen Image` US$ 20 contra DeepInfra `Qwen-Image-Max` US$ 75,
    // anunciado como "3,8× mais caro" sobre dois modelos diferentes.
    expect(identifyModel('Qwen Image').key).toBe('qwen-image')
    expect(identifyModel('Qwen/Qwen-Image-Max').matchedBy).toBe('unresolved')
    expect(identifyModel('FLUX 2 Pro Outpaint').matchedBy).toBe('unresolved')
    expect(identifyModel('Ideogram V4.0q Text to Image (LoRA)').matchedBy).toBe('unresolved')
  })

  it('does not let the guard reject a name the rule fully explains', () => {
    // `edit` is never ignored in a name. Qwen-Image Edit matches because it is a model of
    // its own and is written down as one.
    expect(identifyModel('Qwen-Image Edit').key).toBe('qwen-image-edit')
    expect(identifyModel('SDXL Turbo').key).toBe('sdxl-turbo')
  })

  it('separa as variantes de FLUX.2 que um coringa juntava', () => {
    // `/flux.*2/` engolia tudo: `FLUX 2 Lora` (fal, US$ 21) e `FLUX-2-max`
    // (DeepInfra, US$ 100) saíram na mesma linha dizendo "4,8× mais caro".
    const chaves = [
      identifyModel('black-forest-labs/FLUX-2-max').key,
      identifyModel('FLUX 2 Flash').key,
      identifyModel('FLUX 2 Turbo').key,
      identifyModel('FLUX 2 Lora Gallery Realism').key,
    ]

    expect(new Set(chaves).size).toBe(chaves.length)
    expect(chaves[0]).toBe('flux.2-max')
    expect(identifyModel('FLUX 2 Lora Gallery Realism').matchedBy).toBe('unresolved')
  })

  it('reads the endpoint id when the display name says nothing useful', () => {
    // Two real titles where the version, or the variant, is only in the path. Both are
    // written down one by one: a path is not guessed at.
    expect(identifyModel('Ideogram Text to Image', 'fal-ai/ideogram/v3').key).toBe('ideogram-v3')
    expect(identifyModel('FLUX 2', 'fal-ai/flux-2').key).toBe('flux.2-dev')

    // This one used to count as Ideogram V4. It is a faster route at 70% of the price.
    expect(identifyModel('V4.0q [fast]', 'ideogram/v4/fast').matchedBy).toBe('unresolved')
  })

  it('matches the other families that appear at more than one provider', () => {
    expect(identifyModel('Nano Banana Pro').key).toBe('nano-banana-pro')
    expect(identifyModel('google/nano-banana-2').key).toBe('nano-banana-2')
    expect(identifyModel('Qwen-Image Edit').key).toBe('qwen-image-edit')
    expect(identifyModel('Qwen/Qwen-Image').key).toBe('qwen-image')
    expect(identifyModel('stabilityai/sdxl-turbo').key).toBe('sdxl-turbo')
    expect(identifyModel('ByteDance/Seedream-4').key).toBe('seedream-4')
  })

  it('leaves an unknown model alone instead of guessing', () => {
    // No match is a good answer: the model keeps its own row, which is what the
    // table does today and is never wrong.
    const unknown = identifyModel('PrunaAI/p-image')

    expect(unknown.matchedBy).toBe('unresolved')
    expect(unknown.label).toBe('PrunaAI/p-image')
    expect(unknown.maker).toBeNull()

    // And two different unknowns never collapse into each other.
    expect(unknown.key).not.toBe(identifyModel('deepseek-ai/Janus-Pro-1B').key)
  })

  it('is stable: the same name always yields the same key', () => {
    for (const name of ['FLUX.1 [schnell]', 'PrunaAI/p-image', 'Recraft V3']) {
      expect(identifyModel(name).key).toBe(identifyModel(name).key)
    }
  })

  it('offers a filter list of real families, not of raw strings', () => {
    const families = knownFamilies()

    expect(families.length).toBeGreaterThan(5)
    expect(families.map((f) => f.key)).toContain('flux')
    expect(families.every((f) => f.label !== '' && f.maker !== '')).toBe(true)
  })
})
