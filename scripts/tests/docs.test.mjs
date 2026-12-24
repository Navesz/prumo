import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { READ_PROVIDERS, UNREAD_PROVIDERS } from '@prumo/catalog'
import { describe, expect, it } from 'vitest'

/**
 * The documents against the code, where a machine can tell.
 *
 * The README once said that nothing worked, for months after it did. Most of a text
 * cannot be checked like this. Its commands, its files and its list of providers can.
 */
const root = fileURLToPath(new URL('../../', import.meta.url))
const read = (path) => readFileSync(`${root}${path}`, 'utf8')

const { scripts } = JSON.parse(read('package.json'))
const documents = execFileSync('git', ['ls-files', '*.md', '*.mdc'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\n')
  // The decisions are not edited after they are accepted, and ferramental/ is vendored.
  .filter((path) => path !== '' && !/^(?:adr|ferramental)\//.test(path))

it('names only npm scripts that exist', () => {
  expect(documents).toContain('README.md')
  const missing = documents.flatMap((path) =>
    [...read(path).matchAll(/\bnpm run ([\w:-]+)/g)]
      .filter(([, script]) => !(script in scripts))
      .map(([command]) => `${path}: ${command}`),
  )
  expect(missing).toEqual([])
})

describe.each([
  ['README.md', /\*\*Ten providers are not read yet:\*\*([^]*?)\n\n/],
  ['README.pt-BR.md', /\*\*Dez provedores ainda não são lidos:\*\*([^]*?)\n\n/],
])('%s', (path, notRead) => {
  const text = read(path)
  // "Black Forest Labs" and "Google Gemini" are written in more than one way.
  const named = ({ name }) => name.split(/[ .]/)[0]

  it('says which providers are read, and which are not', () => {
    // "Ten" is in the two expressions above, so a new collector fails here twice.
    expect(UNREAD_PROVIDERS).toHaveLength(10)
    const list = notRead.exec(text)?.[1] ?? ''
    expect(UNREAD_PROVIDERS.map(named).filter((name) => !list.includes(name))).toEqual([])
    expect(READ_PROVIDERS.map(named).filter((name) => list.includes(name))).toEqual([])
    expect(READ_PROVIDERS.map(named).filter((name) => !text.includes(name))).toEqual([])
  })

  it('shows pictures that are there, and light enough to load', () => {
    const pictures = [...text.matchAll(/\b(?:src|srcset)="([^"]+)"/g)].map(([, file]) => file)
    expect(pictures).toHaveLength(4)
    for (const file of pictures) {
      expect(statSync(`${root}${file}`).size, file).toBeLessThan(3_000_000)
    }
  })
})

it.each(['quick-start', 'fill', 'data'])('has the same "%s" commands in both READMEs', (name) => {
  const commands = execFileSync(process.execPath, ['.github/scripts/readme-commands.mjs', name], {
    cwd: root,
    encoding: 'utf8',
  })
  expect(commands.trim()).not.toBe('')
})
