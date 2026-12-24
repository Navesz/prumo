#!/usr/bin/env node
// Films the price page for the README: somebody changes the size, and the ranking follows.
//
//   npm run site:data      read the live prices
//   npm run site:build
//   npm run site:film      writes docs/media
//
// One film for a wide screen and one for a phone, in both languages, and a still of each
// for people who asked their system for less motion. Run it by hand when the page changes:
// GitHub shows a README from the repository, so the pictures are kept in it.
//
// The page is filmed as it is. Only the pointer is drawn, because a browser with no window
// has none. Every frame is stepped and not recorded, so a slow machine films the same
// thing as a fast one. It needs ffmpeg.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openSite } from './lib/site-in-a-browser.mjs'

const out = fileURLToPath(new URL('../docs/media', import.meta.url))
/** Seconds. A GIF counts in hundredths, and browsers slow down anything under two. */
const FRAME = 0.04

const { tab, run, open, photo, complaints, stop } = await openSite()

/** The frames so far, each with the time it stays on the screen. */
function newFilm() {
  const folder = mkdtempSync(join(tmpdir(), 'prumo-film-'))
  const frames = []
  return {
    async add(seconds) {
      const name = `${String(frames.length).padStart(4, '0')}.png`
      writeFileSync(join(folder, name), await photo())
      frames.push({ name, seconds })
    },
    save(name) {
      const ffmpeg = (options, filter, file) =>
        execFileSync('ffmpeg', ['-v', 'error', '-y', ...options.split(' '), filter, file], {
          cwd: folder,
          windowsHide: true,
        })

      // The list format ignores the time of its last line, so the last frame is there twice.
      const list = frames.map((frame) => `file '${frame.name}'\nduration ${frame.seconds}\n`)
      writeFileSync(join(folder, 'list.txt'), `${list.join('')}file '${frames.at(-1).name}'\n`)
      const gif = join(out, `${name}.gif`)
      ffmpeg(
        '-f concat -i list.txt -fps_mode vfr -filter_complex',
        // No dithering: the page is flat colour, and the grain would move.
        '[0]split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
        gif,
      )
      const still = join(out, `${name}.png`)
      ffmpeg(
        `-i ${frames[0].name} -vf`,
        'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none',
        still,
      )

      const seconds = frames.reduce((sum, frame) => sum + frame.seconds, 0)
      const kB = (file) => `${Math.round(statSync(file).size / 1000)} kB`
      process.stdout.write(
        `${name}: ${frames.length} frames, ${seconds.toFixed(1)} s, ${kB(gif)}, still ${kB(still)}\n`,
      )
    },
  }
}

const POINTERS = {
  mouse:
    '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2v20.5l5.2-5 3.4 8 3.6-1.5-3.4-7.9h7.3z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  finger:
    '<i style="display:block;width:44px;height:44px;margin:-22px;border-radius:50%;background:#fff"></i>',
}

const drawPointer = (kind) =>
  run(`
    const pointer = document.createElement('div')
    pointer.id = 'film-pointer'
    pointer.innerHTML = ${JSON.stringify(POINTERS[kind])}
    Object.assign(pointer.style, { position: 'fixed', zIndex: 9, pointerEvents: 'none' })
    document.body.append(pointer)
  `)

const placePointer = ({ x, y }, opacity = 1) =>
  run(`
    Object.assign(document.getElementById('film-pointer').style,
      { left: '${x}px', top: '${y}px', opacity: ${opacity} })
  `)

/** The middle of what somebody would press. */
const middleOf = (target) =>
  run(`
    const box = (${target}).getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  `)

async function shoot({ name, lang, width, height, scale, pointer, rest, wait, steps }) {
  await open(`?lang=${lang}`, { width, height })
  await tab('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: pointer === 'finger',
  })
  await drawPointer(pointer)
  const mouse = pointer === 'mouse'
  await placePointer(rest, mouse ? 1 : 0)
  await run(`await new Promise((done) => setTimeout(done, 300))`)

  const { add, save } = newFilm()
  let at = rest

  /** A mouse travels. A finger comes down where it is going. */
  async function goTo(to) {
    if (mouse) {
      for (let i = 1; i <= 10; i += 1) {
        const eased = (i / 10) ** 2 * (3 - (2 * i) / 10)
        await placePointer({
          x: at.x + (to.x - at.x) * eased,
          y: at.y + (to.y - at.y) * eased,
        })
        await add(FRAME)
      }
    } else {
      for (const opacity of [0.1, 0.25, 0.4]) {
        await placePointer(to, opacity)
        await add(FRAME)
      }
    }
    at = to
  }

  await add(wait)
  for (const { press, hold } of steps) {
    await goTo(await middleOf(press))

    // A real press, with the clock of the page nearly stopped: the transitions it starts
    // are still at their beginning when the next line takes hold of them.
    await tab('Animation.setPlaybackRate', { playbackRate: 0.001 })
    const button = { ...at, button: 'left', clickCount: 1 }
    await tab('Input.dispatchMouseEvent', { type: 'mousePressed', ...button })
    await tab('Input.dispatchMouseEvent', { type: 'mouseReleased', ...button })
    const length = await run(`
      await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)))
      window.moving = document.getAnimations()
      for (const one of moving) one.pause()
      return Math.max(0, ...moving.map((one) => one.effect.getComputedTiming().endTime))
    `)
    for (let time = 0; time < length; time += FRAME * 1000) {
      await run(`for (const one of moving) one.currentTime = ${time}`)
      await add(FRAME)
    }
    await run(`for (const one of moving) one.finish()`)
    await tab('Animation.setPlaybackRate', { playbackRate: 1 })
    if (!mouse) {
      await add(FRAME * 2)
      await placePointer(at, 0)
    }
    await add(hold)
  }
  // Back where it started, so the end runs into the beginning.
  if (mouse) await goTo(rest)

  if (complaints.length > 0) throw new Error(complaints[0])
  save(name)
}

const size = (n) => `document.querySelectorAll('input[name=size]')[${n}].closest('label')`
const change = `document.querySelector('.conditions-summary button')`

try {
  mkdirSync(out, { recursive: true })
  await tab('Animation.enable')
  for (const [lang, suffix] of [
    ['en', ''],
    ['pt', '.pt-BR'],
  ]) {
    await shoot({
      name: `price-index${suffix}`,
      lang,
      width: 1040,
      height: 742,
      scale: 1.6,
      pointer: 'mouse',
      rest: { x: 800, y: 112 },
      wait: 1.8,
      steps: [
        { press: size(0), hold: 2.8 },
        { press: size(2), hold: 2.8 },
        { press: size(1), hold: 0.6 },
      ],
    })
    await shoot({
      name: `price-index-phone${suffix}`,
      lang,
      width: 390,
      height: 694,
      scale: 2,
      pointer: 'finger',
      rest: { x: 0, y: 0 },
      wait: 2,
      steps: [
        { press: change, hold: 0.7 },
        { press: size(0), hold: 1 },
        { press: change, hold: 3.4 },
        { press: change, hold: 0.7 },
        { press: size(1), hold: 0.7 },
        { press: change, hold: 0.6 },
      ],
    })
  }
  stop(0)
} catch (error) {
  process.stderr.write(`${error.stack}\n`)
  stop(1)
}
