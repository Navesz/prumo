#!/usr/bin/env node
// Prints one block of commands from the README, for CI to run.
//
//   node .github/scripts/readme-commands.mjs quick-start > quick-start.sh
//
// A block has a name when the line above it is a comment that starts with one:
// `<!-- quick-start: ... -->`. The jobs run what this prints and not a copy of it, so
// the README cannot drift from what is tested. Both READMEs have to carry the same
// commands; only the comments may differ, because those are translated.
//
// `git clone` and `cd` are checked and left out: CI already has a checkout, and
// cloning would test the default branch instead of the pull request.
import { readFileSync } from 'node:fs'

const READMES = ['README.md', 'README.pt-BR.md']
/** The comment with the name, and the commands right after it. */
const BLOCK = /^<!--.*?-->\s*```bash\n(.*?)```/s
const ALREADY_DONE = {
  'quick-start': ['git clone https://github.com/Navesz/prumo.git', 'cd prumo'],
}

const name = process.argv[2]
if (!name) throw new Error('Which block? For example: quick-start')

function commandsOf(path) {
  const text = readFileSync(path, 'utf8')
  const start = text.indexOf(`<!-- ${name}:`)
  const block = start < 0 ? undefined : BLOCK.exec(text.slice(start))?.[1]
  if (block === undefined) throw new Error(`${path}: no block after a "${name}:" comment`)
  return block
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, '').trim())
    .filter((line) => line !== '')
}

const [english, portuguese] = READMES.map(commandsOf)

if (english.join('\n') !== portuguese.join('\n')) {
  throw new Error(`${READMES.join(' and ')} have different "${name}" commands`)
}

const done = ALREADY_DONE[name] ?? []
for (const [index, expected] of done.entries()) {
  if (english[index] !== expected) {
    throw new Error(`${name}, line ${index + 1}, should be "${expected}", not "${english[index]}"`)
  }
}

process.stdout.write(`${english.slice(done.length).join('\n')}\n`)
