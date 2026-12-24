import { implement } from '@orpc/server'
import { modelId, priceToJson, UNREAD_PROVIDERS } from '@prumo/catalog'
import { contract, type PublicUser } from '@prumo/contract'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Auth } from '../app/auth.js'
import type { Budgets } from '../app/budgets.js'
import type { Catalog } from '../app/catalog.js'
import type { Credentials } from '../app/credentials.js'
import { AppError } from '../app/errors.js'
import type {
  BudgetRecord,
  CredentialSummary,
  ProviderInfo,
  UserRecord,
  VerifyOutcome,
} from '../app/ports.js'
import { assertNonNegative, formatNano, parseNano } from '../domain/money.js'
import type { AttemptCounter } from './auth-attempts.js'
import type { PublicAddress } from './public-address.js'
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session-cookie.js'

export interface RouterContext {
  readonly request: FastifyRequest
  readonly reply: FastifyReply
  readonly auth: Auth
  readonly budgets: Budgets
  readonly credentials: Credentials
  readonly catalog: Catalog
  readonly address: PublicAddress
  readonly signInAttempts: AttemptCounter
  readonly registerAttempts: AttemptCounter
  readonly hashClientHint: (value: string) => Buffer
}

const os = implement(contract).$context<RouterContext>()

function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    timezone: user.timezone,
    createdAt: user.createdAt.toISOString(),
  }
}

function toPublicBudget(budget: BudgetRecord) {
  return {
    period: budget.period,
    periodStart: budget.periodStart.toISOString(),
    periodEnd: budget.periodEnd.toISOString(),
    capNanoUsd: formatNano(budget.capNano),
    reservedNanoUsd: formatNano(budget.reservedNano),
    spentNanoUsd: formatNano(budget.spentNano),
    exceededAt: budget.exceededAt ? budget.exceededAt.toISOString() : null,
    alertPercent: budget.alertPercent,
  }
}

function clientHints(context: RouterContext): { ipHash: Buffer | null; uaHash: Buffer | null } {
  // The IP and the user agent are stored as keyed hashes, never in the clear.
  // They exist to let somebody recognise their own sessions, not to build a
  // profile of them.
  const ip = context.request.ip
  const ua = context.request.headers['user-agent']

  return {
    ipHash: ip ? context.hashClientHint(ip) : null,
    uaHash: typeof ua === 'string' && ua.length > 0 ? context.hashClientHint(ua) : null,
  }
}

/** Every route that needs a signed-in caller goes through this, never a manual check. */
const authenticated = os.$context<RouterContext>().middleware(async ({ context, next }) => {
  const user = await context.auth.authenticate(readSessionToken(context.request))
  return next({ context: { ...context, user } })
})

// --- the price index, open to anybody ------------------------------------------

/**
 * No `authenticated` middleware, deliberately. Handing a service an API key is a
 * decision, and nobody should have to make it before seeing a single price.
 */
const catalogIndex = os.catalog.index.handler(async ({ input, context }) => {
  const entries = await context.catalog.index({
    width: input.width,
    height: input.height,
    steps: input.steps,
  })

  return {
    target: { width: input.width, height: input.height, steps: input.steps ?? null },
    entries: entries.map((entry) => ({
      modelId: modelId(entry),
      endpoint: entry.endpoint,
      modelKey: entry.identity.key,
      modelLabel: entry.identity.label,
      maker: entry.identity.maker,
      matchedBy: entry.identity.matchedBy,
      provider: entry.provider,
      providerName: entry.providerName,
      name: entry.name,
      family: entry.family,
      tasks: [...entry.tasks],
      watermark: entry.watermark,
      license: entry.license,
      price: entry.price && priceToJson(entry.price),
      costNanoUsd: entry.cost.comparable ? formatNano(entry.cost.nano) : null,
      explanation: entry.cost.comparable ? entry.cost.explanation : entry.cost.reason,
      basis: entry.price?.basis ?? null,
      source: entry.source,
      collectedAt: entry.collectedAt.toISOString(),
      method: entry.method,
      priceSince: entry.priceSince?.toISOString() ?? null,
      retiresAt: entry.retiresAt?.toISOString() ?? null,
      fresh: entry.fresh,
      note: entry.note,
      noCostReason: entry.cost.comparable ? null : entry.cost.code,
      assumes: entry.cost.comparable ? entry.cost.assumes : null,
    })),
    // Named rather than hidden. A list that shows only what is easy to collect
    // reads as "these are all the prices there are".
    providersWithoutMachineReadablePrices: UNREAD_PROVIDERS.map((provider) => provider.id),
  }
})

// --- auth ---------------------------------------------------------------------

/**
 * What stands in front of every route that takes a password, before the password is
 * looked at. Checking one costs about 128 MB and a tenth of a second on purpose, so
 * whoever gets that far has to be somebody we are willing to spend it on.
 */
async function admit(
  email: string,
  attempts: AttemptCounter,
  context: RouterContext,
  errors: {
    HTTPS_REQUIRED: () => Error
    TOO_MANY_ATTEMPTS: (options: { data: { retryAfterSeconds: number } }) => Error
  },
): Promise<void> {
  if (context.address.refusesSignInAt(context.request.hostname)) throw errors.HTTPS_REQUIRED()

  const retryAfterSeconds = await attempts.take(context.request, email)
  if (retryAfterSeconds === null) return

  context.reply.header('retry-after', retryAfterSeconds)
  throw errors.TOO_MANY_ATTEMPTS({ data: { retryAfterSeconds } })
}

const register = os.auth.register.handler(async ({ input, context, errors }) => {
  await admit(input.email, context.registerAttempts, context, errors)

  const hints = clientHints(context)

  try {
    const result = await context.auth.register({
      commandId: input.commandId,
      email: input.email,
      password: input.password,
      name: input.name,
      timezone: input.timezone,
      ipHash: hints.ipHash,
      uaHash: hints.uaHash,
    })

    setSessionCookie(context.reply, result.sessionToken, result.expiresAt, {
      secure: context.address.https,
    })

    return { user: toPublicUser(result.user) }
  } catch (error) {
    if (error instanceof AppError && error.code === 'REGISTRATION_CLOSED') {
      throw errors.REGISTRATION_CLOSED()
    }
    if (error instanceof AppError && error.code === 'EMAIL_TAKEN') {
      throw errors.EMAIL_TAKEN()
    }
    throw error
  }
})

const signIn = os.auth.signIn.handler(async ({ input, context, errors }) => {
  await admit(input.email, context.signInAttempts, context, errors)

  const hints = clientHints(context)

  try {
    const result = await context.auth.signIn({
      email: input.email,
      password: input.password,
      ipHash: hints.ipHash,
      uaHash: hints.uaHash,
    })
    await context.signInAttempts.giveBack(context.request)

    setSessionCookie(context.reply, result.sessionToken, result.expiresAt, {
      secure: context.address.https,
    })

    return { user: toPublicUser(result.user) }
  } catch (error) {
    if (error instanceof AppError && error.code === 'INVALID_CREDENTIALS') {
      throw errors.INVALID_CREDENTIALS()
    }
    throw error
  }
})

const signOut = os.auth.signOut.handler(async ({ context }) => {
  await context.auth.signOut(readSessionToken(context.request))
  clearSessionCookie(context.reply, { secure: context.address.https })
  return { signedOut: true as const }
})

const me = os.auth.me.use(authenticated).handler(async ({ context }) => ({
  user: context.user ? toPublicUser(context.user) : null,
  registrationOpen: await context.auth.registrationOpen(),
  httpsRequired: context.address.refusesSignInAt(context.request.hostname),
}))

// --- budgets ------------------------------------------------------------------

const listBudgets = os.budget.list.use(authenticated).handler(async ({ context, errors }) => {
  if (!context.user) throw errors.NOT_AUTHENTICATED()

  const budgets = await context.budgets.list(context.user)
  return { budgets: budgets.map(toPublicBudget) }
})

const setCap = os.budget.setCap.use(authenticated).handler(async ({ input, context, errors }) => {
  if (!context.user) throw errors.NOT_AUTHENTICATED()

  // Through the domain parser, not BigInt() directly: it is what rejects a float,
  // an out-of-range amount and a negative cap with a message instead of a crash.
  const capNano = assertNonNegative(parseNano(input.capNanoUsd), 'A spending cap')

  const budget = await context.budgets.setCap(context.user, input.period, capNano)
  return { budget: toPublicBudget(budget) }
})

// --- credentials ---------------------------------------------------------------

function toPublicCredential(c: CredentialSummary) {
  return {
    id: c.id,
    provider: c.provider,
    kind: c.kind,
    label: c.label,
    lastFour: c.lastFour,
    status: c.status,
    verifiedAt: c.verifiedAt ? c.verifiedAt.toISOString() : null,
    lastUsedAt: c.lastUsedAt ? c.lastUsedAt.toISOString() : null,
    createdAt: c.createdAt.toISOString(),
  }
}

function toPublicProvider(p: ProviderInfo) {
  return {
    slug: p.slug,
    name: p.name,
    active: p.active,
    mode: p.mode,
    costInResponse: p.costInResponse,
    outputTtlSeconds: p.outputTtlSeconds,
    docUrl: p.docUrl,
    notice: p.notice,
  }
}

function toPublicVerification(outcome: VerifyOutcome) {
  return outcome.status === 'rate_limited' && outcome.retryAfterSeconds !== undefined
    ? { status: outcome.status, retryAfterSeconds: outcome.retryAfterSeconds }
    : { status: outcome.status }
}

const listProviders = os.credential.providers
  .use(authenticated)
  .handler(async ({ context, errors }) => {
    if (!context.user) throw errors.NOT_AUTHENTICATED()
    const providers = await context.credentials.listProviders(context.user)
    return { providers: providers.map(toPublicProvider) }
  })

const listCredentials = os.credential.list
  .use(authenticated)
  .handler(async ({ context, errors }) => {
    if (!context.user) throw errors.NOT_AUTHENTICATED()
    const credentials = await context.credentials.list(context.user)
    return { credentials: credentials.map(toPublicCredential) }
  })

const addCredential = os.credential.add
  .use(authenticated)
  .handler(async ({ input, context, errors }) => {
    if (!context.user) throw errors.NOT_AUTHENTICATED()
    const hints = clientHints(context)

    try {
      const result = await context.credentials.add(context.user, {
        commandId: input.commandId,
        provider: input.provider,
        secret: input.secret,
        label: input.label ?? null,
        ipHash: hints.ipHash,
      })

      return {
        credential: toPublicCredential(result.credential),
        verification: toPublicVerification(result.verification),
      }
    } catch (error) {
      // The secret is never in an AppError and never reaches a log line from
      // here. Only the code travels.
      if (error instanceof AppError) {
        if (error.code === 'UNKNOWN_PROVIDER') {
          throw errors.UNKNOWN_PROVIDER({ data: { provider: input.provider } })
        }
        if (error.code === 'PROVIDER_DISABLED') {
          throw errors.PROVIDER_DISABLED({ data: { provider: input.provider } })
        }
        if (error.code === 'CREDENTIAL_DUPLICATE') {
          throw errors.CREDENTIAL_DUPLICATE({ data: { provider: input.provider } })
        }
      }
      throw error
    }
  })

const verifyCredential = os.credential.verify
  .use(authenticated)
  .handler(async ({ input, context, errors }) => {
    if (!context.user) throw errors.NOT_AUTHENTICATED()

    try {
      const outcome = await context.credentials.verify(context.user, input.id)
      const all = await context.credentials.list(context.user)
      const found = all.find((c) => c.id === input.id)

      return {
        verification: toPublicVerification(outcome),
        credential: found ? toPublicCredential(found) : null,
      }
    } catch (error) {
      if (error instanceof AppError && error.code === 'CREDENTIAL_NOT_FOUND') {
        throw errors.CREDENTIAL_NOT_FOUND()
      }
      throw error
    }
  })

const revokeCredential = os.credential.revoke
  .use(authenticated)
  .handler(async ({ input, context, errors }) => {
    if (!context.user) throw errors.NOT_AUTHENTICATED()
    const hints = clientHints(context)

    try {
      await context.credentials.revoke(context.user, input.id, hints.ipHash)
      // Stated in the response shape, not only in the docs: this removed the key
      // from Prumo and did nothing at the provider.
      return { revoked: true as const, alsoRevokedAtProvider: false as const }
    } catch (error) {
      if (error instanceof AppError && error.code === 'CREDENTIAL_NOT_FOUND') {
        throw errors.CREDENTIAL_NOT_FOUND()
      }
      throw error
    }
  })

export const router = os.router({
  catalog: { index: catalogIndex },
  auth: { register, signIn, signOut, me },
  budget: { list: listBudgets, setCap },
  credential: {
    providers: listProviders,
    list: listCredentials,
    add: addCredential,
    verify: verifyCredential,
    revoke: revokeCredential,
  },
})

export type Router = typeof router
