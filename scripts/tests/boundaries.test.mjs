import { spawnSync } from 'node:child_process'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

/**
 * Breaks each boundary on purpose and reads the name of the rule that stops it.
 *
 * A rule that has never fired may be a drawing of a door. The first cases are in
 * ferramental/portao, which is vendored; these are the ones that came after.
 */
const root = fileURLToPath(new URL('../../', import.meta.url))
const planted = []

function cruise() {
  const { status, stdout } = spawnSync(
    process.execPath,
    [
      'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs',
      'apps/web/src',
      'apps/server/src/domain',
      'packages',
      '--config',
      '.dependency-cruiser.cjs',
    ],
    { cwd: root, encoding: 'utf8' },
  )
  const broken = [...stdout.matchAll(/^\s*error ([\w-]+):/gm)].map(([, rule]) => rule)
  return { passed: status === 0, broken: [...new Set(broken)] }
}

function plant(file, source) {
  writeFileSync(`${root}${file}`, source)
  planted.push(file)
}

afterEach(() => {
  for (const file of planted.splice(0)) unlinkSync(`${root}${file}`)
})

describe('the boundaries hold', () => {
  it.each([
    [
      'the arithmetic of a price on a package',
      'packages/catalog/src/_planted.ts',
      "import { z } from 'zod'\nexport const planted = z.string()\n",
      'catalog-is-pure',
    ],
    [
      'the arithmetic of a price on a file system',
      'packages/catalog/src/_planted.ts',
      "import { readFileSync } from 'node:fs'\nexport const planted = readFileSync\n",
      'catalog-is-pure',
    ],
    [
      'the public site on the API client',
      'apps/web/src/site/_planted.ts',
      "import { api } from '../api.js'\nexport const planted = api\n",
      'site-has-no-server',
    ],
    [
      'the price pages on the contract, through a type',
      'apps/web/src/price-index/_planted.ts',
      "import type { IndexEntry } from '@prumo/contract'\nexport type Planted = IndexEntry\n",
      'site-has-no-server',
    ],
    [
      // This one went through until the built packages were part of the graph.
      'the domain of the server on the contract',
      'apps/server/src/domain/_planted.ts',
      "import { version } from '@prumo/contract'\nexport const planted = version\n",
      'domain-imports-nothing-else',
    ],
  ])('stops %s', (_name, file, source, rule) => {
    plant(file, source)
    const { passed, broken } = cruise()
    expect(broken).toContain(rule)
    expect(passed).toBe(false)
  })

  it('lets the code through as it is', () => {
    expect(planted.every((file) => !existsSync(`${root}${file}`))).toBe(true)
    expect(cruise()).toEqual({ passed: true, broken: [] })
  })
})
