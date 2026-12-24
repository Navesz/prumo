import { isIPv4 } from 'node:net'

/**
 * What the address of this instance allows.
 *
 * The price index opens anywhere. Signing in does not: behind the session cookie
 * are other companies' paid API keys, and over plain HTTP both the password and
 * the cookie can be read by whoever shares the network.
 *
 * So the rule is HTTPS, with two exceptions that somebody chose on purpose:
 * localhost, where nothing crosses a network, and a plain `http://` address that
 * the operator wrote in PRUMO_URL_PUBLICA themselves, for a network that is
 * encrypted some other way. Any other address gets a refusal that says why,
 * before the password is even checked.
 *
 * The server cannot see HTTPS by itself, since the certificate lives in the proxy
 * in front of it. PRUMO_URL_PUBLICA is how it knows.
 */
export interface PublicAddress {
  /** Secure cookies, HSTS and `upgrade-insecure-requests`. All of them or none. */
  readonly https: boolean
  /** Whether signing in from a page opened at this host has to be refused. */
  readonly refusesSignInAt: (host: string) => boolean
}

export function readPublicAddress(publicUrl: string | null): PublicAddress {
  const url = publicUrl === null ? null : new URL(publicUrl)
  const https = url?.protocol === 'https:'

  return {
    https,
    refusesSignInAt: (host) => !https && !isLoopback(host) && host !== url?.hostname,
  }
}

/** `host` comes without the port, and an IPv6 one inside brackets. */
function isLoopback(host: string): boolean {
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    // Parsed, not matched by prefix: 127.0.0.1.nip.io is a name on the internet.
    (isIPv4(host) && host.startsWith('127.'))
  )
}

/** Printed once at boot. Null when the instance is served over HTTPS. */
export function plainHttpNotice(publicUrl: string | null): string | null {
  const url = publicUrl === null ? null : new URL(publicUrl)
  if (url?.protocol === 'https:') return null

  return url === null || isLoopback(url.hostname)
    ? 'Signing in works on localhost only. To sign in from another machine, serve this over HTTPS and set PRUMO_URL_PUBLICA to its https:// address.'
    : `WARNING: ${url.origin} is plain HTTP. Passwords, sessions and provider keys cross the network unencrypted, unless something else encrypts it.`
}
