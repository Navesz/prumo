import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'

/**
 * The branch with every price ever read, against a remote on this machine. What is tested
 * is mostly what it must not do: the history has no other copy.
 */
const script = fileURLToPath(new URL('../data-branch.sh', import.meta.url))

// On Windows `bash` alone is the one of WSL. Git brings its own.
const bash =
  process.platform === 'win32'
    ? resolve(
        execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(),
        '../../../bin/bash',
      )
    : 'bash'

let folder
let remote
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'prumo-data-'))
  remote = join(folder, 'remote.git')
  execFileSync('git', ['init', '--quiet', '--bare', remote])
})

const run = (...args) => {
  const { status, stdout, stderr } = spawnSync(bash, [script, ...args], {
    cwd: folder,
    encoding: 'utf8',
  })
  return { status, said: stdout + stderr }
}

function reading(name, catalog, history) {
  mkdirSync(join(folder, name))
  writeFileSync(join(folder, name, 'catalog.json'), catalog)
  writeFileSync(join(folder, name, 'history.jsonl'), history)
  return name
}

const git = (...args) => execFileSync('git', ['-C', remote, ...args], { encoding: 'utf8' }).trim()
const stored = (file) => git('show', `catalog-data:${file}`)

describe('the branch with the prices', () => {
  it('starts by itself, and the next day continues it', () => {
    expect(run('open', remote, 'day1')).toMatchObject({ status: 0 })
    expect(existsSync(join(folder, 'day1', 'catalog.json'))).toBe(false)
    expect(run('store', remote, 'out1', reading('new1', '1', 'a\n')).status).toBe(0)
    expect(stored('README.md')).toContain('CC BY 4.0')

    expect(run('open', remote, 'day2').status).toBe(0)
    expect(readFileSync(join(folder, 'day2', 'catalog.json'), 'utf8')).toBe('1')
    expect(run('store', remote, 'out2', reading('new2', '2', 'a\nb\n')).status).toBe(0)

    expect(stored('catalog.json')).toBe('2')
    expect(stored('history.jsonl')).toBe('a\nb')
    expect(git('rev-list', '--count', 'catalog-data')).toBe('2')
  })

  it('does not take a remote that is down for a first day', () => {
    // It would start an empty history, and the next push would replace the real one.
    const { status, said } = run('open', join(folder, 'nowhere.git'), 'day')
    expect(status).not.toBe(0)
    expect(said).toContain('could not ask')
    expect(existsSync(join(folder, 'day'))).toBe(false)
  })

  it.each([
    ['is shorter', 'a\n'],
    ['starts from another day', 'x\nb\nc\n'],
  ])('refuses a history that %s', (_name, history) => {
    run('store', remote, 'out1', reading('new1', '1', 'a\nb\n'))
    const { status, said } = run('store', remote, 'out2', reading('new2', '2', history))
    expect(status).not.toBe(0)
    expect(said).toContain('does not continue')
    expect(stored('history.jsonl')).toBe('a\nb')
    expect(stored('catalog.json')).toBe('1')
  })

  it('makes no commit when nothing is new', () => {
    run('store', remote, 'out1', reading('new1', '1', 'a\n'))
    expect(run('store', remote, 'out2', reading('new2', '1', 'a\n')).said).toContain('Nothing new')
    expect(git('rev-list', '--count', 'catalog-data')).toBe('1')
  })
})
