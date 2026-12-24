/**
 * Who is read, and who is not yet.
 *
 * The second list is on the screen and in `catalog.json` on purpose. A price table that
 * shows only what was easy to collect reads as "these are all the prices there are".
 */
export interface ProviderInfo {
  readonly id: string
  readonly name: string
  readonly url: string
}

/** A collector exists for each of these. */
export const READ_PROVIDERS: readonly ProviderInfo[] = [
  { id: 'fal', name: 'fal.ai', url: 'https://fal.ai' },
  { id: 'deepinfra', name: 'DeepInfra', url: 'https://deepinfra.com' },
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai' },
]

/** They sell image models too, and no code here reads their prices. */
export const UNREAD_PROVIDERS: readonly ProviderInfo[] = [
  { id: 'replicate', name: 'Replicate', url: 'https://replicate.com' },
  { id: 'runware', name: 'Runware', url: 'https://runware.ai' },
  { id: 'bfl', name: 'Black Forest Labs', url: 'https://bfl.ai' },
  { id: 'openai', name: 'OpenAI', url: 'https://openai.com' },
  { id: 'google', name: 'Google Gemini', url: 'https://ai.google.dev' },
  { id: 'kie', name: 'KIE.ai', url: 'https://kie.ai' },
  { id: 'wavespeed', name: 'WaveSpeed AI', url: 'https://wavespeed.ai' },
  { id: 'together', name: 'Together AI', url: 'https://together.ai' },
  { id: 'novita', name: 'Novita AI', url: 'https://novita.ai' },
  { id: 'segmind', name: 'Segmind', url: 'https://segmind.com' },
]

const BY_ID = new Map([...READ_PROVIDERS, ...UNREAD_PROVIDERS].map((p) => [p.id, p]))

/** The name people know it by, or the id for one that is not in the lists. */
export function providerName(id: string): string {
  return BY_ID.get(id)?.name ?? id
}
