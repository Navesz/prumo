import { describe, expect, it } from 'vitest'
import { ConfigError, loadConfig, REDACT_PATHS } from '../src/config.js'

const KEK = Buffer.alloc(32, 1).toString('base64')
const PEPPER = Buffer.alloc(32, 2).toString('base64')

const valid = {
  DATABASE_URL: 'postgres://localhost:5432/prumo',
  PRUMO_KEK: KEK,
  PRUMO_PEPPER: PEPPER,
}

describe('configuration', () => {
  it('refuses to start and NAMES the missing variable', () => {
    // The whole point of this test. A server that boots with a broken config
    // fails later, in production, on the path that happens to need the missing
    // value — and here that path holds somebody's paid API key.
    let message = ''
    try {
      loadConfig({ DATABASE_URL: valid.DATABASE_URL } as NodeJS.ProcessEnv)
    } catch (error) {
      message = error instanceof ConfigError ? error.message : String(error)
    }

    expect(message).toContain('PRUMO_KEK')
    expect(message).toContain('PRUMO_PEPPER')
    expect(message).toContain('cannot start')
  })

  it('says the same about an empty value, and names the command that fixes it', () => {
    // What a copied .env.example looks like: `PRUMO_KEK=` with nothing after it.
    expect(() => loadConfig({ ...valid, PRUMO_KEK: '' } as NodeJS.ProcessEnv)).toThrow(
      /PRUMO_KEK is not set.*create-env/,
    )
  })

  it('refuses a KEK that is not exactly 32 bytes, and says how to make one', () => {
    const tooShort = Buffer.alloc(16, 1).toString('base64')

    expect(() => loadConfig({ ...valid, PRUMO_KEK: tooShort } as NodeJS.ProcessEnv)).toThrow(
      /32 bytes/,
    )
    expect(() =>
      loadConfig({ ...valid, PRUMO_KEK: 'not base64 at all !!' } as NodeJS.ProcessEnv),
    ).toThrow(ConfigError)
  })

  it('derives the role flags so a caller never re-implements the comparison', () => {
    expect(loadConfig({ ...valid } as NodeJS.ProcessEnv)).toMatchObject({
      role: 'tudo',
      servesHttp: true,
      runsWorker: true,
    })
    expect(loadConfig({ ...valid, PRUMO_PAPEL: 'api' } as NodeJS.ProcessEnv)).toMatchObject({
      servesHttp: true,
      runsWorker: false,
    })
    expect(loadConfig({ ...valid, PRUMO_PAPEL: 'worker' } as NodeJS.ProcessEnv)).toMatchObject({
      servesHttp: false,
      runsWorker: true,
    })
  })

  it('treats an empty public URL as the supported case, not as an error', () => {
    // An instance used on the machine it runs on is the common case: no webhook is
    // registered and polling covers everything. One path does depend on it: signing
    // in from another machine, which http.test.ts covers.
    expect(
      loadConfig({ ...valid, PRUMO_URL_PUBLICA: '' } as NodeJS.ProcessEnv).publicUrl,
    ).toBeNull()
    expect(
      loadConfig({ ...valid, PRUMO_URL_PUBLICA: 'https://prumo.example' } as NodeJS.ProcessEnv)
        .publicUrl,
    ).toBe('https://prumo.example')
    expect(() =>
      loadConfig({ ...valid, PRUMO_URL_PUBLICA: 'not-a-url' } as NodeJS.ProcessEnv),
    ).toThrow(ConfigError)
    expect(() =>
      loadConfig({ ...valid, PRUMO_URL_PUBLICA: 'ftp://prumo.example' } as NodeJS.ProcessEnv),
    ).toThrow(ConfigError)
  })

  it('trusts no proxy unless its address is written down', () => {
    const proxies = (value?: string) =>
      loadConfig({ ...valid, PRUMO_TRUSTED_PROXIES: value } as NodeJS.ProcessEnv).trustedProxies

    expect(proxies()).toEqual([])
    expect(proxies('')).toEqual([])
    expect(proxies(' 10.0.0.5, 172.16.0.0/12 ,fd00::/8')).toEqual([
      '10.0.0.5',
      '172.16.0.0/12',
      'fd00::/8',
    ])

    // A hop count and a range that covers everybody both look like an answer, and
    // neither says who is on the other end of the connection.
    for (const value of ['1', 'true', '*', '0.0.0.0/0', '10.0.0.0/33', '10.0.0.5/', 'caddy']) {
      expect(() => proxies(value), value).toThrow(/PRUMO_TRUSTED_PROXIES must be the addresses/)
    }
  })

  it('closes registration by default', () => {
    // A public instance is opted into, never fallen into.
    expect(loadConfig({ ...valid } as NodeJS.ProcessEnv).mode).toBe('pessoal')
  })

  it('redacts every header a provider key can arrive in, plus the prompt', () => {
    const paths = [...REDACT_PATHS]

    for (const header of ['authorization', 'x-api-key', 'x-key', 'x-goog-api-key']) {
      expect(paths.some((path) => path.includes(header))).toBe(true)
    }

    // The prompt is free text written by a person and can contain anything.
    expect(paths).toContain('*.prompt')
    expect(paths).toContain('*.kek')
  })
})
