import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import { onError } from '@orpc/server'
import { OpenAPIHandler } from '@orpc/openapi/fastify'
import Fastify, { type FastifyInstance } from 'fastify'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import type { Auth } from '../app/auth.js'
import type { Budgets } from '../app/budgets.js'
import type { Catalog } from '../app/catalog.js'
import type { Credentials } from '../app/credentials.js'
import { REDACT_PATHS, type Config } from '../config.js'
import { latestMigrationName } from '../db/migrate.js'
import { createAttemptCounter } from './auth-attempts.js'
import { readPublicAddress } from './public-address.js'
import { router, type RouterContext } from './router.js'

export interface ServerDeps {
  readonly config: Config
  readonly auth: Auth
  readonly budgets: Budgets
  readonly credentials: Credentials
  readonly catalog: Catalog
  readonly checkDatabase: () => Promise<boolean>
  readonly hashClientHint: (value: string) => Buffer
  /** Where the log goes. Standard output when it is not given. */
  readonly logTo?: { readonly write: (line: string) => void }
}

/**
 * How long the database has to answer before readiness says no. A database that
 * accepts the connection and then goes quiet is down for whoever is waiting, and a
 * probe that hangs with it tells nobody.
 */
const READINESS_TIMEOUT_MS = 3_000

export async function createServer(deps: ServerDeps): Promise<FastifyInstance> {
  const { config } = deps
  const address = readPublicAddress(config.publicUrl)

  const app = Fastify({
    logger: {
      level: config.logLevel,
      // Redaction is not optional here. Two of these paths are the ones people
      // forget: a provider can echo part of the header it received back inside
      // its own error message, and a prompt is free text written by a person.
      redact: { paths: [...REDACT_PATHS], censor: '[redacted]' },
      ...(deps.logTo ? { stream: deps.logTo } : {}),
    },
    trustProxy: config.trustedProxies.length > 0 ? [...config.trustedProxies] : false,
    bodyLimit: 2 * 1024 * 1024,
  })

  // An ignored header looks like nothing at all from the outside, and the person who
  // can fix it is the one reading this log. Said once: any client can send it.
  let saidProxyIsIgnored = false
  app.addHook('onRequest', async (request) => {
    if (saidProxyIsIgnored || request.headers['x-forwarded-for'] === undefined) return
    if (request.ip !== request.socket.remoteAddress) return
    saidProxyIsIgnored = true
    request.log.warn(
      `Ignored X-Forwarded-For from ${request.ip}. If that is your proxy, add it to PRUMO_TRUSTED_PROXIES: until then everybody behind it counts as one address, and shares one sign-in limit.`,
    )
  })

  await app.register(helmet, {
    // The SPA is same-origin with the API, so the default CSP can stay strict.
    //
    // Two of the defaults only make sense over HTTPS. On plain HTTP,
    // `upgrade-insecure-requests` sends the page's own script to an https:// address
    // where nothing answers, and the page stays blank without a single error.
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: address.https ? [] : null },
    },
    strictTransportSecurity: address.https,
  })

  await app.register(cookie)

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    // In-memory is CORRECT here, and only here: one process serves everything.
    // The moment PRUMO_PAPEL splits this across containers, this store has to
    // move — the Herz auth spec records that exact defect (a Map per process
    // behaving as a global limit).
    allowList: [],
  })

  const signInAttempts = createAttemptCounter(app)
  const registerAttempts = createAttemptCounter(app)

  // oRPC owns body parsing. Fastify pre-parsing the body would hand the handler
  // an already-consumed stream.
  app.removeAllContentTypeParsers()
  app.addContentTypeParser('*', (_request, _payload, done) => {
    done(null, undefined)
  })

  const handler = new OpenAPIHandler(router, {
    interceptors: [
      onError((error) => {
        app.log.error({ err: error }, 'unhandled error in an oRPC procedure')
      }),
    ],
  })

  app.all('/api/*', async (request, reply) => {
    const context: RouterContext = {
      request,
      reply,
      auth: deps.auth,
      budgets: deps.budgets,
      credentials: deps.credentials,
      catalog: deps.catalog,
      address,
      signInAttempts,
      registerAttempts,
      hashClientHint: deps.hashClientHint,
    }

    const { matched } = await handler.handle(request, reply, { prefix: '/api', context })
    if (matched) return reply

    return reply.status(404).send({ error: 'Not found' })
  })

  // Both stay outside the oRPC handler on purpose: they must answer even if the
  // router itself is broken, and the container healthcheck depends on the first.

  /** Liveness: the process is up. Never touches the database. */
  app.get('/saude/vivo', async () => ({ status: 'ok' }))

  /** Readiness: a request sent now would work. The status code is the answer. */
  app.get('/saude/pronto', async (_request, reply) => {
    const database = await Promise.race([
      deps.checkDatabase(),
      delay(READINESS_TIMEOUT_MS, false, { ref: false }),
    ])

    return reply.status(database ? 200 : 503).send({
      status: database ? 'ok' : 'unavailable',
      database,
      migration: latestMigrationName(),
      role: config.role,
    })
  })

  await serveWebApp(app)

  return app
}

/**
 * Serving the built SPA from the same process is an architecture decision, not
 * an infrastructure convenience: it is what gives us a single origin, and a
 * single origin is what lets the session cookie be host-only.
 */
async function serveWebApp(app: FastifyInstance): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    resolve(here, '../../../web/dist'),
    resolve(here, '../../../../apps/web/dist'),
  ]

  const root = candidates.find((path) => existsSync(join(path, 'index.html')))

  if (!root) {
    app.log.warn(
      'No built web app found. Run `npm run build --workspace @prumo/web`. The API still works.',
    )
    return
  }

  await app.register(fastifyStatic, { root, prefix: '/' })

  app.setNotFoundHandler((request, reply) => {
    // Anything that is not the API and not a file is a client-side route.
    if (request.url.startsWith('/api/')) {
      return reply.status(404).send({ error: 'Not found' })
    }
    return reply.sendFile('index.html')
  })
}
