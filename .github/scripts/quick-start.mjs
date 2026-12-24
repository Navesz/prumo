#!/usr/bin/env node
// Prints the quick start commands of the README, for CI to run.
//
//   node .github/scripts/quick-start.mjs > quick-start.sh
//
// The compose-smoke job runs what this prints instead of a copy of it, so the
// README cannot drift from what is tested. Both READMEs have to carry the same
// commands; only the comments may differ, because those are translated.
//
// `git clone` and `cd` are checked and left out: CI already has a checkout, and
// cloning would test the default branch instead of the pull request.
import { readFileSync } from 'node:fs'

const READMES = ['README.md', 'README.pt-BR.md']
const BLOCK = /<!-- quick-start:.*?-->\s*```bash\n(.*?)```/s
const ALREADY_DONE = ['git clone https://github.com/Navesz/prumo.git', 'cd prumo']

function commandsOf(path) {
  const block = BLOCK.exec(readFileSync(path, 'utf8'))?.[1]
  if (block === undefined) throw new Error(`${path}: no block after a "quick-start:" comment`)
  return block
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, '').trim())
    .filter((line) => line !== '')
}

const [english, portuguese] = READMES.map(commandsOf)

if (english.join('\n') !== portuguese.join('\n')) {
  throw new Error(`${READMES.join(' and ')} have different quick start commands`)
}

for (const [index, expected] of ALREADY_DONE.entries()) {
  if (english[index] !== expected) {
    throw new Error(
      `Quick start line ${index + 1} should be "${expected}", not "${english[index]}"`,
    )
  }
}

process.stdout.write(`${english.slice(ALREADY_DONE.length).join('\n')}\n`)
