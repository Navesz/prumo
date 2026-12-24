import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fail } from '../src/app/errors.js'
import type { UserRecord } from '../src/app/ports.js'
import { loadConfig } from '../src/config.js'
import { ATTEMPTS } from '../src/http/auth-attempts.js'
import { plainHttpNotice } from '../src/http/public-address.js'
import { createServer, type ServerDeps } from '../src/http/server.js'

/**
 * The HTTP layer in process, with no port and no database.
 *
 * What is under test is what stands between a stranger and the password check, so
 * the password check itself is a counter: how often it was reached is the result.
 */

const RIGHT_PASSWORD = 'correct horse battery'
const WRONG_PASSWORD = 'something else entirely'
const MINUTE = 60_000

const owner: UserRecord = {
  id: '01890000-0000-7000-8000-000000000001',
  email: 'owner@prumo.test',
  passwordHash: null,
  name: null,
  role: 'owner',
  timezone: 'America/Sao_Paulo',
  active: true,
  createdAt: new Date('2026-08-24T00:00:00Z'),
}

let app: FastifyInstance | undefined
let passwordChecks = 0

async function start(
  env: Record<string, string> = {},
  overrides: Partial<ServerDeps> = {},
): Promise<void> {
  await stop()
  passwordChecks = 0
  const signedIn = { user: owner, sessionToken: 'token', expiresAt: new Date('2027-01-01') }

  app = await createServer({
    config: loadConfig({
      DATABASE_URL: 'postgres://localhost:5432/prumo',
      PRUMO_KEK: Buffer.alloc(32, 1).toString('base64'),
      PRUMO_PEPPER: Buffer.alloc(32, 2).toString('base64'),
      LOG_LEVEL: 'fatal',
      ...env,
    } as NodeJS.ProcessEnv),
    auth: {
      signIn: async ({ password }: { password: string }) => {
        passwordChecks += 1
        if (password !== RIGHT_PASSWORD) throw fail.invalidCredentials()
        return signedIn
      },
      register: async () => {
        passwordChecks += 1
        return signedIn
      },
      signOut: async () => undefined,
      authenticate: async () => null,
      registrationOpen: async () => true,
    },
    budgets: {} as ServerDeps['budgets'],
    credentials: {} as ServerDeps['credentials'],
    catalog: {} as ServerDeps['catalog'],
    checkDatabase: async () => true,
    hashClientHint: (value) => Buffer.from(value),
    ...overrides,
  })
}

async function stop(): Promise<void> {
  await app?.close()
  app = undefined
}

function ask(options: InjectOptions): Promise<LightMyRequestResponse> {
  if (!app) throw new Error('call start() first')
  return app.inject(options)
}

interface Attempt {
  readonly path?: '/api/auth/sign-in' | '/api/auth/register'
  readonly host?: string
  readonly from?: string
  readonly email?: string
  readonly knowsPassword?: boolean
  readonly headers?: Record<string, string>
}

function attempt({
  path = '/api/auth/sign-in',
  host = 'localhost:3000',
  from = '203.0.113.9',
  email = owner.email,
  knowsPassword = false,
  headers = {},
}: Attempt = {}): Promise<LightMyRequestResponse> {
  return ask({
    method: 'POST',
    url: path,
    remoteAddress: from,
    headers: { host, 'content-type': 'application/json', ...headers },
    payload: JSON.stringify({
      ...(path === '/api/auth/register' ? { commandId: crypto.randomUUID() } : {}),
      email,
      password: knowsPassword ? RIGHT_PASSWORD : WRONG_PASSWORD,
    }),
  })
}

async function statuses(count: number, build: (index: number) => Attempt): Promise<number[]> {
  const seen: number[] = []
  for (let index = 0; index < count; index += 1) seen.push((await attempt(build(index))).statusCode)
  return seen
}

const countOf = (seen: readonly number[], status: number) =>
  seen.filter((each) => each === status).length

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})

afterEach(async () => {
  vi.useRealTimers()
  await stop()
})

describe('how often a password can be tried', () => {
  it('stops one address, on sign-in and on register', async () => {
    for (const path of ['/api/auth/sign-in', '/api/auth/register'] as const) {
      await start()
      const seen = await statuses(40, (index) => ({ path, email: `person-${index}@prumo.test` }))

      expect(passwordChecks, path).toBe(ATTEMPTS.perAddress)
      expect(countOf(seen, 429), path).toBe(40 - ATTEMPTS.perAddress)
    }
  })

  it('counts by the address of the connection, whatever the request says about itself', async () => {
    await start()
    const seen = await statuses(400, (index) => ({
      email: `person-${index}@prumo.test`,
      headers: {
        'x-forwarded-for': `198.51.100.${index % 250}, 10.0.${index >> 8}.${index % 256}`,
      },
    }))

    expect(passwordChecks).toBe(ATTEMPTS.perAddress)
    expect(countOf(seen, 429)).toBe(400 - ATTEMPTS.perAddress)
  })

  it('stops many addresses that try one e-mail', async () => {
    await start()
    const seen = await statuses(60, (index) => ({ from: `198.51.100.${index}` }))

    expect(passwordChecks).toBe(ATTEMPTS.perEmail)
    expect(countOf(seen, 429)).toBe(60 - ATTEMPTS.perEmail)
  })

  it('does not let one address use up the attempts of somebody else', async () => {
    await start()
    await statuses(200, () => ({ from: '198.51.100.1' }))

    const response = await attempt({ from: '198.51.100.2', knowsPassword: true })
    expect(response.statusCode).toBe(200)
  })

  it('does not count a password that was right', async () => {
    await start()
    const seen = await statuses(ATTEMPTS.perAddress * 5, () => ({ knowsPassword: true }))

    expect(countOf(seen, 200)).toBe(ATTEMPTS.perAddress * 5)
  })

  it('says how long to wait, and lets go after that', async () => {
    await start()
    await statuses(ATTEMPTS.perAddress, () => ({}))
    vi.setSystemTime(Date.now() + 5 * MINUTE)

    const refused = await attempt({ knowsPassword: true })
    expect(refused.statusCode).toBe(429)
    expect(refused.json()).toMatchObject({
      code: 'TOO_MANY_ATTEMPTS',
      data: { retryAfterSeconds: 600 },
    })
    expect(refused.headers['retry-after']).toBe('600')

    vi.setSystemTime(Date.now() + 10 * MINUTE)
    expect((await attempt({ knowsPassword: true })).statusCode).toBe(200)
  })
})

describe('behind a proxy', () => {
  const env = {
    PRUMO_TRUSTED_PROXIES: '10.0.0.5, 172.16.0.0/12',
    PRUMO_URL_PUBLICA: 'https://prumo.test',
  }

  it('counts each visitor on their own when the proxy is listed', async () => {
    await start(env)
    const visitor = (address: string) => ({
      from: '172.18.0.3',
      headers: { 'x-forwarded-for': address },
    })

    await statuses(ATTEMPTS.perAddress, () => visitor('198.51.100.1'))
    expect((await attempt(visitor('198.51.100.1'))).statusCode).toBe(429)
    expect((await attempt(visitor('198.51.100.2'))).statusCode).toBe(401)
  })

  it('believes only what the proxy added, not what came before it', async () => {
    await start(env)
    const seen = await statuses(40, (index) => ({
      from: '10.0.0.5',
      email: `person-${index}@prumo.test`,
      headers: { 'x-forwarded-for': `192.0.2.${index}, 198.51.100.1` },
    }))

    expect(countOf(seen, 429)).toBe(40 - ATTEMPTS.perAddress)
  })

  it('ignores the header from an address that is not on the list', async () => {
    await start(env)
    const seen = await statuses(40, (index) => ({
      from: '10.0.0.6',
      email: `person-${index}@prumo.test`,
      headers: { 'x-forwarded-for': `198.51.100.${index}` },
    }))

    expect(countOf(seen, 429)).toBe(40 - ATTEMPTS.perAddress)
  })
})

describe('a proxy nobody listed', () => {
  async function warnings(from: string): Promise<string[]> {
    const lines: string[] = []
    await start(
      { PRUMO_TRUSTED_PROXIES: '10.0.0.5', LOG_LEVEL: 'warn' },
      { logTo: { write: (line) => void lines.push(line) } },
    )
    for (let index = 0; index < 3; index += 1) {
      const headers = { 'x-forwarded-for': '198.51.100.1' }
      await ask({ url: '/saude/vivo', remoteAddress: from, headers })
    }
    return lines.filter((line) => line.includes('PRUMO_TRUSTED_PROXIES'))
  }

  it('is named in the log, once, with the address to add', async () => {
    const lines = await warnings('10.0.0.6')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('X-Forwarded-For from 10.0.0.6')
  })

  it('is not somebody who is on the list', async () => {
    expect(await warnings('10.0.0.5')).toEqual([])
  })
})

describe('the address of the instance', () => {
  async function look(publicUrl: string, host: string) {
    await start({ PRUMO_URL_PUBLICA: publicUrl })
    const page = await ask({ url: '/saude/vivo', headers: { host } })
    const signIn = await attempt({ host, knowsPassword: true })
    const me = await ask({ url: '/api/auth/me', headers: { host } })

    return {
      upgrades: String(page.headers['content-security-policy']).includes(
        'upgrade-insecure-requests',
      ),
      hsts: page.headers['strict-transport-security'] !== undefined,
      signIn: signIn.statusCode,
      secureCookie: signIn.headers['set-cookie']?.includes('; Secure') ?? null,
      httpsRequired: me.json<{ httpsRequired: boolean }>().httpsRequired,
    }
  }

  it('asks for HTTPS everywhere when the public address is https', async () => {
    expect(await look('https://prumo.test', 'prumo.test')).toEqual({
      upgrades: true,
      hsts: true,
      signIn: 200,
      secureCookie: true,
      httpsRequired: false,
    })
  })

  it('works on localhost with nothing configured', async () => {
    for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000', 'prumo.localhost']) {
      expect(await look('', host), host).toEqual({
        upgrades: false,
        hsts: false,
        signIn: 200,
        secureCookie: false,
        httpsRequired: false,
      })
    }
  })

  it('shows the page anywhere, and refuses the password outside localhost', async () => {
    for (const host of ['192.168.0.10:3000', 'prumo.test', '127.0.0.1.nip.io:3000']) {
      // http://localhost is what people copy from the README into .env. It is not a
      // decision about any other address.
      for (const publicUrl of ['', 'http://localhost:3000']) {
        expect(await look(publicUrl, host), `${host} with "${publicUrl}"`).toEqual({
          upgrades: false,
          hsts: false,
          signIn: 403,
          secureCookie: null,
          httpsRequired: true,
        })
        expect(passwordChecks).toBe(0)
      }
    }
  })

  it('allows plain HTTP at the one address the operator wrote down', async () => {
    const written = await look('http://192.168.0.10:3000', '192.168.0.10:3000')
    expect(written).toMatchObject({ signIn: 200, secureCookie: false, upgrades: false })

    const other = await look('http://192.168.0.10:3000', 'prumo.test')
    expect(other).toMatchObject({ signIn: 403, httpsRequired: true })
  })

  it('says at boot what plain HTTP means, and nothing over HTTPS', () => {
    expect(plainHttpNotice(null)).toContain('localhost only')
    expect(plainHttpNotice('http://localhost:3000')).toContain('localhost only')
    expect(plainHttpNotice('http://192.168.0.10:3000')).toContain('unencrypted')
    expect(plainHttpNotice('https://prumo.test')).toBeNull()
  })
})

describe('health', () => {
  const ready = () => ask({ url: '/saude/pronto' })

  it('is ready with a database', async () => {
    await start()
    const response = await ready()

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'ok', database: true, role: 'tudo' })
  })

  it('answers 503 without a database, and stays alive', async () => {
    await start({}, { checkDatabase: async () => false })
    const response = await ready()

    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({ status: 'unavailable', database: false })
    expect((await ask({ url: '/saude/vivo' })).statusCode).toBe(200)
  })

  it('answers 503 when the database takes the question and never replies', async () => {
    await start({}, { checkDatabase: () => new Promise(() => undefined) })

    expect((await ready()).statusCode).toBe(503)
  })
})
