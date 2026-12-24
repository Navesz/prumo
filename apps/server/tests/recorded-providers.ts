import { readFileSync } from 'node:fs'

/**
 * What the providers answered on 2026-12-24, and a `fetch` that answers it again.
 *
 * The payloads were recorded, trimmed to the fields the collectors read, and saved in
 * `fixtures/`. No test calls a provider.
 */

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), 'utf8')) as T
}

interface FalItem {
  id: string
  category?: string
  page?: string
  pricingInfoOverride?: string
}
export const sentences = fixture<{ 'text-to-image': FalItem[]; 'image-to-image': FalItem[] }>(
  'fal-sentences',
)
export const pricePages = fixture<{ models: FalItem[] }>('fal-price-pages').models
export const deepInfra = fixture<{ models: Array<{ model_name: string; pricing: object }> }>(
  'deepinfra-models',
).models

const SCHEDULES: Record<string, string> = {
  'black-forest-labs/FLUX-2-pro':
    '<p><strong>Output: The first megapixel is charged $0.03 and then each subsequent MP will be charged $0.015</strong></p>',
  'black-forest-labs/FLUX-2-max':
    '<p><strong>Output: The first megapixel is charged $0.07 and then each subsequent MP will be charged $0.03</strong></p>',
}

/** Answers like the two providers did, and 404 for anything the collectors made up. */
export const recorded: typeof globalThis.fetch = async (input) => {
  const url = new URL(String(input))
  const json = (body: unknown) => new Response(JSON.stringify(body))

  if (url.href.startsWith('https://fal.ai/api/models?')) {
    const category = url.searchParams.get('categories') as 'text-to-image' | 'image-to-image'
    const items = [
      ...sentences[category],
      ...pricePages.filter((m) => m.category === category).map((m) => ({ ...m, page: undefined })),
    ]
    // Two pages, so a collector that stops after the first one is caught.
    const half = Math.ceil(items.length / 2)
    const page = Number(url.searchParams.get('page'))
    return json({ items: items.slice((page - 1) * half, page * half), pages: 2 })
  }

  const priced = /^https:\/\/fal\.ai\/models\/(.+)\/llms\.txt$/.exec(url.href)?.[1]
  const page = pricePages.find((m) => m.id === priced)?.page
  if (page !== undefined) return new Response(page)

  if (url.href === 'https://api.deepinfra.com/models/list') return json(deepInfra)
  const schedule = SCHEDULES[url.pathname.slice(1)]
  if (url.host === 'deepinfra.com' && schedule !== undefined) return new Response(schedule)

  if (url.href === 'https://openrouter.ai/api/v1/models') {
    return json({
      data: [
        {
          id: 'google/gemini-3.1-flash-image',
          name: 'Google: Nano Banana 2 (Gemini 3.1 Flash Image)',
          architecture: { output_modalities: ['image', 'text'] },
          pricing: { image_output: '0.00006' },
        },
      ],
    })
  }

  return new Response('not found', { status: 404 })
}
