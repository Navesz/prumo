/**
 * Which model an address is about. `path` is the part after the address of the site:
 * `model/flux.1-dev/` is about `flux.1-dev`, and anything else is the table.
 */
export function slugIn(path: string): string | null {
  const slug = /^model\/(.+?)\/?$/.exec(path)?.[1]
  if (slug === undefined) return null
  try {
    return decodeURIComponent(slug)
  } catch {
    // A broken escape in an address somebody typed. No model has that name.
    return slug
  }
}
