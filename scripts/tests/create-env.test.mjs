import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { beforeEach, describe, expect, it } from 'vitest'

const script = join(import.meta.dirname, '../create-env.mjs')
const example = join(import.meta.dirname, '../../.env.example')

let folder = ''
const envFile = () => join(folder, '.env')
const run = () => execFileSync(process.execPath, [script], { cwd: folder, encoding: 'utf8' })
const read = () => parseEnv(readFileSync(envFile(), 'utf8'))

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'prumo-env-'))
  copyFileSync(example, join(folder, '.env.example'))
})

describe('create-env', () => {
  it('writes two different 32-byte secrets and keeps the rest of the example', () => {
    const output = run()
    const env = read()

    expect(Buffer.from(env.PRUMO_KEK, 'base64')).toHaveLength(32)
    expect(Buffer.from(env.PRUMO_PEPPER, 'base64')).toHaveLength(32)
    expect(env.PRUMO_KEK).not.toBe(env.PRUMO_PEPPER)
    expect(env.DATABASE_URL).toMatch(/@localhost:5432\/prumo$/)
    expect(output).not.toContain(env.PRUMO_KEK)
  })

  it('never replaces a KEK that is already there', () => {
    // The one mistake here nobody can undo: every stored key was encrypted with it.
    run()
    const before = readFileSync(envFile(), 'utf8')

    expect(run()).toContain('Nothing changed')
    expect(readFileSync(envFile(), 'utf8')).toBe(before)
  })

  it('fills in only what is missing from a .env somebody already has', () => {
    writeFileSync(envFile(), 'PRUMO_KEK=mine\nPORT=4000\nPRUMO_PEPPER= # later')
    run()
    const env = read()

    expect(env.PRUMO_KEK).toBe('mine')
    expect(env.PORT).toBe('4000')
    expect(Buffer.from(env.PRUMO_PEPPER, 'base64')).toHaveLength(32)
  })

  it('writes nothing outside the repository', () => {
    folder = mkdtempSync(join(tmpdir(), 'prumo-env-'))

    expect(run).toThrow()
    expect(existsSync(envFile())).toBe(false)
  })
})
