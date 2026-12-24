#!/usr/bin/env node
// `npm run dev`: the compiler, the server and the page, in one terminal.
//
//   page  http://localhost:5173   (Vite, reloads as you type)
//   API   http://localhost:3000   (restarts when the compiler writes a new file)
//
// The server runs from dist/, the same output production runs, and not from the
// .ts files. Source imports end in .js, which is what the compiler wants and what
// Node cannot resolve on its own against a .ts file.
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const tsc = at('node_modules/typescript/bin/tsc')
const vite = at('node_modules/vite/bin/vite.js')

// Once and in the foreground, so the server never starts on a missing or old dist/.
const build = spawnSync(process.execPath, [tsc, '-b', 'apps/server'], {
  cwd: root,
  stdio: 'inherit',
})
if (build.status !== 0) process.exit(build.status ?? 1)

const children = [
  { name: 'compiler', args: [tsc, '-b', 'apps/server', '--watch', '--preserveWatchOutput'] },
  { name: 'server', args: ['--watch', '--watch-preserve-output', 'apps/server/dist/main.js'] },
  { name: 'page', args: [vite, '--clearScreen', 'false'], cwd: at('apps/web') },
].map(({ name, args, cwd = root }) => ({
  name,
  process: spawn(process.execPath, args, { cwd, stdio: 'inherit' }),
}))

let stopping = false

function stop(code) {
  if (stopping) return
  stopping = true
  for (const { process: child } of children) {
    if (child.exitCode !== null) continue
    // `node --watch` runs the server as its own child, and Windows does not stop a
    // child with its parent: port 3000 would stay taken.
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
    } else {
      child.kill('SIGTERM')
    }
  }
  process.exitCode = code
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

for (const { name, process: child } of children) {
  child.on('exit', (code) => {
    if (stopping) return
    process.stderr.write(`\nThe ${name} stopped (exit code ${code}). Stopping the rest.\n`)
    stop(code || 1)
  })
}
