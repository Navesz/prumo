import type { FastifyInstance, FastifyRequest } from 'fastify'

/**
 * How many times somebody may try a password.
 *
 * Counted twice, because each count alone has a way around it. By address stops
 * one machine trying many passwords; by e-mail stops many machines trying them on
 * one account.
 *
 * The e-mail count is the looser of the two, and an attempt refused by address
 * never reaches it. Otherwise one machine could keep an owner out of their own
 * instance just by failing with their e-mail. Several machines together still can,
 * for as long as they keep trying: that is the price of counting by e-mail, and it
 * is written down in SECURITY.md. Sessions that are already open keep working.
 */
export const ATTEMPTS = { perAddress: 10, perEmail: 30, windowMs: 15 * 60 * 1000 } as const

export interface AttemptCounter {
  /** Counts one attempt. The seconds to wait if there were too many, or null. */
  readonly take: (request: FastifyRequest, email: string) => Promise<number | null>
  /** Takes the last attempt back: a password that was right is not a guess. */
  readonly giveBack: (request: FastifyRequest) => Promise<void>
}

export function createAttemptCounter(app: FastifyInstance): AttemptCounter {
  const emails = new WeakMap<FastifyRequest, string>()

  // In memory and capped at 5,000 keys each, oldest first, so a flood of made-up
  // addresses cannot grow it. An IPv6 address counts as its /64, which is what one
  // connection gets.
  const byAddress = app.createRateLimit({ max: ATTEMPTS.perAddress, timeWindow: ATTEMPTS.windowMs })
  const byEmail = app.createRateLimit({
    max: ATTEMPTS.perEmail,
    timeWindow: ATTEMPTS.windowMs,
    keyGenerator: (request) => emails.get(request) ?? '',
  })

  return {
    async take(request, email) {
      emails.set(request, email)

      for (const count of [byAddress, byEmail]) {
        const attempt = await count(request)
        if (!attempt.isAllowed && attempt.isExceeded) return attempt.ttlInSeconds
      }
      return null
    },

    async giveBack(request) {
      for (const count of [byAddress, byEmail]) await count(request, { refund: true })
    },
  }
}
