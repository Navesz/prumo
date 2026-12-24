import { createORPCClient, ORPCError } from '@orpc/client'
import { OpenAPILink } from '@orpc/openapi-client/fetch'
import type { ContractRouterClient } from '@orpc/contract'
import { contract } from '@prumo/contract'

/**
 * The typed client.
 *
 * It is built from the CONTRACT, not from the server implementation. A path, a
 * status or a schema that drifts on the server is a compile error here — which is
 * the entire reason the contract package exists.
 */
const link = new OpenAPILink(contract, {
  url: `${window.location.origin}/api`,
  // The session cookie is host-only, so the browser attaches it on its own. There
  // is no token in JavaScript to steal.
  fetch: (request, init) => globalThis.fetch(request, { ...init, credentials: 'same-origin' }),
})

export const api: ContractRouterClient<typeof contract> = createORPCClient(link)

/** The code the server puts on every failure it knows about. */
export const errorCode = (cause: unknown): string | null =>
  cause instanceof ORPCError ? String(cause.code) : null
