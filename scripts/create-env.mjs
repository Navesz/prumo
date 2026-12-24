#!/usr/bin/env node
// Writes .env from .env.example, with PRUMO_KEK and PRUMO_PEPPER filled in.
//
//   node scripts/create-env.mjs      run it from the repository root
//
// It never changes a value that is already there. A new KEK over an old one makes
// every provider key in the database unreadable, so running this twice has to be
// safe, and it is: the second run finds both and leaves the file alone.
//
// No dependency, so it runs before `npm ci` and on a machine that only has Docker
// and any recent Node.
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const SECRETS = ['PRUMO_KEK', 'PRUMO_PEPPER']

function readIfThere(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

const existing = readIfThere('.env')
let text = existing ?? readIfThere('.env.example')
if (text === null) {
  process.stderr.write('No .env.example here. Run this from the root of the repository.\n')
  process.exit(1)
}

const written = []

for (const name of SECRETS) {
  const line = new RegExp(`^${name}=(.*)$`, 'm')
  const current = line.exec(text)?.[1]?.replace(/#.*/, '').trim()
  if (current) continue

  const assignment = `${name}=${randomBytes(32).toString('base64')}`
  text =
    current === undefined
      ? `${text.replace(/\n*$/, '\n')}${assignment}\n`
      : text.replace(line, assignment)
  written.push(name)
}

if (written.length === 0) {
  process.stdout.write('.env already has PRUMO_KEK and PRUMO_PEPPER. Nothing changed.\n')
} else {
  // `wx` refuses to replace a .env that appeared since it was read. The mode, owner
  // only, applies to a new file; an existing one keeps what somebody chose for it.
  writeFileSync('.env', text, { mode: 0o600, flag: existing === null ? 'wx' : 'w' })
  process.stdout.write(
    `${existing === null ? 'Created' : 'Updated'} .env with a new ${written.join(' and ')}.\n`,
  )
  if (written.includes('PRUMO_KEK')) {
    process.stdout.write(
      'Keep a copy of PRUMO_KEK away from the database backup. Without it, the provider\n' +
        'keys stored in this instance cannot be read again.\n',
    )
  }
}
